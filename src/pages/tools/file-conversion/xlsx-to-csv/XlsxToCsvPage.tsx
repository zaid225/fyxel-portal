// XLSX → CSV (file_conversion.xlsx_to_csv).
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Download, FileSpreadsheet, Play, Upload, X } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { fileConversionRunner } from '@/lib/runners/file-conversion-runner';
import { readFileAsDataUrl, FileTooLargeError, formatBytes, DEFAULT_UPLOAD_MAX_BYTES } from '@/lib/file-read';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface XlsxToCsvPageProps { category: PublicCategory; tool: PublicTool; }
export default function XlsxToCsvPage({ category, tool }: XlsxToCsvPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; csv: string | null; sheets: readonly string[] | null; sheet: string | null; rowCount: number | null; ec: string | null; em: string | null; ms: number | null; }
const I: S = { status: 'idle', csv: null, sheets: null, sheet: null, rowCount: null, ec: null, em: null, ms: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const fileRef = useRef<HTMLInputElement>(null);
  const [xlsx, setXlsx] = useState('');
  const [fileName, setFileName] = useState('');
  const [pickedSheet, setPickedSheet] = useState('');
  const [state, setState] = useState<S>(I);
  async function pick(f: File) {
    try {
      const dataUrl = await readFileAsDataUrl(f);
      setXlsx(dataUrl); setFileName(f.name); setPickedSheet(''); setState(I);
    } catch (err) {
      const em = err instanceof FileTooLargeError
        ? t('shell.error_file_too_large', { defaultValue: `"${f.name}" is too large (max ${formatBytes(DEFAULT_UPLOAD_MAX_BYTES)}).`, name: f.name, size: formatBytes(DEFAULT_UPLOAD_MAX_BYTES) })
        : t('shell.error_file_read', { defaultValue: `Could not read "${f.name}".`, name: f.name });
      setState({ ...I, status: 'error', ec: 'VALIDATION_FAILED', em });
    }
  }
  function clear() { setXlsx(''); setFileName(''); setPickedSheet(''); setState(I); if (fileRef.current) fileRef.current.value = ''; }
  async function run() {
    if (!xlsx) return;
    setState({ ...I, status: 'running' });
    const r = await fileConversionRunner.run({ toolId: 'file_conversion.xlsx_to_csv', toolSlug: slug, inputs: { xlsx, sheet: pickedSheet } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      const sheets = Array.isArray(o.sheets) ? o.sheets.filter((x): x is string => typeof x === 'string') : null;
      setState({ status: 'success',
        csv: typeof o.csv === 'string' ? o.csv : null,
        sheets, sheet: typeof o.sheet === 'string' ? o.sheet : null,
        rowCount: typeof o.row_count === 'number' ? o.row_count : null,
        ec: null, em: null, ms: r.durationMs });
      if (typeof o.sheet === 'string') setPickedSheet(o.sheet);
    } else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage, ms: r.durationMs });
  }
  async function copy() { if (!state.csv) return; try { await navigator.clipboard.writeText(state.csv); toast.success(t('shell.copied')); } catch { toast.error(t('shell.copy_failed')); } }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-md border-2 border-dashed border-muted-foreground/20 p-4"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) pick(f); }}>
            {xlsx ? (
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <FileSpreadsheet className="h-5 w-5 text-muted-foreground shrink-0" />
                  <span className="font-mono text-sm truncate" data-testid="xlsx2csv-filename">{fileName}</span>
                </div>
                <div className="flex gap-2 shrink-0">
                  <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} className="gap-1"><Upload className="h-3 w-3" />{t('xlsx_to_csv.replace_cta')}</Button>
                  <Button variant="ghost" size="sm" onClick={clear} className="gap-1"><X className="h-3 w-3" />{t('xlsx_to_csv.clear_cta')}</Button>
                </div>
              </div>
            ) : (
              <div className="text-center py-4">
                <FileSpreadsheet className="mx-auto h-8 w-8 text-muted-foreground mb-2" />
                <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} data-testid="xlsx2csv-pick">{t('xlsx_to_csv.pick_cta')}</Button>
                <p className="mt-2 text-xs text-muted-foreground">{t('xlsx_to_csv.drop_help')}</p>
              </div>
            )}
            <input ref={fileRef} type="file" accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel" className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) pick(f); }} data-testid="xlsx2csv-file" />
          </div>
          {state.sheets && state.sheets.length > 1 ? (
            <div className="space-y-2 sm:w-1/2"><Label htmlFor="xlsx2csv-sheet">{t('xlsx_to_csv.sheet_label')}</Label>
              <Select value={pickedSheet || state.sheet || ''} onValueChange={setPickedSheet}>
                <SelectTrigger id="xlsx2csv-sheet" data-testid="xlsx2csv-sheet"><SelectValue /></SelectTrigger>
                <SelectContent>{state.sheets.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          ) : null}
          <Button onClick={run} disabled={!xlsx || state.status === 'running'} size="lg" className="gap-2" data-testid="xlsx2csv-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive" data-testid="xlsx2csv-error"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.csv ? (
            <>
              <pre data-testid="xlsx2csv-output" className="max-h-96 overflow-auto whitespace-pre rounded-md border bg-muted/30 p-3 text-xs font-mono">{state.csv}</pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={copy} className="gap-2" data-testid="xlsx2csv-copy"><Copy className="h-4 w-4" />{t('shell.copy_output')}</Button>
                  <Button asChild variant="outline" size="sm" className="gap-2"><a href={`data:text/csv;charset=utf-8,${encodeURIComponent(state.csv)}`} download="sheet.csv" data-testid="xlsx2csv-download"><Download className="h-4 w-4" />{t('xlsx_to_csv.download_cta')}</a></Button>
                </div>
                <div className="flex gap-3 text-xs text-muted-foreground">
                  {state.rowCount !== null ? <span data-testid="xlsx2csv-rows">{t('xlsx_to_csv.rows_chip', { n: state.rowCount })}</span> : null}
                  {state.ms !== null ? <span data-testid="xlsx2csv-duration">{t('shell.duration_ms', { ms: Math.round(state.ms) })}</span> : null}
                </div>
              </div>
            </>
          ) : <p className="text-sm text-muted-foreground" data-testid="xlsx2csv-placeholder">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
