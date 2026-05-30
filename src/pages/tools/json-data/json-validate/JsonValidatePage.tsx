// JSON Validator page (TOOL-json_data.json_validate — phase-5-tool-builds-p0).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// The "thin UI page" for the `json_data.json_validate` tool. Third shipped
// tool in the `json_data` category after `json_format` + `json_minify`.
// Reuses the same page-folder convention (`pages/tools/json-data/<slug>/`)
// and the same `jsonDataRunner` module chunk — zero per-tool runner cost.
//
// Load-bearing contract divergences from the prior two json_data ships
// ─────────────────────────────────────────────────────────────────────────
// `jsonValidate()` in the runner is NOT a transformer like format/minify —
// it's a verdict producer. It NEVER throws on invalid JSON; instead it
// returns `ok: true` with `{ valid: boolean, error: string | null,
// location: { line, column, position } | null }`. Implications:
//
//   1. NO destructive-error Alert path. The "invalid JSON" state is
//      surfaced inside the same output card as the "valid JSON" state —
//      red-tinted instead of green — because the runner considers both
//      outcomes a successful run.
//   2. The `error` and `location` keys are part of `result.outputs`,
//      not `result.errorMessage` / `result.errorCode`. The page reads
//      them off `result.outputs` directly.
//   3. Empty input is gracefully handled by the runner (returns
//      `{ valid: false, error: 'Empty input', location: null }`) so no
//      pre-validation guard is needed; the page can dispatch on any input.
//   4. NO Copy button — the output is a verdict (valid / invalid +
//      diagnostic), not a transformed payload users would paste elsewhere.
//      If users want a formatted re-pretty of valid JSON they have
//      `json_format`; this tool's job is the verdict + diagnostic only.
//
// Scope owned by this file
// ─────────────────────────────────────────────────────────────────────────
//   - Single textarea (`json`). No options / Select — validation is a
//     single-valued operation per `TOOLS_INVENTORY.json#tools[?tool_id=='json_data.json_validate'].inputs`.
//   - Validate button → dispatches to `json_data-runner` via direct
//     module import (same chunk-amortization as `JsonFormatPage` and
//     `JsonMinifyPage`).
//   - Output card with verdict badge (valid green / invalid red), error
//     message + line/column readout on invalid, runner duration metric.
//
// Out of scope
// ─────────────────────────────────────────────────────────────────────────
//   - Auto-run on input change (debounced) — validate is a manual button
//     action to keep the UX consistent with json_format / json_minify.
//     Auto-validate would also surface "invalid" verdicts mid-typing
//     which is noisy.
//   - Visual error caret in the textarea pointing at the offending
//     line/column — landed in a future iteration when an inline editor
//     replaces the plain textarea.
//   - Draft / history / favorites / share / embed / bulk action bar —
//     Batch 04 + SHARING-01.
//   - Keyboard shortcuts (Ctrl+Enter run) — §30 PRD-15 follow-up.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, ShieldCheck, XCircle } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { jsonDataRunner } from '@/lib/runners/json_data-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface JsonValidatePageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function JsonValidatePage({ category, tool }: JsonValidatePageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <JsonValidateBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface ErrorLocation {
  line: number;
  column: number;
  position: number;
}

interface ValidateResult {
  valid: boolean;
  error: string | null;
  location: ErrorLocation | null;
}

interface RunState {
  status: 'idle' | 'running' | 'result' | 'error';
  verdict: ValidateResult | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  verdict: null,
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

// Defensive normaliser: the runner currently returns a stable
// `{ valid, error, location }` shape, but any future runner-output reshape
// (renamed keys, additional fields) shouldn't crash this page. The
// normaliser drops entries that don't match the contract instead of
// throwing — visible degradation is "no verdict shown" not a white screen.
function normaliseVerdict(outputs: unknown): ValidateResult | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const o = outputs as Record<string, unknown>;
  if (typeof o.valid !== 'boolean') return null;
  const error = typeof o.error === 'string' ? o.error : null;
  const rawLoc = o.location;
  let location: ErrorLocation | null = null;
  if (rawLoc && typeof rawLoc === 'object') {
    const l = rawLoc as Record<string, unknown>;
    if (
      typeof l.line === 'number'
      && typeof l.column === 'number'
      && typeof l.position === 'number'
    ) {
      location = { line: l.line, column: l.column, position: l.position };
    }
  }
  return { valid: o.valid, error, location };
}

function JsonValidateBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [json, setJson] = useState('');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ status: 'running', verdict: null, errorCode: null, errorMessage: null, durationMs: null });

    const result = await jsonDataRunner.run({
      toolId: 'json_data.json_validate',
      toolSlug: toolFullSlug,
      inputs: { json },
    });

    if (result.ok) {
      const verdict = normaliseVerdict(result.outputs);
      setState({
        status: 'result',
        verdict,
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      // Reserved path for unexpected runner failures (e.g. missing `json`
      // key entirely — RequireString would throw VALIDATION_FAILED). The
      // normal "invalid JSON" verdict travels the result branch above.
      setState({
        status: 'error',
        verdict: null,
        errorCode: result.errorCode,
        errorMessage: result.errorMessage,
        durationMs: result.durationMs,
      });
    }
  }

  const isRunning = state.status === 'running';
  const verdict = state.verdict;
  const errorBlurb =
    state.errorCode === 'VALIDATION_FAILED'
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
            <Label htmlFor="json-validate-input">{t('json_validate.json_label')}</Label>
            <Textarea
              id="json-validate-input"
              data-testid="json-validate-input"
              rows={10}
              value={json}
              onChange={(e) => setJson(e.target.value)}
              placeholder={t('json_validate.json_placeholder')}
              spellCheck={false}
              className="resize-y font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">{t('json_validate.json_help')}</p>
          </div>
          <div>
            <Button
              data-testid="json-validate-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('json_validate.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="json-validate-error">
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
          {state.status === 'result' && verdict !== null ? (
            <div className="space-y-3">
              {verdict.valid ? (
                <div
                  data-testid="json-validate-verdict-valid"
                  className="flex items-start gap-3 rounded-md border border-emerald-500/30 bg-emerald-500/10 p-3"
                >
                  <CheckCircle2
                    className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-sm font-medium text-emerald-700 dark:text-emerald-300">
                      {t('json_validate.result.valid_title')}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {t('json_validate.result.valid_blurb')}
                    </p>
                  </div>
                </div>
              ) : (
                <div
                  data-testid="json-validate-verdict-invalid"
                  className="flex items-start gap-3 rounded-md border border-rose-500/30 bg-rose-500/10 p-3"
                >
                  <XCircle
                    className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400"
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-sm font-medium text-rose-700 dark:text-rose-300">
                      {t('json_validate.result.invalid_title')}
                    </p>
                    {verdict.location ? (
                      <p
                        data-testid="json-validate-location"
                        className="text-xs text-rose-700/80 dark:text-rose-300/80"
                      >
                        {t('json_validate.result.location', {
                          line: verdict.location.line,
                          column: verdict.location.column,
                        })}
                      </p>
                    ) : null}
                    {verdict.error ? (
                      <pre
                        data-testid="json-validate-error-message"
                        className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded border border-rose-500/20 bg-background/60 p-2 font-mono text-xs"
                      >
                        {verdict.error}
                      </pre>
                    ) : null}
                  </div>
                </div>
              )}

              {state.durationMs !== null ? (
                <div className="flex justify-end">
                  <span
                    data-testid="json-validate-duration"
                    className="text-xs text-muted-foreground"
                  >
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                </div>
              ) : null}
            </div>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="json-validate-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
