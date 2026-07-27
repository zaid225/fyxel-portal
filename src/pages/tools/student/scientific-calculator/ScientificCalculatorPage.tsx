// Scientific Calculator (student.scientific_calculator).
//
// Pure-client recursive-descent expression evaluator. Supports:
//   - Binary ops: + − × ÷ ^ (right-assoc for ^)
//   - Unary: + −
//   - Parens
//   - Functions: sin cos tan asin acos atan sinh cosh tanh log ln exp
//                sqrt cbrt abs floor ceil round
//   - Constants: pi e tau
//   - Postfix: ! (factorial via gamma for non-integers)
//   - Memory: M+ M− MR MC
//   - DEG / RAD toggle
//
// No third-party expression-parser dep — ~250 LoC, no eval/Function ever.

import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Calculator, History as HistoryIcon, Trash2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

// ─────────────────────────────────────────────────────────────────────────
// Lexer
// ─────────────────────────────────────────────────────────────────────────

type Tok =
  | { type: 'num'; v: number }
  | { type: 'op'; v: '+' | '-' | '*' | '/' | '^' }
  | { type: 'lp' } | { type: 'rp' } | { type: 'comma' }
  | { type: 'bang' }
  | { type: 'name'; v: string };

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  const s = src.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-');
  while (i < s.length) {
    const ch = s[i]!;
    if (/\s/.test(ch)) { i++; continue; }
    if (/[0-9.]/.test(ch)) {
      let j = i;
      while (j < s.length && /[0-9.eE+\-]/.test(s[j]!)) {
        // Stop "+" / "-" unless preceded by e/E (scientific notation)
        if ((s[j] === '+' || s[j] === '-') && !/[eE]/.test(s[j - 1] ?? '')) break;
        j++;
      }
      const num = Number(s.slice(i, j));
      if (!Number.isFinite(num)) throw new Error(`Bad number: ${s.slice(i, j)}`);
      out.push({ type: 'num', v: num });
      i = j; continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let j = i;
      while (j < s.length && /[a-zA-Z_0-9]/.test(s[j]!)) j++;
      out.push({ type: 'name', v: s.slice(i, j).toLowerCase() });
      i = j; continue;
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '^') {
      out.push({ type: 'op', v: ch }); i++; continue;
    }
    if (ch === '(') { out.push({ type: 'lp' }); i++; continue; }
    if (ch === ')') { out.push({ type: 'rp' }); i++; continue; }
    if (ch === ',') { out.push({ type: 'comma' }); i++; continue; }
    if (ch === '!') { out.push({ type: 'bang' }); i++; continue; }
    throw new Error(`Unexpected character: '${ch}'`);
  }
  return out;
}

// ─────────────────────────────────────────────────────────────────────────
// Parser (recursive-descent / Pratt-lite) + evaluator in one pass
// ─────────────────────────────────────────────────────────────────────────

function gamma(n: number): number {
  // Lanczos approximation — accurate to ~15 digits for n > 0
  if (n < 0.5) return Math.PI / (Math.sin(Math.PI * n) * gamma(1 - n));
  n -= 1;
  const g = 7;
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028,
    771.32342877765313, -176.61502916214059, 12.507343278686905,
    -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  let x = c[0]!;
  for (let i = 1; i < g + 2; i++) x += c[i]! / (n + i);
  const t = n + g + 0.5;
  return Math.sqrt(2 * Math.PI) * t ** (n + 0.5) * Math.exp(-t) * x;
}

function factorial(n: number): number {
  if (Number.isInteger(n) && n >= 0 && n < 171) {
    let r = 1; for (let i = 2; i <= n; i++) r *= i; return r;
  }
  // Gamma has poles at non-positive integers, but floating-point sin(πn) isn't
  // exactly 0 — (-3)! returned huge finite garbage that slipped past the
  // "not finite" guard. Reject explicitly.
  if (Number.isInteger(n) && n < 0) return NaN;
  return gamma(n + 1);
}

interface EvalCtx { mode: 'deg' | 'rad'; mem: number; }

function makeParser(tokens: Tok[], ctx: EvalCtx) {
  let pos = 0;
  const peek = (): Tok | undefined => tokens[pos];
  const eat = (): Tok => {
    const t = tokens[pos];
    if (!t) throw new Error('Unexpected end of expression');
    pos++; return t;
  };
  const expect = (pred: (t: Tok) => boolean, msg: string): Tok => {
    const t = eat(); if (!pred(t)) throw new Error(msg); return t;
  };

  // Precedence: 1: + - , 2: * / , 3: unary , 4: ^ (right-assoc) , 5: postfix !
  function expr(): number { return addSub(); }
  function addSub(): number {
    let l = mulDiv();
    for (;;) {
      const p = peek();
      if (!p || p.type !== 'op' || (p.v !== '+' && p.v !== '-')) break;
      eat();
      const r = mulDiv();
      l = p.v === '+' ? l + r : l - r;
    }
    return l;
  }
  function mulDiv(): number {
    let l = unary();
    for (;;) {
      const p = peek();
      if (!p || p.type !== 'op' || (p.v !== '*' && p.v !== '/')) break;
      eat();
      const r = unary();
      l = p.v === '*' ? l * r : l / r;
    }
    return l;
  }
  function unary(): number {
    const t = peek();
    if (t?.type === 'op' && (t.v === '+' || t.v === '-')) {
      eat(); const v = unary(); return t.v === '+' ? +v : -v;
    }
    return powPost();
  }
  function powPost(): number {
    const l = postfix();
    const p = peek();
    if (p?.type === 'op' && p.v === '^') {
      eat(); const r = unary(); return l ** r; // right-assoc via unary
    }
    return l;
  }
  function postfix(): number {
    let l = primary();
    while (peek()?.type === 'bang') { eat(); l = factorial(l); }
    return l;
  }
  function primary(): number {
    const t = eat();
    if (t.type === 'num') return t.v;
    if (t.type === 'lp') { const v = expr(); expect((x) => x.type === 'rp', 'Expected )'); return v; }
    if (t.type === 'name') {
      // Constants
      if (t.v === 'pi') return Math.PI;
      if (t.v === 'e') return Math.E;
      if (t.v === 'tau') return Math.PI * 2;
      // Function call?
      if (peek()?.type === 'lp') {
        eat(); // (
        const args: number[] = [];
        if (peek()?.type !== 'rp') {
          args.push(expr());
          while (peek()?.type === 'comma') { eat(); args.push(expr()); }
        }
        expect((x) => x.type === 'rp', 'Expected )');
        return applyFn(t.v, args, ctx);
      }
      throw new Error(`Unknown identifier '${t.v}'`);
    }
    throw new Error('Unexpected token');
  }
  return { run: (): number => { const v = expr(); if (pos !== tokens.length) throw new Error('Unexpected trailing tokens'); return v; } };
}

function toRad(x: number, mode: 'deg' | 'rad'): number { return mode === 'deg' ? x * Math.PI / 180 : x; }
function fromRad(x: number, mode: 'deg' | 'rad'): number { return mode === 'deg' ? x * 180 / Math.PI : x; }

function applyFn(name: string, args: number[], ctx: EvalCtx): number {
  const need = (n: number): void => { if (args.length !== n) throw new Error(`${name}() expects ${n} arg(s)`); };
  switch (name) {
    case 'sin': need(1); return Math.sin(toRad(args[0]!, ctx.mode));
    case 'cos': need(1); return Math.cos(toRad(args[0]!, ctx.mode));
    case 'tan': need(1); return Math.tan(toRad(args[0]!, ctx.mode));
    case 'asin': need(1); return fromRad(Math.asin(args[0]!), ctx.mode);
    case 'acos': need(1); return fromRad(Math.acos(args[0]!), ctx.mode);
    case 'atan': need(1); return fromRad(Math.atan(args[0]!), ctx.mode);
    case 'sinh': need(1); return Math.sinh(args[0]!);
    case 'cosh': need(1); return Math.cosh(args[0]!);
    case 'tanh': need(1); return Math.tanh(args[0]!);
    case 'log': need(1); return Math.log10(args[0]!);
    case 'log2': need(1); return Math.log2(args[0]!);
    case 'ln': need(1); return Math.log(args[0]!);
    case 'exp': need(1); return Math.exp(args[0]!);
    case 'sqrt': need(1); return Math.sqrt(args[0]!);
    case 'cbrt': need(1); return Math.cbrt(args[0]!);
    case 'abs': need(1); return Math.abs(args[0]!);
    case 'floor': need(1); return Math.floor(args[0]!);
    case 'ceil': need(1); return Math.ceil(args[0]!);
    case 'round': need(1); return Math.round(args[0]!);
    case 'min': if (args.length === 0) throw new Error('min() needs ≥1 arg'); return Math.min(...args);
    case 'max': if (args.length === 0) throw new Error('max() needs ≥1 arg'); return Math.max(...args);
    case 'pow': need(2); return args[0]! ** args[1]!;
    case 'mod': need(2); return args[0]! % args[1]!;
    default: throw new Error(`Unknown function '${name}'`);
  }
}

export function evaluate(expression: string, ctx: EvalCtx): number {
  if (expression.trim().length === 0) throw new Error('Empty expression');
  const tokens = tokenize(expression);
  const v = makeParser(tokens, ctx).run();
  if (!Number.isFinite(v)) throw new Error('Result is not finite');
  return v;
}

// ─────────────────────────────────────────────────────────────────────────
// Page
// ─────────────────────────────────────────────────────────────────────────

export interface ScientificCalculatorPageProps { category: PublicCategory; tool: PublicTool; }
export default function ScientificCalculatorPage({ category, tool }: ScientificCalculatorPageProps) {
  return <ToolPageShell category={category} tool={tool}><Body /></ToolPageShell>;
}

interface HistoryRow { expr: string; result: string; }

function Body() {
  const { t } = useTranslation('tools');
  const [expr, setExpr] = useState('');
  const [mode, setMode] = useState<'deg' | 'rad'>('deg');
  const [mem, setMem] = useState(0);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  const liveResult = useMemo(() => {
    if (expr.trim().length === 0) return null;
    try { return evaluate(expr, { mode, mem }); } catch { return null; }
  }, [expr, mode, mem]);

  function handleEval(): void {
    if (expr.trim().length === 0) return;
    try {
      const v = evaluate(expr, { mode, mem });
      setHistory((h) => [{ expr, result: String(v) }, ...h].slice(0, 20));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Evaluation error');
    }
  }

  function appendToken(tok: string): void { setExpr((e) => e + tok); }
  function clearAll(): void { setExpr(''); setError(null); }
  function backspace(): void { setExpr((e) => e.slice(0, -1)); }

  function memPlus(): void { if (liveResult !== null) setMem((m) => m + liveResult); }
  function memMinus(): void { if (liveResult !== null) setMem((m) => m - liveResult); }
  function memRecall(): void { setExpr((e) => e + String(mem)); }
  function memClear(): void { setMem(0); }

  const PAD: { label: string; tok: string; cls?: string }[][] = [
    [{ label: 'sin', tok: 'sin(' }, { label: 'cos', tok: 'cos(' }, { label: 'tan', tok: 'tan(' }, { label: 'π', tok: 'pi' }, { label: 'e', tok: 'e' }],
    [{ label: 'ln', tok: 'ln(' }, { label: 'log', tok: 'log(' }, { label: '√', tok: 'sqrt(' }, { label: '^', tok: '^' }, { label: '!', tok: '!' }],
    [{ label: '7', tok: '7' }, { label: '8', tok: '8' }, { label: '9', tok: '9' }, { label: '(', tok: '(' }, { label: ')', tok: ')' }],
    [{ label: '4', tok: '4' }, { label: '5', tok: '5' }, { label: '6', tok: '6' }, { label: '×', tok: '*' }, { label: '÷', tok: '/' }],
    [{ label: '1', tok: '1' }, { label: '2', tok: '2' }, { label: '3', tok: '3' }, { label: '+', tok: '+' }, { label: '−', tok: '-' }],
    [{ label: '0', tok: '0' }, { label: '.', tok: '.' }, { label: ',', tok: ',' }, { label: 'abs', tok: 'abs(' }, { label: 'exp', tok: 'exp(' }],
  ];

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <Calculator className="h-5 w-5 text-primary" aria-hidden="true" />
            {t('scientific_calculator.input_heading', { defaultValue: 'Expression' })}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              data-testid="sci-expr" value={expr}
              onChange={(e) => setExpr(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleEval(); }}
              placeholder={t('scientific_calculator.placeholder', { defaultValue: 'e.g. sin(45) + sqrt(2) * pi' })}
              className="font-mono text-base flex-1 min-w-[180px]"
            />
            <Badge
              variant="outline"
              data-testid="sci-mode"
              className="cursor-pointer select-none"
              onClick={() => setMode((m) => (m === 'deg' ? 'rad' : 'deg'))}
              role="button"
              aria-label={t('scientific_calculator.toggle_mode', { defaultValue: 'Toggle angle mode' })}
            >
              {mode.toUpperCase()}
            </Badge>
          </div>

          {liveResult !== null ? (
            <div className="text-sm text-muted-foreground font-mono" data-testid="sci-preview">
              = {liveResult}
            </div>
          ) : null}

          {error !== null ? (
            <div className="text-sm text-rose-600 dark:text-rose-400 font-mono" data-testid="sci-error">
              {error}
            </div>
          ) : null}

          <div className="grid grid-cols-5 gap-1.5 max-w-md">
            {PAD.flat().map((b) => (
              <Button
                key={b.label}
                variant="outline" size="sm"
                onClick={() => appendToken(b.tok)}
                data-testid={`sci-key-${b.label}`}
                className="font-mono"
              >{b.label}</Button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <Button onClick={handleEval} data-testid="sci-eval">
              {t('scientific_calculator.equals', { defaultValue: '=' })}
            </Button>
            <Button variant="outline" onClick={backspace} data-testid="sci-back">
              {t('scientific_calculator.backspace', { defaultValue: '⌫' })}
            </Button>
            <Button variant="outline" onClick={clearAll} data-testid="sci-clear">
              {t('scientific_calculator.clear', { defaultValue: 'C' })}
            </Button>
            <Button variant="outline" onClick={memPlus} data-testid="sci-mplus">M+</Button>
            <Button variant="outline" onClick={memMinus} data-testid="sci-mminus">M−</Button>
            <Button variant="outline" onClick={memRecall} data-testid="sci-mrecall">MR</Button>
            <Button variant="outline" onClick={memClear} data-testid="sci-mclear">MC</Button>
            <Badge variant="secondary" data-testid="sci-mem">M = {mem}</Badge>
          </div>
        </CardContent>
      </Card>

      <Card data-testid="sci-history-card">
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <HistoryIcon className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
            {t('scientific_calculator.history_heading', { defaultValue: 'History' })}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {history.length === 0 ? (
            <p className="text-sm text-muted-foreground" data-testid="sci-history-empty">
              {t('scientific_calculator.history_empty', { defaultValue: 'No calculations yet.' })}
            </p>
          ) : (
            <div className="space-y-1 max-h-64 overflow-auto" data-testid="sci-history">
              {history.map((row, idx) => (
                <div key={idx} className="flex items-baseline gap-3 font-mono text-sm" data-testid={`sci-hist-${idx}`}>
                  <span className="text-muted-foreground flex-1 truncate">{row.expr}</span>
                  <span className="font-semibold">= {row.result}</span>
                </div>
              ))}
              <Button variant="ghost" size="sm" className="mt-2 gap-1.5" onClick={() => setHistory([])} data-testid="sci-history-clear">
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                {t('scientific_calculator.history_clear', { defaultValue: 'Clear history' })}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
