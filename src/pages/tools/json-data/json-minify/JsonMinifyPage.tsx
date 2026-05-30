// JSON Minifier page (TOOL-json_data.json_minify — phase-5-tool-builds-p0).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// The "thin UI page" for the `json_data.json_minify` tool. Mounted by the
// dispatcher in `src/pages/tools/_shipped/index.ts`. Second shipped tool
// in the `json_data` category after `json_format` — reuses the same
// page-folder convention (`pages/tools/json-data/<slug>/`) and the same
// `jsonDataRunner` module chunk (no per-tool runner chunk cost).
//
// Scope owned by this file
// ─────────────────────────────────────────────────────────────────────────
//   - Single textarea (`json`). No options / Select — minify is a single-
//     valued operation per `TOOLS_INVENTORY.json#tools[?tool_id=='json_data.json_minify']`.
//   - Minify button → dispatches to `json_data-runner` via direct module
//     import (same chunk-amortization as `JsonFormatPage`).
//   - Output card with a Copy button + runner duration metric.
//   - Inline error block when the runner returns `ok: false` — the
//     `jsonMinify()` handler raises `VALIDATION_FAILED` for empty input
//     or `JSON.parse` failures. The UI surfaces the runner's `errorMessage`
//     verbatim so users see the exact parse error.
//
// Out of scope
// ─────────────────────────────────────────────────────────────────────────
//   - Auto-run on input change (debounced) — minify is a manual button
//     action to keep the UX consistent with `json_format`. Large inputs
//     would otherwise pay a `JSON.parse` cost on every keystroke.
//   - Draft / history / favorites / share / embed / bulk action bar —
//     Batch 04 + SHARING-01.
//   - Keyboard shortcuts (Ctrl+Enter run) — §30 PRD-15 follow-up.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Minimize2 } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { jsonDataRunner } from '@/lib/runners/json_data-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface JsonMinifyPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function JsonMinifyPage({ category, tool }: JsonMinifyPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <JsonMinifyBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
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

function JsonMinifyBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [json, setJson] = useState('');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ status: 'running', output: null, errorCode: null, errorMessage: null, durationMs: null });

    const result = await jsonDataRunner.run({
      toolId: 'json_data.json_minify',
      toolSlug: toolFullSlug,
      inputs: { json },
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
  const errorBlurb =
    state.errorCode === 'VALIDATION_FAILED'
      ? t('shell.error_validation')
      : state.errorCode === 'NOT_IMPLEMENTED'
        ? t('shell.error_not_implemented')
        : t('shell.error_unknown');

  // Surface a small savings metric when both the input and minified output
  // are non-empty — purely informational, complements the duration chip.
  const inputBytes = json.length;
  const outputBytes = state.output?.length ?? 0;
  const savedBytes = inputBytes > 0 && outputBytes > 0 ? Math.max(0, inputBytes - outputBytes) : 0;
  const savedPct = inputBytes > 0 && outputBytes > 0 ? Math.round((savedBytes / inputBytes) * 100) : 0;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="json-minify-input">{t('json_minify.json_label')}</Label>
            <Textarea
              id="json-minify-input"
              data-testid="json-minify-input"
              rows={10}
              value={json}
              onChange={(e) => setJson(e.target.value)}
              placeholder={t('json_minify.json_placeholder')}
              spellCheck={false}
              className="resize-y font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">{t('json_minify.json_help')}</p>
          </div>
          <div>
            <Button
              data-testid="json-minify-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <Minimize2 className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('json_minify.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="json-minify-error">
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
          {state.status === 'success' && state.output !== null ? (
            <>
              <pre
                data-testid="json-minify-output"
                className="max-h-[32rem] overflow-auto whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 text-sm font-mono leading-relaxed"
              >
                {state.output}
              </pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCopy}
                  data-testid="json-minify-copy"
                  className="gap-2"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  {savedBytes > 0 ? (
                    <span data-testid="json-minify-savings">
                      {t('json_minify.bytes_saved', { saved: savedBytes, pct: savedPct })}
                    </span>
                  ) : null}
                  {state.durationMs !== null ? (
                    <span data-testid="json-minify-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="json-minify-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
