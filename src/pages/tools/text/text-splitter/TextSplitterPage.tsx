// Text Splitter page (TOOL-text.text_splitter — phase-5-tool-builds-p1).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// Thin UI for the LIVE `text.text_splitter` handler in `text-runner`. The
// runner splits `text` on `delimiter` (literal `\n` / `\t` escapes are
// translated to real newline/tab before split) and emits `{ parts, count }`.
//
// Scope owned by this file
// ─────────────────────────────────────────────────────────────────────────
//   - Textarea (`text`) + delimiter <Input> (default `\n`, the runner's
//     own default — matches inventory `inputs[1].default` byte-for-byte).
//   - Run button → dispatches to `text-runner`.
//   - Output: numbered list of parts in a `<pre>` block (one-per-line with
//     a fixed-width index gutter — matches the `add_line_numbers` page
//     pattern), plus count chip + duration chip + Copy button (writes the
//     parts joined by newline to clipboard, the most useful round-trip).
//   - Inline destructive `<Alert>` for VALIDATION_FAILED / HANDLER_THREW.
//
// Runner contract pins (`src/lib/runners/text-runner.ts:textSplitter`)
// ─────────────────────────────────────────────────────────────────────────
//   1. Required input `text: string`. Missing / empty → VALIDATION_FAILED.
//   2. `delimiter: string` defaults to `'\n'`. Literal `\n` / `\t`
//      sequences in the input are translated to real newline/tab. Empty
//      delimiter (after normalisation) → VALIDATION_FAILED.
//   3. Output shape: { parts: string[], count: number }. Page reads both.
//
// `plan_gate='free'` default → no `<PermissionGuard>` wrap.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { textRunner } from '@/lib/runners/text-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const DEFAULT_DELIMITER = '\\n';

export interface TextSplitterPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function TextSplitterPage({ category, tool }: TextSplitterPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <TextSplitterBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  parts: string[] | null;
  count: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  parts: null,
  count: null,
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

function readParts(outputs: unknown): string[] | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const v = (outputs as Record<string, unknown>).parts;
  if (!Array.isArray(v)) return null;
  return v.map((p) => (typeof p === 'string' ? p : String(p)));
}

function readNumber(outputs: unknown, key: string): number | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const v = (outputs as Record<string, unknown>)[key];
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
}

function TextSplitterBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('');
  const [delimiter, setDelimiter] = useState(DEFAULT_DELIMITER);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });

    const result = await textRunner.run({
      toolId: 'text.text_splitter',
      toolSlug: toolFullSlug,
      inputs: { text, delimiter },
    });

    if (result.ok) {
      setState({
        status: 'success',
        parts: readParts(result.outputs),
        count: readNumber(result.outputs, 'count'),
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        parts: null,
        count: null,
        errorCode: result.errorCode,
        errorMessage: result.errorMessage,
        durationMs: result.durationMs,
      });
    }
  }

  async function handleCopy() {
    if (state.parts === null) return;
    try {
      await navigator.clipboard.writeText(state.parts.join('\n'));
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

  const showOutput =
    state.status === 'success' && state.parts !== null && state.parts.length > 0;
  // Right-align the index gutter against the highest part number so all
  // numbers line up (same trick `add_line_numbers` uses internally).
  const gutterWidth = state.parts ? String(state.parts.length).length : 1;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="text-splitter-text">{t('text_splitter.text_label')}</Label>
            <Textarea
              id="text-splitter-text"
              data-testid="text-splitter-text"
              rows={6}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('text_splitter.text_placeholder')}
              spellCheck={false}
              className="resize-y font-mono"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="text-splitter-delimiter">
              {t('text_splitter.delimiter_label')}
            </Label>
            <Input
              id="text-splitter-delimiter"
              data-testid="text-splitter-delimiter"
              value={delimiter}
              onChange={(e) => setDelimiter(e.target.value)}
              placeholder={t('text_splitter.delimiter_placeholder')}
              className="font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">
              {t('text_splitter.delimiter_help')}
            </p>
          </div>
          <div>
            <Button
              data-testid="text-splitter-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="text-splitter-error">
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
          {showOutput && state.parts !== null ? (
            <>
              <pre
                data-testid="text-splitter-output"
                aria-label={t('text_splitter.parts_aria')}
                className="max-h-[24rem] overflow-auto whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 text-sm font-mono"
              >
                {state.parts
                  .map(
                    (p, i) =>
                      `${String(i + 1).padStart(gutterWidth, ' ')}. ${p}`,
                  )
                  .join('\n')}
              </pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCopy}
                  data-testid="text-splitter-copy"
                  className="gap-2"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  {state.count !== null ? (
                    <span data-testid="text-splitter-count">
                      {t('text_splitter.count_chip', { count: state.count })}
                    </span>
                  ) : null}
                  {state.durationMs !== null ? (
                    <span data-testid="text-splitter-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="text-splitter-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
