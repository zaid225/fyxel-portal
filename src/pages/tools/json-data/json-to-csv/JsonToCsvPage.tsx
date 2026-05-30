// JSON to CSV page (TOOL-json_data.json_to_csv — phase-5-tool-builds-p0).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// The "thin UI page" for the `json_data.json_to_csv` tool. Fourth shipped
// tool in the `json_data` category after `json_format`, `json_minify`, and
// `json_validate`. Reuses the same page-folder convention
// (`pages/tools/json-data/<slug>/`) and the same `jsonDataRunner` module
// chunk — zero per-tool runner cost.
//
// Load-bearing contract pins (runner at `src/lib/runners/json_data-runner.ts`)
// ─────────────────────────────────────────────────────────────────────────
//   1. Transformer tool (like json_format / json_minify, unlike json_validate):
//      validation failures travel as `ok: false` with `errorCode:
//      'VALIDATION_FAILED'`. The UI surfaces those in a destructive Alert.
//   2. Input MUST be a top-level JSON ARRAY. The runner raises
//      ValidationError("JSON-to-CSV requires a top-level array of objects")
//      for non-array inputs (pinned by `json_data-runner.test.ts:280`).
//      The helper text under the textarea calls this out up front since
//      it's the most user-facing failure mode.
//   3. Empty array short-circuits: `'[]'` → `ok: true`, `outputs.text === ''`.
//      Column / row metadata are absent in that branch — the meta chip
//      only renders when both `row_count` and `columns.length` are truthy.
//   4. Output `text` is the serialized CSV with NO trailing newline.
//      Quoting / escaping is handled by `serializeCsv()` in the runner.
//
// Scope owned by this file
// ─────────────────────────────────────────────────────────────────────────
//   - Single textarea (`json`). No options / Select — json_to_csv is a
//     single-valued operation per `TOOLS_INVENTORY.json#tools[?tool_id=='json_data.json_to_csv']`.
//   - Convert button → dispatches to `json_data-runner` via direct module
//     import (same chunk-amortization as the sibling json_data pages).
//   - Output card: pre-rendered CSV payload, Copy button, runner duration
//     chip, plus a "{{rows}} rows · {{cols}} columns" meta chip when the
//     runner returned both fields. The page does NOT recompute `row_count`
//     or `columns.length` — it reads them directly off `result.outputs`.
//   - Destructive Alert on `ok: false` (mirrors json_format / json_minify).
//
// Out of scope
// ─────────────────────────────────────────────────────────────────────────
//   - Auto-run on input change (debounced) — Convert is a manual button
//     action to keep UX consistent with the sibling json_data tools. Large
//     inputs would otherwise pay a JSON.parse cost on every keystroke.
//   - Delimiter / custom-quote options — json_to_csv is fixed at comma in
//     the runner; the csv_format tool covers alignment / delimiter knobs.
//   - Download-as-file CTA — Batch 04 file-output PRD.
//   - Draft / history / favorites / share / embed / bulk action bar —
//     Batch 04 + SHARING-01.
//   - Keyboard shortcuts (Ctrl+Enter run) — §30 PRD-15 follow-up.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Table } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { jsonDataRunner } from '@/lib/runners/json_data-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface JsonToCsvPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function JsonToCsvPage({ category, tool }: JsonToCsvPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <JsonToCsvBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  output: string | null;
  rowCount: number | null;
  columnCount: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  output: null,
  rowCount: null,
  columnCount: null,
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

// Defensive readers for the runner's `outputs` shape. The contract says
// `{ text, columns, row_count }` on success, but the empty-array branch
// only returns `{ text: '' }` (no columns / row_count). Treat missing
// numeric / array fields as null so the meta chip silently hides instead
// of rendering "undefined rows · undefined columns".
function readRowCount(outputs: unknown): number | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const v = (outputs as Record<string, unknown>).row_count;
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function readColumnCount(outputs: unknown): number | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const v = (outputs as Record<string, unknown>).columns;
  return Array.isArray(v) ? v.length : null;
}

function readText(outputs: unknown): string {
  if (!outputs || typeof outputs !== 'object') return '';
  const v = (outputs as Record<string, unknown>).text;
  return typeof v === 'string' ? v : '';
}

function JsonToCsvBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [json, setJson] = useState('');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({
      status: 'running',
      output: null,
      rowCount: null,
      columnCount: null,
      errorCode: null,
      errorMessage: null,
      durationMs: null,
    });

    const result = await jsonDataRunner.run({
      toolId: 'json_data.json_to_csv',
      toolSlug: toolFullSlug,
      inputs: { json },
    });

    if (result.ok) {
      setState({
        status: 'success',
        output: readText(result.outputs),
        rowCount: readRowCount(result.outputs),
        columnCount: readColumnCount(result.outputs),
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        output: null,
        rowCount: null,
        columnCount: null,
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

  // Meta chip is only meaningful when BOTH numbers are present. The
  // empty-array branch returns `{ text: '' }` with no row_count / columns,
  // so we silently hide the chip there instead of showing "0 rows · 0 columns".
  const showMeta =
    state.status === 'success'
    && state.rowCount !== null
    && state.rowCount > 0
    && state.columnCount !== null
    && state.columnCount > 0;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="json-to-csv-input">{t('json_to_csv.json_label')}</Label>
            <Textarea
              id="json-to-csv-input"
              data-testid="json-to-csv-input"
              rows={10}
              value={json}
              onChange={(e) => setJson(e.target.value)}
              placeholder={t('json_to_csv.json_placeholder')}
              spellCheck={false}
              className="resize-y font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">{t('json_to_csv.json_help')}</p>
          </div>
          <div>
            <Button
              data-testid="json-to-csv-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <Table className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('json_to_csv.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="json-to-csv-error">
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
                data-testid="json-to-csv-output"
                className="max-h-[32rem] overflow-auto whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 text-sm font-mono leading-relaxed"
              >
                {state.output}
              </pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCopy}
                  data-testid="json-to-csv-copy"
                  className="gap-2"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  {showMeta ? (
                    <span data-testid="json-to-csv-meta">
                      {t('json_to_csv.meta', {
                        rows: state.rowCount,
                        cols: state.columnCount,
                      })}
                    </span>
                  ) : null}
                  {state.durationMs !== null ? (
                    <span data-testid="json-to-csv-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="json-to-csv-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
