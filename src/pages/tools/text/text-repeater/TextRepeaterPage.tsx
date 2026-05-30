// Text Repeater page (TOOL-text.text_repeater — phase-5-tool-builds-p1).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// The "thin UI page" for the `text.text_repeater` tool. Mounted by the
// dispatcher in `src/pages/tools/_shipped/index.ts`, which the generic
// `/tools/:category/:slug` route consults before falling back to the
// placeholder shell.
//
// Scope owned by this file
// ─────────────────────────────────────────────────────────────────────────
//   - Textarea (`text`) + numeric Input (`count`, default 2, clamped
//     [0, 10000] by the runner) + text Input (`separator`, default '\n'
//     — the runner interprets the literal sequences `\n` and `\t` so
//     users can type them in a single-line field). Inventory inputs:
//     `planning/TOOLS_INVENTORY.json#tools[?tool_id=='text.text_repeater']`.
//   - Run button → dispatches to the shared `text-runner` via
//     `textRunner.run(...)`. The runner emits PRD-09 telemetry; the page
//     does NOT double-emit.
//   - Output card with a Copy button (writes to `navigator.clipboard`,
//     toast on success / failure) + duration chip.
//   - Inline error block when the runner returns `ok: false`.
//   - Smoke-test affordances via `data-testid` hooks.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { textRunner } from '@/lib/runners/text-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

/** Inventory default for `count` — keep aligned with `text-runner.ts#textRepeater`. */
const DEFAULT_COUNT = 2;
/** Runner clamps `count` to <= 10000; surface the cap in the input attrs. */
const MAX_COUNT = 10_000;
/** Inventory default for `separator` — the runner re-interprets `\n`/`\t` literals. */
const DEFAULT_SEPARATOR = '\\n';

export interface TextRepeaterPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function TextRepeaterPage({ category, tool }: TextRepeaterPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <TextRepeaterBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  output: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  output: null,
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

function TextRepeaterBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('');
  // count is held as a string so the user can clear the field mid-edit; the
  // runner Float-parses + Math.max(0, Math.floor(...)) at dispatch time.
  const [count, setCount] = useState<string>(String(DEFAULT_COUNT));
  const [separator, setSeparator] = useState<string>(DEFAULT_SEPARATOR);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ status: 'running', output: null, errorCode: null, errorMessage: null, durationMs: null });

    const parsedCount = Number(count);
    const result = await textRunner.run({
      toolId: 'text.text_repeater',
      toolSlug: toolFullSlug,
      inputs: {
        text,
        count: Number.isFinite(parsedCount) ? parsedCount : DEFAULT_COUNT,
        separator,
      },
    });

    if (result.ok) {
      const outputText = typeof result.outputs.text === 'string' ? result.outputs.text : '';
      setState({
        status: 'success',
        output: outputText,
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        output: null,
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
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED'
    ? t('shell.error_validation')
    : state.errorCode === 'NOT_IMPLEMENTED'
      ? t('shell.error_not_implemented')
      : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="text-repeater-text">{t('text_repeater.text_label')}</Label>
            <Textarea
              id="text-repeater-text"
              data-testid="text-repeater-text"
              rows={5}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('text_repeater.text_placeholder')}
              className="resize-y font-mono"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="text-repeater-count">{t('text_repeater.count_label')}</Label>
              <Input
                id="text-repeater-count"
                data-testid="text-repeater-count"
                type="number"
                inputMode="numeric"
                min={0}
                max={MAX_COUNT}
                step={1}
                value={count}
                onChange={(e) => setCount(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                {t('text_repeater.count_help', { max: MAX_COUNT })}
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="text-repeater-separator">{t('text_repeater.separator_label')}</Label>
              <Input
                id="text-repeater-separator"
                data-testid="text-repeater-separator"
                type="text"
                value={separator}
                onChange={(e) => setSeparator(e.target.value)}
                placeholder={t('text_repeater.separator_placeholder')}
                className="font-mono"
              />
              <p className="text-xs text-muted-foreground">{t('text_repeater.separator_help')}</p>
            </div>
          </div>
          <div>
            <Button
              data-testid="text-repeater-run"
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
        <Alert variant="destructive" data-testid="text-repeater-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? (
            <AlertDescription className="break-words">{state.errorMessage}</AlertDescription>
          ) : null}
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.output !== null ? (
            <>
              <pre
                data-testid="text-repeater-output"
                className="whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 text-sm font-mono"
              >
                {state.output}
              </pre>
              <div className="flex items-center justify-between gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCopy}
                  data-testid="text-repeater-copy"
                  className="gap-2"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="text-repeater-duration">
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="text-repeater-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
