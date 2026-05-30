// CSS Beautifier page (TOOL-code.css_beautify — phase-5-tool-builds-p0).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// SECOND tool in the `code.*` category and SECOND consumer of the
// `code-formatter` runner — this ship is the trigger for Rollup to
// extract `code-formatter` into its own shared chunk (mirroring the
// hash-generator amortization: MD5 first inlined 10 kB → SHA-1 ship
// triggered extraction into a 5.1 kB shared chunk + 5 kB pages).
// HtmlBeautifyPage's runner-inlined cost (was 16.48 kB) drops to ~5 kB
// after this ship lands; the new code-formatter shared chunk pays the
// runner cost ONCE for the remaining family (sql_format, yaml_formatter,
// markdown_formatter).
//
// Structurally a near-clone of HtmlBeautifyPage with three deltas:
//   1. **Input field name** — `html` → `css`. The runner's
//      `requireString(inputs, 'css')` is the contract pin.
//   2. **Chip key** — `line_count` → `rule_count`. The CSS beautifier
//      counts top-level rule blocks (open-brace token count) instead of
//      output line count.
//   3. **Locale namespace** — `css_beautify.*` with `rules` chip ICU
//      ("{{rules}} rules") instead of `lines`.
//
// Scope owned by this file
// ─────────────────────────────────────────────────────────────────────────
//   - Textarea (`css`) + indent <Select> (`2` | `4` | `tab`). Defaults
//     mirror `cssBeautify()` — `indent_size=2`.
//   - Beautify button → dispatches to `codeFormatterRunner`.
//   - Output card with Copy + rule-count chip + byte-size chip +
//     duration chip.
//   - Inline error block for VALIDATION_FAILED (empty input).
//
// Runner contract pins (`src/lib/runners/code-formatter.ts:394`)
// ─────────────────────────────────────────────────────────────────────────
//   1. Required input `css: string` (non-empty). Empty / missing →
//      `VALIDATION_FAILED`.
//   2. `indent` (whitespace string) takes precedence over `indent_size`
//      (number). Page mapping: '2'/'4' → `indent_size`; 'tab' → `indent: '\t'`.
//   3. Output `{ code, byte_size, rule_count }` — `code` is the
//      formatted CSS (one selector list per line, one declaration per
//      line, comments preserved verbatim); `rule_count` is the
//      open-brace count (rough top-level rule count).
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

/** Translate the UI indent option into the runner's input shape. */
function indentInputs(opt: IndentOption): Record<string, unknown> {
  if (opt === 'tab') return { indent: '\t' };
  return { indent_size: opt === '4' ? 4 : 2 };
}

export interface CssBeautifyPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function CssBeautifyPage({ category, tool }: CssBeautifyPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <CssBeautifyBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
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
  ruleCount: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  output: null,
  byteSize: null,
  ruleCount: null,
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

function CssBeautifyBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [css, setCss] = useState('');
  const [indent, setIndent] = useState<IndentOption>(DEFAULT_INDENT);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });

    const result = await codeFormatterRunner.run({
      toolId: 'code.css_beautify',
      toolSlug: toolFullSlug,
      inputs: { css, ...indentInputs(indent) },
    });

    if (result.ok) {
      setState({
        status: 'success',
        output: readCode(result.outputs),
        byteSize: readNumber(result.outputs, 'byte_size'),
        ruleCount: readNumber(result.outputs, 'rule_count'),
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        output: null,
        byteSize: null,
        ruleCount: null,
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
            <Label htmlFor="css-beautify-input">{t('css_beautify.css_label')}</Label>
            <Textarea
              id="css-beautify-input"
              data-testid="css-beautify-input"
              rows={10}
              value={css}
              onChange={(e) => setCss(e.target.value)}
              placeholder={t('css_beautify.css_placeholder')}
              spellCheck={false}
              className="resize-y font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">{t('css_beautify.css_help')}</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="css-beautify-indent">{t('css_beautify.indent_label')}</Label>
            <Select value={indent} onValueChange={(v) => setIndent(v as IndentOption)}>
              <SelectTrigger
                id="css-beautify-indent"
                data-testid="css-beautify-indent"
                className="w-full sm:w-64"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {INDENT_OPTIONS.map((opt) => (
                  <SelectItem key={opt} value={opt}>
                    {t(`css_beautify.indent_options.${opt}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{t('css_beautify.indent_help')}</p>
          </div>
          <div>
            <Button
              data-testid="css-beautify-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('css_beautify.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="css-beautify-error">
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
                data-testid="css-beautify-output"
                className="max-h-[32rem] overflow-auto whitespace-pre rounded-md border bg-muted/30 p-3 text-sm font-mono leading-relaxed"
              >
                {state.output}
              </pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCopy}
                  data-testid="css-beautify-copy"
                  className="gap-2"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  {state.ruleCount !== null ? (
                    <span data-testid="css-beautify-rules">
                      {t('css_beautify.rules', { rules: state.ruleCount })}
                    </span>
                  ) : null}
                  {state.byteSize !== null ? (
                    <span data-testid="css-beautify-bytes">
                      {t('css_beautify.bytes', { bytes: state.byteSize })}
                    </span>
                  ) : null}
                  {state.durationMs !== null ? (
                    <span data-testid="css-beautify-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="css-beautify-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
