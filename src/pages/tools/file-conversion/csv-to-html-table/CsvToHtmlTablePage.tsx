// CSV → HTML Table page (file_conversion.csv_to_html_table).

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { fileConversionRunner } from '@/lib/runners/file-conversion-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const SAMPLE = `Name,Score,Note
Alice,90,Top scorer
Bob,72,"Solid, consistent"
Charlie,84,Great improvement`;

export interface CsvToHtmlTablePageProps { category: PublicCategory; tool: PublicTool; }
export default function CsvToHtmlTablePage({ category, tool }: CsvToHtmlTablePageProps) {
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
  const [csv, setCsv] = useState(SAMPLE);
  const [delimiter, setDelimiter] = useState(',');
  const [hasHeader, setHasHeader] = useState(true);
  const [tableClass, setTableClass] = useState('');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await fileConversionRunner.run({
      toolId: 'file_conversion.csv_to_html_table',
      toolSlug: toolFullSlug,
      inputs: { csv, delimiter, has_header: hasHeader, table_class: tableClass },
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
            <Label htmlFor="cht-csv">{t('csv_to_html_table.csv_label')}</Label>
            <Textarea id="cht-csv" data-testid="cht-csv" rows={10} value={csv}
              onChange={(e) => setCsv(e.target.value)} spellCheck={false} className="resize-y font-mono text-sm" />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="cht-delim">{t('csv_to_html_table.delimiter_label')}</Label>
              <Input id="cht-delim" data-testid="cht-delim" type="text" value={delimiter}
                onChange={(e) => setDelimiter(e.target.value)} className="font-mono" maxLength={1} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="cht-class">{t('csv_to_html_table.class_label')}</Label>
              <Input id="cht-class" data-testid="cht-class" type="text" value={tableClass}
                onChange={(e) => setTableClass(e.target.value)} className="font-mono" placeholder="optional" />
            </div>
            <div className="flex items-end gap-2 pb-2">
              <Checkbox id="cht-header" data-testid="cht-header" checked={hasHeader}
                onCheckedChange={(v) => setHasHeader(v === true)} />
              <Label htmlFor="cht-header">{t('csv_to_html_table.header_label')}</Label>
            </div>
          </div>
          <div>
            <Button data-testid="cht-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="cht-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      {state.status === 'success' && state.html ? (
        <>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('csv_to_html_table.preview_heading')}</CardTitle></CardHeader>
            <CardContent>
              {/* eslint-disable-next-line react/no-danger -- runner output is HTML-escaped at the cell level */}
              <div data-testid="cht-preview" className="overflow-x-auto rounded-md border bg-muted/20 p-3 text-sm [&_table]:w-full [&_th]:bg-muted/50 [&_th]:text-left [&_th]:px-2 [&_th]:py-1 [&_td]:border-t [&_td]:px-2 [&_td]:py-1"
                dangerouslySetInnerHTML={{ __html: state.html }} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <pre data-testid="cht-html" className="max-h-72 overflow-auto whitespace-pre rounded-md border bg-muted/30 p-3 text-xs font-mono">{state.html}</pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="cht-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                </Button>
                <div className="flex gap-3 text-xs text-muted-foreground">
                  {state.rowCount !== null ? <span data-testid="cht-rows">{t('csv_to_html_table.rows_chip', { n: state.rowCount })}</span> : null}
                  {state.columnCount !== null ? <span data-testid="cht-cols">{t('csv_to_html_table.cols_chip', { n: state.columnCount })}</span> : null}
                  {state.durationMs !== null ? <span data-testid="cht-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
                </div>
              </div>
            </CardContent>
          </Card>
        </>
      ) : (
        <Card>
          <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground" data-testid="cht-placeholder">{t('shell.output_placeholder')}</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
