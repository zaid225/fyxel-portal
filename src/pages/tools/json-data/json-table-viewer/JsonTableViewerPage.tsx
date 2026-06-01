// JSON Table Viewer page (json_data.json_table_viewer).
//
// Runner: { json } → { rows, columns, row_count }. Requires top-level array.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play, Table as TableIcon } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { jsonDataRunner } from '@/lib/runners/json_data-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface TableState {
  rows: Record<string, unknown>[];
  columns: string[];
  row_count: number;
}

export interface JsonTableViewerPageProps { category: PublicCategory; tool: PublicTool; }
export default function JsonTableViewerPage({ category, tool }: JsonTableViewerPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  table: TableState | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', table: null, errorCode: null, errorMessage: null, durationMs: null };

function formatCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') {
    try { return JSON.stringify(v); } catch { return String(v); }
  }
  return String(v);
}

function Body({ toolFullSlug }: { toolFullSlug: string }) {
  const { t } = useTranslation('tools');
  const [json, setJson] = useState('');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await jsonDataRunner.run({
      toolId: 'json_data.json_table_viewer',
      toolSlug: toolFullSlug,
      inputs: { json },
    });
    if (result.ok) {
      const o = result.outputs as Partial<TableState>;
      setState({
        status: 'success',
        table: {
          rows: Array.isArray(o.rows) ? (o.rows as Record<string, unknown>[]) : [],
          columns: Array.isArray(o.columns) ? o.columns : [],
          row_count: typeof o.row_count === 'number' ? o.row_count : 0,
        },
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({ status: 'error', table: null, errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }

  async function handleCopyTsv() {
    if (state.table === null || state.table.columns.length === 0) return;
    const { columns, rows } = state.table;
    const header = columns.join('\t');
    const body = rows.map((r) => columns.map((c) => formatCell(r[c]).replace(/\t/g, ' ').replace(/\n/g, ' ')).join('\t')).join('\n');
    try { await navigator.clipboard.writeText(`${header}\n${body}`); toast.success(t('json_table_viewer.tsv_copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }

  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="json-table-viewer-json">{t('json_table_viewer.json_label')}</Label>
            <Textarea
              id="json-table-viewer-json" data-testid="json-table-viewer-json" rows={10} value={json}
              onChange={(e) => setJson(e.target.value)} placeholder={t('json_table_viewer.json_placeholder')}
              className="resize-y font-mono text-xs" spellCheck={false}
            />
            <p className="text-xs text-muted-foreground">{t('json_table_viewer.help')}</p>
          </div>
          <Button data-testid="json-table-viewer-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
            <TableIcon className="h-4 w-4" aria-hidden="true" />
            {isRunning ? t('shell.running_cta') : t('json_table_viewer.run_cta')}
          </Button>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="json-table-viewer-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words font-mono text-xs">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}

      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.table !== null ? (
            state.table.rows.length > 0 ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-2">
                    <Badge variant="outline" data-testid="json-table-rows-chip">
                      {t('json_table_viewer.rows_chip', { count: state.table.row_count })}
                    </Badge>
                    <Badge variant="outline" data-testid="json-table-cols-chip">
                      {t('json_table_viewer.cols_chip', { count: state.table.columns.length })}
                    </Badge>
                  </div>
                  <Button variant="outline" size="sm" className="gap-2" onClick={handleCopyTsv} data-testid="json-table-copy-tsv">
                    <Copy className="h-3.5 w-3.5" />
                    {t('json_table_viewer.copy_tsv')}
                  </Button>
                </div>

                <div className="overflow-auto max-h-[60vh] rounded-md border" data-testid="json-table-viewer-table">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/40 sticky top-0">
                      <tr>
                        {state.table.columns.map((c) => (
                          <th key={c} className="px-3 py-2 text-left font-medium whitespace-nowrap">{c}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {state.table.rows.map((row, idx) => (
                        <tr key={idx} className="border-t" data-testid={`json-table-row-${idx}`}>
                          {state.table!.columns.map((c) => (
                            <td key={c} className="px-3 py-1.5 align-top font-mono break-words max-w-xs">
                              {formatCell(row[c])}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {state.durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="json-table-viewer-duration">
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                ) : null}
              </>
            ) : (
              <p className="text-sm text-muted-foreground" data-testid="json-table-viewer-empty">
                {t('json_table_viewer.empty')}
              </p>
            )
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="json-table-viewer-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
