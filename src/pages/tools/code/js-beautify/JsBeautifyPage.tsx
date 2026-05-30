// JS/TS Beautifier page (TOOL-code.js_beautify — phase-5-tool-builds-p0).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// FIRST library-gated consumer of the `code-formatter` runner — wires
// `js-beautify` (~150 KB) via lazy `await import('js-beautify')` inside
// the runner handler so the css/html/sql_format paths stay zero-dep and
// the code-formatter shared chunk does not inherit the library weight.
//
// js-beautify handles JS, TypeScript, JSX, and TSX identically — its
// `beautify.js()` entry tokenises whitespace + braces without parsing
// types, so TS-only syntax (`as`, generics, decorators, satisfies) is
// preserved verbatim while indentation + line wrapping are normalised.
// The inventory aliases ("TypeScript Formatter", "TS Beautifier", "React
// Formatter", "Angular Formatter", "ES Modules Formatter") all dispatch
// through this one page.
//
// Structurally a near-clone of CssBeautifyPage with three deltas:
//   1. **Input field name** — `css` → `code`. The runner's
//      `requireString(inputs, 'code')` is the contract pin.
//   2. **Output chip** — `rule_count` → `line_count`. js-beautify does
//      not expose a "function count" or "statement count" without a real
//      AST, so we mirror html_beautify's line-count chip.
//   3. **New control** — `brace_style` select (collapse / expand /
//      end-expand / none). The default `collapse` matches js-beautify's
//      built-in default; `expand` opens braces on their own line for
//      teams that prefer Allman / Egyptian splits.
//
// Scope owned by this file
// ─────────────────────────────────────────────────────────────────────────
//   - Textarea (`code`) + indent <Select> (`2` | `4` | `tab`) + brace-style
//     <Select> (`collapse` | `expand` | `end-expand` | `none`).
//     Defaults mirror `js-beautify`: indent 2, brace_style collapse.
//   - Beautify button → dispatches to `codeFormatterRunner`.
//   - Output card with Copy + line-count chip + byte-size chip +
//     duration chip.
//   - Inline error block for VALIDATION_FAILED (empty input).
//
// Runner contract pins (`src/lib/runners/code-formatter.ts:jsBeautify`)
// ─────────────────────────────────────────────────────────────────────────
//   1. Required input `code: string` (non-empty). Empty / missing →
//      `VALIDATION_FAILED`.
//   2. `indent` (whitespace string) takes precedence over `indent_size`
//      (number). Page mapping: '2'/'4' → `indent_size`; 'tab' → `indent: '\t'`.
//      Tab indent forwards to js-beautify as `{ indent_with_tabs: true,
//      indent_char: '\t', indent_size: 1 }`.
//   3. `brace_style` validates against the runner allowlist; anything
//      outside falls back to `collapse`.
//   4. Output `{ code, byte_size, line_count }` — `code` is the formatted
//      source; `line_count` is `output.split('\n').length` (0 when the
//      output is empty).
//
// `plan_gate='free'` default → no `<PermissionGuard>` wrap.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Sparkles } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { codeFormatterRunner } from '@/lib/runners/code-formatter';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const INDENT_OPTIONS = ['2', '4', 'tab'] as const;
type IndentOption = (typeof INDENT_OPTIONS)[number];
const DEFAULT_INDENT: IndentOption = '2';

const BRACE_STYLE_OPTIONS = ['collapse', 'expand', 'end-expand', 'none'] as const;
type BraceStyleOption = (typeof BRACE_STYLE_OPTIONS)[number];
const DEFAULT_BRACE_STYLE: BraceStyleOption = 'collapse';

function indentInputs(opt: IndentOption): Record<string, unknown> {
  if (opt === 'tab') return { indent: '\t' };
  return { indent_size: opt === '4' ? 4 : 2 };
}

export interface JsBeautifyPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function JsBeautifyPage({ category, tool }: JsBeautifyPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <JsBeautifyBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  output: string | null;
  byteSize: number | null;
  lineCount: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  output: null,
  byteSize: null,
  lineCount: null,
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

function readCode(outputs: unknown): string {
  if (!outputs || typeof outputs !== 'object') return '';
  const v = (outputs as Record<string, unknown>).code;
  return typeof v === 'string' ? v : '';
}

function readNumber(outputs: unknown, key: string): number | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const v = (outputs as Record<string, unknown>)[key];
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
}

function JsBeautifyBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [code, setCode] = useState('');
  const [indent, setIndent] = useState<IndentOption>(DEFAULT_INDENT);
  const [braceStyle, setBraceStyle] = useState<BraceStyleOption>(DEFAULT_BRACE_STYLE);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });

    const result = await codeFormatterRunner.run({
      toolId: 'code.js_beautify',
      toolSlug: toolFullSlug,
      inputs: { code, brace_style: braceStyle, ...indentInputs(indent) },
    });

    if (result.ok) {
      setState({
        status: 'success',
        output: readCode(result.outputs),
        byteSize: readNumber(result.outputs, 'byte_size'),
        lineCount: readNumber(result.outputs, 'line_count'),
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        output: null,
        byteSize: null,
        lineCount: null,
        errorCode: result.errorCode,
        errorMessage: result.errorMessage,
        durationMs: result.durationMs,
      });
    }
  }

  async function handleCopy() {
    if (state.output === null) return;
    try {
      await navigator.clipboard.writeText(state.output);
      toast.success(t('shell.copied'));
    } catch {
      toast.error(t('shell.copy_failed'));
    }
  }

  const isRunning = state.status === 'running';
  const errorBlurb =
    state.errorCode === 'VALIDATION_FAILED'
      ? t('shell.error_validation')
      : state.errorCode === 'NOT_IMPLEMENTED'
        ? t('shell.error_not_implemented')
        : t('shell.error_unknown');

  const hasOutput =
    state.status === 'success' && state.output !== null && state.output.length > 0;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="js-beautify-input">{t('js_beautify.code_label')}</Label>
            <Textarea
              id="js-beautify-input"
              data-testid="js-beautify-input"
              rows={12}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder={t('js_beautify.code_placeholder')}
              spellCheck={false}
              className="resize-y font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">{t('js_beautify.code_help')}</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="js-beautify-indent">{t('js_beautify.indent_label')}</Label>
              <Select value={indent} onValueChange={(v) => setIndent(v as IndentOption)}>
                <SelectTrigger
                  id="js-beautify-indent"
                  data-testid="js-beautify-indent"
                  className="w-full"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {INDENT_OPTIONS.map((opt) => (
                    <SelectItem key={opt} value={opt}>
                      {t(`js_beautify.indent_options.${opt}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">{t('js_beautify.indent_help')}</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="js-beautify-brace-style">
                {t('js_beautify.brace_style_label')}
              </Label>
              <Select
                value={braceStyle}
                onValueChange={(v) => setBraceStyle(v as BraceStyleOption)}
              >
                <SelectTrigger
                  id="js-beautify-brace-style"
                  data-testid="js-beautify-brace-style"
                  className="w-full"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {BRACE_STYLE_OPTIONS.map((opt) => (
                    <SelectItem key={opt} value={opt}>
                      {t(`js_beautify.brace_style_options.${opt}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">{t('js_beautify.brace_style_help')}</p>
            </div>
          </div>
          <div>
            <Button
              data-testid="js-beautify-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('js_beautify.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="js-beautify-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? (
            <AlertDescription className="break-words font-mono text-xs">
              {state.errorMessage}
            </AlertDescription>
          ) : null}
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {hasOutput ? (
            <>
              <pre
                data-testid="js-beautify-output"
                className="max-h-[32rem] overflow-auto whitespace-pre rounded-md border bg-muted/30 p-3 text-sm font-mono leading-relaxed"
              >
                {state.output}
              </pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCopy}
                  data-testid="js-beautify-copy"
                  className="gap-2"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  {state.lineCount !== null ? (
                    <span data-testid="js-beautify-lines">
                      {t('js_beautify.lines', { lines: state.lineCount })}
                    </span>
                  ) : null}
                  {state.byteSize !== null ? (
                    <span data-testid="js-beautify-bytes">
                      {t('js_beautify.bytes', { bytes: state.byteSize })}
                    </span>
                  ) : null}
                  {state.durationMs !== null ? (
                    <span data-testid="js-beautify-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="js-beautify-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
