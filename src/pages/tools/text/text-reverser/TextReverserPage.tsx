// Text Reverser page (TOOL-text.text_reverser — phase-5-tool-builds-p1).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// The "thin UI page" for the `text.text_reverser` tool. Mounted by the
// dispatcher in `src/pages/tools/_shipped/index.ts`, which the generic
// `/tools/:category/:slug` route consults before falling back to the
// placeholder shell.
//
// Scope owned by this file
// ─────────────────────────────────────────────────────────────────────────
//   - Textarea + mode <Select>. Mode list is the inventory's
//     `inputs[1].options[]` byte-for-byte — see
//     `planning/TOOLS_INVENTORY.json#tools[?tool_id=='text.text_reverser']`.
//     Three modes: `char` (grapheme-cluster reverse via Intl.Segmenter),
//     `word` (whitespace-token reverse, preserves runs of whitespace),
//     `line` (reverse the line ordering — newline becomes the join).
//   - Run button → dispatches to the shared `text-runner` via
//     `textRunner.run(...)`. The runner emits PRD-09 telemetry; the page
//     does NOT double-emit.
//   - Output card with a Copy button (writes to `navigator.clipboard`,
//     toast on success / failure).
//   - Inline error block when the runner returns `ok: false`.
//   - Smoke-test affordances via `data-testid` hooks.
//
// Out of scope
// ─────────────────────────────────────────────────────────────────────────
//   - Draft / history / favorites / share / embed — Batch 04 + SHARING-01.
//   - Keyboard shortcuts — ui-architecture §30 follow-up.
//   - Emoji-aware vs naive char-reverse toggle — the runner already uses
//     grapheme segmentation by default so 👨‍👩‍👧‍👦-style ZWJ sequences
//     reverse as a single unit; no per-page knob exposed.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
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
import { textRunner } from '@/lib/runners/text-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

/**
 * Canonical reverse-mode options, mirrored from TOOLS_INVENTORY.json. Keep
 * this in sync with `text-runner.ts#textReverser()` — divergence is a
 * silent bug class because the runner returns `VALIDATION_FAILED` for an
 * unknown mode and the user never sees the option name in the error.
 */
const MODE_OPTIONS = ['char', 'word', 'line'] as const;
type ReverseMode = (typeof MODE_OPTIONS)[number];

/** Inventory default — keep aligned with the runner's `asString` fallback. */
const DEFAULT_MODE: ReverseMode = 'char';

export interface TextReverserPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function TextReverserPage({ category, tool }: TextReverserPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <TextReverserBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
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

function TextReverserBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('');
  const [mode, setMode] = useState<ReverseMode>(DEFAULT_MODE);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ status: 'running', output: null, errorCode: null, errorMessage: null, durationMs: null });

    const result = await textRunner.run({
      toolId: 'text.text_reverser',
      toolSlug: toolFullSlug,
      inputs: { text, mode },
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
            <Label htmlFor="text-reverser-text">{t('text_reverser.text_label')}</Label>
            <Textarea
              id="text-reverser-text"
              data-testid="text-reverser-text"
              rows={6}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('text_reverser.text_placeholder')}
              className="resize-y font-mono"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="text-reverser-mode">{t('text_reverser.mode_label')}</Label>
            <Select value={mode} onValueChange={(v) => setMode(v as ReverseMode)}>
              <SelectTrigger id="text-reverser-mode" data-testid="text-reverser-mode">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MODE_OPTIONS.map((opt) => (
                  <SelectItem key={opt} value={opt}>
                    {t(`text_reverser.mode_options.${opt}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{t('text_reverser.mode_help')}</p>
          </div>
          <div>
            <Button
              data-testid="text-reverser-run"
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
        <Alert variant="destructive" data-testid="text-reverser-error">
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
                data-testid="text-reverser-output"
                className="whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 text-sm font-mono"
              >
                {state.output}
              </pre>
              <div className="flex items-center justify-between gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCopy}
                  data-testid="text-reverser-copy"
                  className="gap-2"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="text-reverser-duration">
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="text-reverser-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
