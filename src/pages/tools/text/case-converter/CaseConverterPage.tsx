// Case Converter page (TOOL-text.case_converter — phase-5-tool-builds-p0).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// The "thin UI page" for the `text.case_converter` tool. Mounted by the
// dispatcher in `src/pages/tools/_shipped/index.ts`, which the generic
// `/tools/:category/:slug` route consults before falling back to the
// placeholder shell.
//
// Scope owned by this file
// ─────────────────────────────────────────────────────────────────────────
//   - Textarea + format <Select>. Format list is the inventory's
//     `inputs[1].options[]` byte-for-byte — see
//     `planning/TOOLS_INVENTORY.json#tools[?tool_id=='text.case_converter']`.
//   - Run button → dispatches to the shared `text-runner` via
//     `getRunner('text-runner').run(...)`. The runner emits PRD-09
//     `tool.run.started` + `tool.run.completed` / `tool.run.failed`
//     telemetry on its own — this page MUST NOT double-emit.
//   - Output card with a Copy button (writes to `navigator.clipboard`,
//     toast on success / failure).
//   - Inline error block when the runner returns `ok: false`.
//   - Smoke-test affordances (`data-testid` hooks per
//     `__tests__/CaseConverterPage.test.tsx`).
//
// Out of scope
// ─────────────────────────────────────────────────────────────────────────
//   - Draft/history/favorites/share/embed/bulk action bar — Batch 04 +
//     SHARING-01 (phase-2c universal share-link primitive).
//   - Keyboard shortcuts (Ctrl+Enter run, Ctrl+S save) — ui-architecture
//     §30 follow-up.
//   - i18n for the 8 format-option labels in the dropdown — currently
//     sourced from the `tools` namespace (en-US only); es-ES / hi-IN
//     translations land in T-205 / T-GDRIVE-84 translator pass.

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
// Import the text-runner directly (not via the registry barrel) so this
// page's lazy chunk does NOT drag in the other 12 category runners. The
// dispatcher in `[category]/[slug]/index.tsx` consults the registry to
// pick this page, but once we're rendered we know exactly which runner
// we need — no point pulling json_data-runner / pdf-runner / etc into
// this chunk graph.
import { textRunner } from '@/lib/runners/text-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

/**
 * Canonical case-format options, mirrored from TOOLS_INVENTORY.json. Keep
 * this in sync with `text-runner.ts#convertCase()` — divergence is a
 * silent bug class because the runner returns `VALIDATION_FAILED` for an
 * unknown format and the user never sees the option name in the error
 * (and the option simply doesn't appear in the dropdown). The runtime
 * smoke test in `__tests__/CaseConverterPage.test.tsx` pins the option
 * count + ids so a stray rename trips CI.
 */
const FORMAT_OPTIONS = [
  'upper',
  'lower',
  'title',
  'sentence',
  'camel',
  'snake',
  'kebab',
  'constant',
  'pascal',
  'dot',
] as const;
type CaseFormat = (typeof FORMAT_OPTIONS)[number];

/** Inventory `inputs[1].default = 'upper'` — keep aligned. */
const DEFAULT_FORMAT: CaseFormat = 'upper';

export interface CaseConverterPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function CaseConverterPage({ category, tool }: CaseConverterPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <CaseConverterBody toolSlug={tool.slug} toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolSlug: string;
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

function CaseConverterBody({ toolSlug: _toolSlug, toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('');
  const [format, setFormat] = useState<CaseFormat>(DEFAULT_FORMAT);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ status: 'running', output: null, errorCode: null, errorMessage: null, durationMs: null });

    const result = await textRunner.run({
      toolId: 'text.case_converter',
      toolSlug: toolFullSlug,
      inputs: { text, format },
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
            <Label htmlFor="case-converter-text">{t('case_converter.text_label')}</Label>
            <Textarea
              id="case-converter-text"
              data-testid="case-converter-text"
              rows={6}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('case_converter.text_placeholder')}
              className="resize-y"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="case-converter-format">{t('case_converter.format_label')}</Label>
            <Select value={format} onValueChange={(v) => setFormat(v as CaseFormat)}>
              <SelectTrigger id="case-converter-format" data-testid="case-converter-format">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {FORMAT_OPTIONS.map((opt) => (
                  <SelectItem key={opt} value={opt}>
                    {t(`case_converter.format_options.${opt}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{t('case_converter.format_help')}</p>
          </div>
          <div>
            <Button
              data-testid="case-converter-run"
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
        <Alert variant="destructive" data-testid="case-converter-error">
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
                data-testid="case-converter-output"
                className="whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 text-sm font-mono"
              >
                {state.output}
              </pre>
              <div className="flex items-center justify-between gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCopy}
                  data-testid="case-converter-copy"
                  className="gap-2"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="case-converter-duration">
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="case-converter-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
