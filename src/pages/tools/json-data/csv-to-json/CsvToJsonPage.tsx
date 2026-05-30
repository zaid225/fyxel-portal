// CSV to JSON page (TOOL-json_data.csv_to_json — phase-5-tool-builds-p0).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// The "thin UI page" for the `json_data.csv_to_json` tool. Fifth shipped
// tool in the `json_data` category — the inverse of `json_to_csv`, which
// shipped in the prior iteration. Reuses the same page-folder convention
// (`pages/tools/json-data/<slug>/`), the same `jsonDataRunner` module
// chunk, and the same defensive output-readers pattern.
//
// Load-bearing contract pins (runner at `src/lib/runners/json_data-runner.ts:510-530`)
// ─────────────────────────────────────────────────────────────────────────
//   1. Transformer tool (like the rest of the json_data family except
//      json_validate): validation failures travel as `ok: false` with
//      `errorCode: 'VALIDATION_FAILED'`. Missing `csv` input raises
//      "Missing required input: csv" and lands in the destructive Alert.
//   2. The `delimiter` Select MUST emit the literal escape `'\\t'` (two
//      chars: backslash + 't') for the Tab option. The runner does a
//      string-compare against that exact two-character sequence and only
//      then substitutes a real `\t`. Any other value (`,`, `;`, `|`)
//      passes through to `parseCsv()` unchanged. See line 514.
//   3. Empty-input branch: `parseCsv('', ...)` returns `[]`, so the
//      runner short-circuits to `{ json: [], row_count: 0 }` with NO
//      `text` field and NO `columns` field. The defensive readers below
//      (`readText` returns `''`; `readRowCount`/`readColumnCount` return
//      null when fields are missing or wrong-typed) keep the page from
//      rendering "undefined rows · undefined columns" in that branch.
//   4. `has_header=false` branch: returns `{ json: rows, text: <pretty
//      JSON of rows>, row_count: rows.length, columns: null }`. We hide
//      the meta chip whenever `columns` isn't a non-empty array, so the
//      chip just disappears when the user toggles off the header switch.
//      Row count is still in `row_count` but we treat the pair as a
//      package — column count is the more user-facing number for the
//      header-on workflow.
//   5. Output `text` is `JSON.stringify(data, null, 2)` — 2-space-indented
//      pretty JSON. Rendered in a `<pre>` with the same font-mono / muted
//      background as the sibling json_data output cards.
//
// Scope owned by this file
// ─────────────────────────────────────────────────────────────────────────
//   - Single textarea (`csv`) + delimiter <Select> + has_header <Switch>.
//   - Convert button → dispatches to `json_data-runner` via direct module
//     import (same chunk-amortization as the sibling json_data pages).
//   - Output card: pre-rendered pretty-printed JSON, Copy button, runner
//     duration chip, plus a "{{rows}} rows · {{cols}} columns" meta chip
//     when the runner returned both fields.
//   - Destructive Alert on `ok: false`.
//
// Out of scope
// ─────────────────────────────────────────────────────────────────────────
//   - Auto-run on input change (debounced) — Convert is a manual button
//     to keep parity with the sibling json_data tools and avoid parsing
//     large pastes on every keystroke.
//   - Custom delimiter (free-text) — Batch 04 follow-up if the four
//     canonical separators don't cover real-world demand.
//   - Type inference (numbers / booleans) — the runner intentionally
//     keeps all cell values as strings; a `json_data.csv_to_json_typed`
//     tool can ship later if needed.
//   - Download-as-file CTA — Batch 04 file-output PRD.
//   - Draft / history / favorites / share / embed / bulk action bar —
//     Batch 04 + SHARING-01.
//   - Keyboard shortcuts (Ctrl+Enter run) — §30 PRD-15 follow-up.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Braces, Copy } from 'lucide-react';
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
import { Switch } from '@/components/ui/switch';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { jsonDataRunner } from '@/lib/runners/json_data-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface CsvToJsonPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

/**
 * Delimiter option values that match the runner's expectations 1:1.
 *  - `','` / `';'` / `'|'` pass straight through to `parseCsv()`.
 *  - `'\\t'` (literal backslash + 't') is the string the runner regexp
 *    matches against; it converts to a real `\t` inside the runner before
 *    being passed to `parseCsv()`. DO NOT send `'\t'` from the UI — that
 *    would bypass the runner's escape-handling and ship a control char
 *    over the runner contract.
 */
const DELIMITER_OPTIONS = [
  { value: ',', labelKey: 'comma' as const },
  { value: ';', labelKey: 'semicolon' as const },
  { value: '\\t', labelKey: 'tab' as const },
  { value: '|', labelKey: 'pipe' as const },
];

type DelimiterValue = (typeof DELIMITER_OPTIONS)[number]['value'];

export default function CsvToJsonPage({ category, tool }: CsvToJsonPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <CsvToJsonBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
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
// `{ json, text, row_count, columns }` on the populated branches, but the
// empty-input branch only returns `{ json: [], row_count: 0 }` — no
// `text`, no `columns`. The `has_header=false` branch returns
// `columns: null`. Treat missing / wrong-typed fields as null so the
// meta chip silently hides instead of rendering "undefined rows · undefined columns".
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

function CsvToJsonBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [csv, setCsv] = useState('');
  const [delimiter, setDelimiter] = useState<DelimiterValue>(',');
  const [hasHeader, setHasHeader] = useState(true);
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
      toolId: 'json_data.csv_to_json',
      toolSlug: toolFullSlug,
      inputs: { csv, delimiter, has_header: hasHeader },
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

  // Meta chip only renders when BOTH numbers are meaningful. The empty
  // branch returns `{ json: [], row_count: 0 }` (no columns) and the
  // has_header=false branch returns `columns: null` — in both cases the
  // chip silently hides, which is the right UX (showing "0 columns" or
  // "— columns" would be noisy).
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
            <Label htmlFor="csv-to-json-input">{t('csv_to_json.csv_label')}</Label>
            <Textarea
              id="csv-to-json-input"
              data-testid="csv-to-json-input"
              rows={10}
              value={csv}
              onChange={(e) => setCsv(e.target.value)}
              placeholder={t('csv_to_json.csv_placeholder')}
              spellCheck={false}
              className="resize-y font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">{t('csv_to_json.csv_help')}</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="csv-to-json-delimiter">{t('csv_to_json.delimiter_label')}</Label>
              <Select
                value={delimiter}
                onValueChange={(v) => setDelimiter(v as DelimiterValue)}
              >
                <SelectTrigger id="csv-to-json-delimiter" data-testid="csv-to-json-delimiter">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DELIMITER_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {t(`csv_to_json.delimiter_options.${opt.labelKey}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="csv-to-json-has-header">{t('csv_to_json.has_header_label')}</Label>
              <div className="flex h-9 items-center">
                <Switch
                  id="csv-to-json-has-header"
                  data-testid="csv-to-json-has-header"
                  checked={hasHeader}
                  onCheckedChange={setHasHeader}
                />
              </div>
            </div>
          </div>
          <div>
            <Button
              data-testid="csv-to-json-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <Braces className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('csv_to_json.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="csv-to-json-error">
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
          {state.status === 'success' && state.output !== null && state.output !== '' ? (
            <>
              <pre
                data-testid="csv-to-json-output"
                className="max-h-[32rem] overflow-auto whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 text-sm font-mono leading-relaxed"
              >
                {state.output}
              </pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCopy}
                  data-testid="csv-to-json-copy"
                  className="gap-2"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  {showMeta ? (
                    <span data-testid="csv-to-json-meta">
                      {t('csv_to_json.meta', {
                        rows: state.rowCount,
                        cols: state.columnCount,
                      })}
                    </span>
                  ) : null}
                  {state.durationMs !== null ? (
                    <span data-testid="csv-to-json-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="csv-to-json-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
