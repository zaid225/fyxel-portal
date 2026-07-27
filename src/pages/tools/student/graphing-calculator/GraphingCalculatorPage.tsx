// Graphing Calculator (student.graphing_calculator).
//
// 2-D canvas plotter for `y = f(x)` style equations. Reuses the
// scientific-calculator's recursive-descent evaluator with one tweak: an
// extra `x` variable that the plot loop binds.
//
// Pure client-side, no third-party plotting lib. Zoom via wheel; reset via
// button. (Drag-pan is not implemented — do not document it as supported.)

import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LineChart, RefreshCw } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

// Inline parser (smaller surface than importing scientific-calc — separate
// concerns, can evolve independently).
type Tok =
  | { type: 'num'; v: number }
  | { type: 'op'; v: '+' | '-' | '*' | '/' | '^' }
  | { type: 'lp' } | { type: 'rp' } | { type: 'comma' }
  | { type: 'name'; v: string };

function tokenize(src: string): Tok[] {
  const out: Tok[] = []; let i = 0;
  const s = src.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-');
  while (i < s.length) {
    const ch = s[i]!;
    if (/\s/.test(ch)) { i++; continue; }
    if (/[0-9.]/.test(ch)) {
      let j = i; while (j < s.length && /[0-9.eE]/.test(s[j]!)) j++;
      const v = Number(s.slice(i, j)); if (!Number.isFinite(v)) throw new Error('bad num');
      out.push({ type: 'num', v }); i = j; continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let j = i; while (j < s.length && /[a-zA-Z_0-9]/.test(s[j]!)) j++;
      out.push({ type: 'name', v: s.slice(i, j).toLowerCase() }); i = j; continue;
    }
    if ('+-*/^'.includes(ch)) { out.push({ type: 'op', v: ch as '+' | '-' | '*' | '/' | '^' }); i++; continue; }
    if (ch === '(') { out.push({ type: 'lp' }); i++; continue; }
    if (ch === ')') { out.push({ type: 'rp' }); i++; continue; }
    if (ch === ',') { out.push({ type: 'comma' }); i++; continue; }
    throw new Error(`Unexpected '${ch}'`);
  }
  return out;
}

function compile(expression: string): (x: number) => number {
  const tokens = tokenize(expression); let pos = 0;
  const peek = (): Tok | undefined => tokens[pos];
  const eat = (): Tok => { const t = tokens[pos]; if (!t) throw new Error('eof'); pos++; return t; };
  function expr(x: number): number { return addSub(x); }
  function addSub(x: number): number {
    let l = mulDiv(x);
    for (;;) {
      const p = peek();
      if (!p || p.type !== 'op' || (p.v !== '+' && p.v !== '-')) break;
      eat();
      const r = mulDiv(x);
      l = p.v === '+' ? l + r : l - r;
    }
    return l;
  }
  function mulDiv(x: number): number {
    let l = unary(x);
    for (;;) {
      const p = peek();
      if (!p || p.type !== 'op' || (p.v !== '*' && p.v !== '/')) break;
      eat();
      const r = unary(x);
      l = p.v === '*' ? l * r : l / r;
    }
    return l;
  }
  function unary(x: number): number {
    const t = peek();
    if (t?.type === 'op' && (t.v === '+' || t.v === '-')) { eat(); const v = unary(x); return t.v === '+' ? +v : -v; }
    return pow(x);
  }
  function pow(x: number): number {
    const l = primary(x);
    const p = peek();
    if (p?.type === 'op' && p.v === '^') { eat(); const r = unary(x); return l ** r; }
    return l;
  }
  function primary(x: number): number {
    const t = eat();
    if (t.type === 'num') return t.v;
    if (t.type === 'lp') { const v = expr(x); if (eat().type !== 'rp') throw new Error('expected )'); return v; }
    if (t.type === 'name') {
      if (t.v === 'x') return x;
      if (t.v === 'pi') return Math.PI;
      if (t.v === 'e') return Math.E;
      if (t.v === 'tau') return Math.PI * 2;
      if (peek()?.type === 'lp') {
        eat();
        const args: number[] = [];
        if (peek()?.type !== 'rp') { args.push(expr(x)); while (peek()?.type === 'comma') { eat(); args.push(expr(x)); } }
        if (eat().type !== 'rp') throw new Error('expected )');
        return applyFn(t.v, args);
      }
      throw new Error(`unknown ${t.v}`);
    }
    throw new Error('unexpected');
  }
  return (x: number): number => { pos = 0; const v = expr(x); if (pos !== tokens.length) throw new Error('trailing'); return v; };
}

function applyFn(name: string, a: number[]): number {
  switch (name) {
    case 'sin': return Math.sin(a[0]!); case 'cos': return Math.cos(a[0]!); case 'tan': return Math.tan(a[0]!);
    case 'asin': return Math.asin(a[0]!); case 'acos': return Math.acos(a[0]!); case 'atan': return Math.atan(a[0]!);
    case 'sinh': return Math.sinh(a[0]!); case 'cosh': return Math.cosh(a[0]!); case 'tanh': return Math.tanh(a[0]!);
    case 'log': return Math.log10(a[0]!); case 'ln': return Math.log(a[0]!); case 'exp': return Math.exp(a[0]!);
    case 'sqrt': return Math.sqrt(a[0]!); case 'abs': return Math.abs(a[0]!);
    case 'floor': return Math.floor(a[0]!); case 'ceil': return Math.ceil(a[0]!); case 'round': return Math.round(a[0]!);
    case 'pow': return a[0]! ** a[1]!;
    default: throw new Error(`unknown fn ${name}`);
  }
}

// ─────────────────────────────────────────────────────────────────────────
// Page
// ─────────────────────────────────────────────────────────────────────────

export interface GraphingCalculatorPageProps { category: PublicCategory; tool: PublicTool; }
export default function GraphingCalculatorPage({ category, tool }: GraphingCalculatorPageProps) {
  return <ToolPageShell category={category} tool={tool}><Body /></ToolPageShell>;
}

interface ViewBox { xMin: number; xMax: number; yMin: number; yMax: number; }

const DEFAULT_VIEW: ViewBox = { xMin: -10, xMax: 10, yMin: -10, yMax: 10 };

const PLOT_COLORS = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6'];

function Body() {
  const { t } = useTranslation('tools');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [equations, setEquations] = useState<string[]>(['sin(x)', '']);
  const [view, setView] = useState<ViewBox>(DEFAULT_VIEW);
  const [error, setError] = useState<string | null>(null);

  const compiled = useMemo(() => {
    const out: ({ fn: (x: number) => number; raw: string } | null)[] = [];
    for (const raw of equations) {
      if (raw.trim().length === 0) { out.push(null); continue; }
      try { out.push({ fn: compile(raw), raw }); }
      catch { out.push(null); }
    }
    return out;
  }, [equations]);

  useEffect(() => {
    const canvas = canvasRef.current; if (!canvas) return;
    const ctx = canvas.getContext('2d'); if (!ctx) return;
    const { width, height } = canvas;
    const xToPx = (x: number): number => ((x - view.xMin) / (view.xMax - view.xMin)) * width;
    const yToPx = (y: number): number => height - ((y - view.yMin) / (view.yMax - view.yMin)) * height;

    ctx.clearRect(0, 0, width, height);
    // Grid
    ctx.strokeStyle = '#e5e7eb'; ctx.lineWidth = 1;
    const xStep = niceStep((view.xMax - view.xMin) / 10);
    const yStep = niceStep((view.yMax - view.yMin) / 10);
    for (let x = Math.ceil(view.xMin / xStep) * xStep; x <= view.xMax; x += xStep) {
      const px = xToPx(x); ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, height); ctx.stroke();
    }
    for (let y = Math.ceil(view.yMin / yStep) * yStep; y <= view.yMax; y += yStep) {
      const py = yToPx(y); ctx.beginPath(); ctx.moveTo(0, py); ctx.lineTo(width, py); ctx.stroke();
    }
    // Axes
    ctx.strokeStyle = '#475569'; ctx.lineWidth = 1.5;
    if (view.yMin <= 0 && view.yMax >= 0) {
      const py = yToPx(0); ctx.beginPath(); ctx.moveTo(0, py); ctx.lineTo(width, py); ctx.stroke();
    }
    if (view.xMin <= 0 && view.xMax >= 0) {
      const px = xToPx(0); ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, height); ctx.stroke();
    }
    // Plot each compiled fn
    compiled.forEach((c, i) => {
      if (!c) return;
      ctx.strokeStyle = PLOT_COLORS[i % PLOT_COLORS.length]!; ctx.lineWidth = 2;
      ctx.beginPath(); let moved = false;
      for (let px = 0; px <= width; px++) {
        const x = view.xMin + (px / width) * (view.xMax - view.xMin);
        let y: number; try { y = c.fn(x); } catch { moved = false; continue; }
        if (!Number.isFinite(y)) { moved = false; continue; }
        const py = yToPx(y);
        if (py < -1e4 || py > height + 1e4) { moved = false; continue; }
        if (moved) ctx.lineTo(px, py); else ctx.moveTo(px, py);
        moved = true;
      }
      ctx.stroke();
    });
  }, [compiled, view]);

  function setEq(idx: number, val: string): void {
    setEquations((eqs) => { const next = [...eqs]; next[idx] = val; return next; });
    setError(null);
  }
  function addEquation(): void { setEquations((eqs) => [...eqs, '']); }
  function removeEquation(idx: number): void {
    setEquations((eqs) => eqs.length <= 1 ? eqs : eqs.filter((_, i) => i !== idx));
  }

  function handleZoom(factor: number): void {
    setView((v) => {
      const cx = (v.xMin + v.xMax) / 2; const cy = (v.yMin + v.yMax) / 2;
      const xw = (v.xMax - v.xMin) * factor / 2; const yw = (v.yMax - v.yMin) * factor / 2;
      return { xMin: cx - xw, xMax: cx + xw, yMin: cy - yw, yMax: cy + yw };
    });
  }
  function handleWheel(e: React.WheelEvent<HTMLCanvasElement>): void {
    e.preventDefault(); handleZoom(e.deltaY > 0 ? 1.1 : 0.9);
  }

  const compileErrors = equations
    .map((raw, i) => ({ raw, i, ok: raw.trim().length === 0 || compiled[i] !== null }))
    .filter((r) => !r.ok);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <LineChart className="h-5 w-5 text-primary" aria-hidden="true" />
            {t('graphing_calculator.input_heading', { defaultValue: 'Equations' })}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {equations.map((eq, idx) => (
            <div key={idx} className="flex items-center gap-2" data-testid={`gc-row-${idx}`}>
              <span
                className="inline-block h-3 w-3 rounded-full"
                style={{ backgroundColor: PLOT_COLORS[idx % PLOT_COLORS.length] }}
                aria-hidden="true"
              />
              <Label htmlFor={`gc-eq-${idx}`} className="text-xs font-mono">y =</Label>
              <Input
                id={`gc-eq-${idx}`} data-testid={`gc-eq-${idx}`} value={eq}
                onChange={(e) => setEq(idx, e.target.value)}
                placeholder={t('graphing_calculator.placeholder', { defaultValue: 'e.g. sin(x), x^2, ln(x)' })}
                className="font-mono"
              />
              {equations.length > 1 ? (
                <Button variant="ghost" size="sm" onClick={() => removeEquation(idx)} data-testid={`gc-remove-${idx}`}>×</Button>
              ) : null}
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={addEquation} data-testid="gc-add">
              + {t('graphing_calculator.add_equation', { defaultValue: 'Add equation' })}
            </Button>
            <Button variant="outline" size="sm" onClick={() => handleZoom(0.8)} data-testid="gc-zoom-in">+</Button>
            <Button variant="outline" size="sm" onClick={() => handleZoom(1.25)} data-testid="gc-zoom-out">−</Button>
            <Button variant="outline" size="sm" onClick={() => setView(DEFAULT_VIEW)} data-testid="gc-reset" className="gap-1.5">
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {t('graphing_calculator.reset', { defaultValue: 'Reset view' })}
            </Button>
            <Badge variant="outline" data-testid="gc-range">
              x ∈ [{view.xMin.toFixed(1)}, {view.xMax.toFixed(1)}] / y ∈ [{view.yMin.toFixed(1)}, {view.yMax.toFixed(1)}]
            </Badge>
          </div>
          {compileErrors.length > 0 ? (
            <div className="text-xs text-amber-600 dark:text-amber-400 font-mono" data-testid="gc-error">
              {t('graphing_calculator.bad_equations', { defaultValue: '{count, plural, one {# equation failed to parse.} other {# equations failed to parse.}}', count: compileErrors.length })}
            </div>
          ) : null}
          {error !== null ? <div className="text-xs text-rose-600">{error}</div> : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('graphing_calculator.plot_heading', { defaultValue: 'Plot' })}</CardTitle>
        </CardHeader>
        <CardContent>
          <canvas
            ref={canvasRef}
            width={640} height={480}
            onWheel={handleWheel}
            data-testid="gc-canvas"
            className="w-full max-w-2xl border bg-white dark:bg-zinc-950 rounded-md"
            style={{ touchAction: 'none' }}
          />
          <p className="text-xs text-muted-foreground mt-2">
            {t('graphing_calculator.hint', { defaultValue: 'Scroll over the canvas to zoom.' })}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

function niceStep(raw: number): number {
  if (raw <= 0) return 1;
  const exp = Math.floor(Math.log10(raw));
  const base = raw / 10 ** exp;
  const nice = base < 1.5 ? 1 : base < 3 ? 2 : base < 7 ? 5 : 10;
  return nice * 10 ** exp;
}
