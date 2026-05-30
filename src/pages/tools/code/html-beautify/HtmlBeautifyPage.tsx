// HTML Beautifier page (TOOL-code.html_beautify — phase-5-tool-builds-p0).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// FIRST shipped tool in the `code` category — establishes the
// `pages/tools/code/<slug>/` page-folder convention, and FIRST consumer
// of the `code-formatter` runner. Rollup will inline the runner into
// this page chunk on first ship; the second `code-formatter` consumer
// (css_beautify or sql_format next) will trigger extraction into a
// shared chunk, mirroring the hash-generator amortization story.
//
// Scope owned by this file
// ─────────────────────────────────────────────────────────────────────────
//   - Textarea (`html`) + indent <Select> (`2` | `4` | `tab`). Defaults
//     mirror `code-formatter.htmlBeautify()` — `indent_size=2` when no
//     `indent` string is passed.
//   - Beautify button → dispatches to `codeFormatterRunner` via direct
//     module import (same chunk-size / no-extra-network-hop discipline
//     as the prior shipped tools).
//   - Output card with a Copy button, byte-size chip, line-count chip,
//     duration chip.
//   - Inline error block when the runner returns `ok: false`. The
//     `htmlBeautify()` handler raises `VALIDATION_FAILED` for empty
//     input via `requireString(inputs, 'html')`.
//
// Runner contract pins (`src/lib/runners/code-formatter.ts:271`)
// ─────────────────────────────────────────────────────────────────────────
//   1. Required input `html: string` (non-empty). Empty / missing →
//      `VALIDATION_FAILED`.
//   2. `indent` (string) takes precedence over `indent_size` (number).
//      For tabs, pass `indent: '\t'`. For space counts, pass
//      `indent_size: 2 | 4`.
//   3. Output `{ code, byte_size, line_count }` — `code` is the
//      formatted HTML; `byte_size` is UTF-8 byte length; `line_count`
//      is the number of emitted lines.
//   4. Verbatim content of `<script>`, `<style>`, `<pre>`, `<textarea>`
//      is preserved by the tokenizer — useful invariant to mention in
//      help copy so users know inline JS / CSS won't be mangled.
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

export interface HtmlBeautifyPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function HtmlBeautifyPage({ category, tool }: HtmlBeautifyPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <HtmlBeautifyBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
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

// Defensive readers — the runner contract says the fields are typed, but
// a wrong-typed value should not crash the page.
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

function HtmlBeautifyBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [html, setHtml] = useState('');
  const [indent, setIndent] = useState<IndentOption>(DEFAULT_INDENT);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });

    const result = await codeFormatterRunner.run({
      toolId: 'code.html_beautify',
      toolSlug: toolFullSlug,
      inputs: { html, ...indentInputs(indent) },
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
            <Label htmlFor="html-beautify-input">{t('html_beautify.html_label')}</Label>
            <Textarea
              id="html-beautify-input"
              data-testid="html-beautify-input"
              rows={10}
              value={html}
              onChange={(e) => setHtml(e.target.value)}
              placeholder={t('html_beautify.html_placeholder')}
              spellCheck={false}
              className="resize-y font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">{t('html_beautify.html_help')}</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="html-beautify-indent">{t('html_beautify.indent_label')}</Label>
            <Select value={indent} onValueChange={(v) => setIndent(v as IndentOption)}>
              <SelectTrigger
                id="html-beautify-indent"
                data-testid="html-beautify-indent"
                className="w-full sm:w-64"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {INDENT_OPTIONS.map((opt) => (
                  <SelectItem key={opt} value={opt}>
                    {t(`html_beautify.indent_options.${opt}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{t('html_beautify.indent_help')}</p>
          </div>
          <div>
            <Button
              data-testid="html-beautify-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('html_beautify.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="html-beautify-error">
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
                data-testid="html-beautify-output"
                className="max-h-[32rem] overflow-auto whitespace-pre rounded-md border bg-muted/30 p-3 text-sm font-mono leading-relaxed"
              >
                {state.output}
              </pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCopy}
                  data-testid="html-beautify-copy"
                  className="gap-2"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  {state.lineCount !== null ? (
                    <span data-testid="html-beautify-lines">
                      {t('html_beautify.lines', { lines: state.lineCount })}
                    </span>
                  ) : null}
                  {state.byteSize !== null ? (
                    <span data-testid="html-beautify-bytes">
                      {t('html_beautify.bytes', { bytes: state.byteSize })}
                    </span>
                  ) : null}
                  {state.durationMs !== null ? (
                    <span data-testid="html-beautify-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="html-beautify-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
