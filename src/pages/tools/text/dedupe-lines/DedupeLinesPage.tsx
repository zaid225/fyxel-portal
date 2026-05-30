// Duplicate Line Remover page (TOOL-text.dedupe_lines — phase-5-tool-builds-p1).
//
// Thin UI for the LIVE `text.dedupe_lines` runner. The runner walks each
// line in-order, dropping lines whose key (lowercase if !caseSensitive)
// has already been emitted. First-occurrence order is preserved; the
// number of removed lines is returned alongside the deduplicated text.
//
// Scope owned by this file
// ─────────────────────────────────────────────────────────────────────────
//   - Textarea (`text`) for the input.
//   - Checkbox (`case_sensitive`, default true — matches runner default).
//   - Run button → dispatches to `text-runner`.
//   - Output: <pre> block, Copy button, removed-count chip, duration chip.
//   - Inline destructive <Alert> for VALIDATION_FAILED / HANDLER_THREW.
//
// Runner contract pins (`src/lib/runners/text-runner.ts:dedupeLines`)
// ─────────────────────────────────────────────────────────────────────────
//   1. Required input `text: string`. Missing → VALIDATION_FAILED (note:
//      empty STRING is accepted by text-runner's requireString — see
//      TextSplitterPage's run-log entry for the divergence).
//   2. `case_sensitive: boolean` defaults to true. Page exposes a Checkbox.
//   3. Splits on `/\r?\n/` (so CRLF inputs normalise to LF in output).
//   4. Output shape: `{ text: string, removed: number }`.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { textRunner } from '@/lib/runners/text-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface DedupeLinesPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function DedupeLinesPage({ category, tool }: DedupeLinesPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <DedupeLinesBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  output: string | null;
  removed: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  output: null,
  removed: null,
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

function readString(outputs: unknown, key: string): string | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const v = (outputs as Record<string, unknown>)[key];
  return typeof v === 'string' ? v : null;
}

function readNumber(outputs: unknown, key: string): number | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const v = (outputs as Record<string, unknown>)[key];
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
}

function DedupeLinesBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(true);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });

    const result = await textRunner.run({
      toolId: 'text.dedupe_lines',
      toolSlug: toolFullSlug,
      inputs: { text, case_sensitive: caseSensitive },
    });

    if (result.ok) {
      setState({
        status: 'success',
        output: readString(result.outputs, 'text'),
        removed: readNumber(result.outputs, 'removed'),
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        output: null,
        removed: null,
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

  const showOutput = state.status === 'success' && state.output !== null;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="dedupe-lines-text">{t('dedupe_lines.text_label')}</Label>
            <Textarea
              id="dedupe-lines-text"
              data-testid="dedupe-lines-text"
              rows={8}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('dedupe_lines.text_placeholder')}
              spellCheck={false}
              className="resize-y font-mono"
            />
          </div>
          <div className="flex items-start gap-3">
            <Checkbox
              id="dedupe-lines-case-sensitive"
              data-testid="dedupe-lines-case-sensitive"
              checked={caseSensitive}
              onCheckedChange={(v) => setCaseSensitive(v === true)}
            />
            <div className="space-y-1 leading-none">
              <Label htmlFor="dedupe-lines-case-sensitive" className="cursor-pointer">
                {t('dedupe_lines.case_sensitive_label')}
              </Label>
              <p className="text-xs text-muted-foreground">
                {t('dedupe_lines.case_sensitive_help')}
              </p>
            </div>
          </div>
          <div>
            <Button
              data-testid="dedupe-lines-run"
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
        <Alert variant="destructive" data-testid="dedupe-lines-error">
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
          {showOutput && state.output !== null ? (
            <>
              <pre
                data-testid="dedupe-lines-output"
                className="max-h-[24rem] overflow-auto whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 text-sm font-mono"
              >
                {state.output}
              </pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCopy}
                  data-testid="dedupe-lines-copy"
                  className="gap-2"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  {state.removed !== null ? (
                    <span data-testid="dedupe-lines-removed">
                      {t('dedupe_lines.removed_chip', { count: state.removed })}
                    </span>
                  ) : null}
                  {state.durationMs !== null ? (
                    <span data-testid="dedupe-lines-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="dedupe-lines-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
