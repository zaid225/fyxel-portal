// JSON → HTML Table page (file_conversion.json_to_html_table).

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
import { fileConversionRunner } from '@/lib/runners/file-conversion-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const SAMPLE = `[
  { "id": 1, "name": "Alice", "role": "Engineer" },
  { "id": 2, "name": "Bob", "role": "Designer", "active": true },
  { "id": 3, "name": "Charlie", "role": "PM" }
]`;

export interface JsonToHtmlTablePageProps { category: PublicCategory; tool: PublicTool; }
export default function JsonToHtmlTablePage({ category, tool }: JsonToHtmlTablePageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  html: string | null;
  rowCount: number | null;
  columnCount: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', html: null, rowCount: null, columnCount: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [json, setJson] = useState(SAMPLE);
  const [tableClass, setTableClass] = useState('');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await fileConversionRunner.run({
      toolId: 'file_conversion.json_to_html_table',
      toolSlug: toolFullSlug,
      inputs: { json, table_class: tableClass },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      setState({
        status: 'success',
        html: typeof o.html === 'string' ? o.html : null,
        rowCount: typeof o.row_count === 'number' ? o.row_count : null,
        columnCount: typeof o.column_count === 'number' ? o.column_count : null,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  async function handleCopy() {
    if (!state.html) return;
    try { await navigator.clipboard.writeText(state.html); toast.success(t('shell.copied')); }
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
            <Label htmlFor="jht-json">{t('json_to_html_table.json_label')}</Label>
            <Textarea id="jht-json" data-testid="jht-json" rows={10} value={json}
              onChange={(e) => setJson(e.target.value)} spellCheck={false} className="resize-y font-mono text-sm" />
            <p className="text-xs text-muted-foreground">{t('json_to_html_table.json_help')}</p>
          </div>
          <div className="space-y-2 sm:w-1/2">
            <Label htmlFor="jht-class">{t('json_to_html_table.class_label')}</Label>
            <Input id="jht-class" data-testid="jht-class" type="text" value={tableClass}
              onChange={(e) => setTableClass(e.target.value)} className="font-mono" placeholder="optional" />
          </div>
          <div>
            <Button data-testid="jht-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="jht-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      {state.status === 'success' && state.html ? (
        <>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('json_to_html_table.preview_heading')}</CardTitle></CardHeader>
            <CardContent>
              {/* eslint-disable-next-line react/no-danger -- runner output is HTML-escaped at the cell level */}
              <div data-testid="jht-preview" className="overflow-x-auto rounded-md border bg-muted/20 p-3 text-sm [&_table]:w-full [&_th]:bg-muted/50 [&_th]:text-left [&_th]:px-2 [&_th]:py-1 [&_td]:border-t [&_td]:px-2 [&_td]:py-1"
                dangerouslySetInnerHTML={{ __html: state.html }} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <pre data-testid="jht-html" className="max-h-72 overflow-auto whitespace-pre rounded-md border bg-muted/30 p-3 text-xs font-mono">{state.html}</pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="jht-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                </Button>
                <div className="flex gap-3 text-xs text-muted-foreground">
                  {state.rowCount !== null ? <span data-testid="jht-rows">{t('json_to_html_table.rows_chip', { n: state.rowCount })}</span> : null}
                  {state.columnCount !== null ? <span data-testid="jht-cols">{t('json_to_html_table.cols_chip', { n: state.columnCount })}</span> : null}
                  {state.durationMs !== null ? <span data-testid="jht-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
                </div>
              </div>
            </CardContent>
          </Card>
        </>
      ) : (
        <Card>
          <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground" data-testid="jht-placeholder">{t('shell.output_placeholder')}</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
