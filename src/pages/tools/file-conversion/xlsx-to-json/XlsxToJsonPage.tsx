// XLSX → JSON (file_conversion.xlsx_to_json).
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, FileSpreadsheet, Play, Upload, X } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { fileConversionRunner } from '@/lib/runners/file-conversion-runner';
import { readFileAsDataUrl, FileTooLargeError, formatBytes, DEFAULT_UPLOAD_MAX_BYTES } from '@/lib/file-read';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface XlsxToJsonPageProps { category: PublicCategory; tool: PublicTool; }
export default function XlsxToJsonPage({ category, tool }: XlsxToJsonPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; json: string; rowCount: number | null; ec: string | null; em: string | null; }
const I: S = { status: 'idle', json: '', rowCount: null, ec: null, em: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const fileRef = useRef<HTMLInputElement>(null);
  const [xlsx, setXlsx] = useState('');
  const [fileName, setFileName] = useState('');
  const [state, setState] = useState<S>(I);
  async function pick(f: File) {
    try {
      const dataUrl = await readFileAsDataUrl(f);
      setXlsx(dataUrl); setFileName(f.name); setState(I);
    } catch (err) {
      const em = err instanceof FileTooLargeError
        ? t('shell.error_file_too_large', { defaultValue: `File is too large. Maximum size is ${formatBytes(DEFAULT_UPLOAD_MAX_BYTES)}.`, size: formatBytes(DEFAULT_UPLOAD_MAX_BYTES) })
        : t('shell.error_file_read', { defaultValue: 'Could not read the file — it may be corrupt.' });
      setState({ ...I, status: 'error', ec: 'VALIDATION_FAILED', em });
    }
  }
  function clear() { setXlsx(''); setFileName(''); setState(I); if (fileRef.current) fileRef.current.value = ''; }
  async function run() {
    if (!xlsx) return;
    setState({ ...I, status: 'running' });
    const r = await fileConversionRunner.run({ toolId: 'file_conversion.xlsx_to_json', toolSlug: slug, inputs: { xlsx } });
    if (r.ok) { const o = r.outputs as Record<string, unknown>; setState({ status: 'success', json: String(o.json ?? ''), rowCount: typeof o.row_count === 'number' ? o.row_count : null, ec: null, em: null }); }
    else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage });
  }
  async function copy() { try { await navigator.clipboard.writeText(state.json); toast.success(t('shell.copied')); } catch { toast.error(t('shell.copy_failed')); } }
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2"><Label htmlFor="xtj-file">{t('xlsx_to_json.file_label')}</Label>
            <div className="flex items-center gap-2">
              <input ref={fileRef} id="xtj-file" data-testid="xtj-file" type="file" accept=".xlsx,.xls" onChange={(e) => { const f = e.target.files?.[0]; if (f) pick(f); }} className="text-sm" />
              {fileName ? (<><span className="flex items-center gap-1 text-sm text-muted-foreground"><FileSpreadsheet className="h-4 w-4" />{fileName}</span><Button variant="ghost" size="icon" onClick={clear} data-testid="xtj-clear"><X className="h-4 w-4" /></Button></>) : <span className="text-xs text-muted-foreground"><Upload className="inline h-3.5 w-3.5" /> {t('xlsx_to_json.upload_hint')}</span>}
            </div>
          </div>
          <Button onClick={run} disabled={!xlsx || state.status === 'running'} size="lg" className="gap-2" data-testid="xtj-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive"><AlertTitle>{t('shell.error_validation')}</AlertTitle>{state.em ? <AlertDescription>{state.em}</AlertDescription> : null}</Alert> : null}
      {state.status === 'success' && state.json ? (
        <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <pre className="max-h-96 overflow-auto rounded-md border bg-muted/20 p-3 font-mono text-xs" data-testid="xtj-output">{state.json}</pre>
            <div className="flex items-center justify-between gap-3">
              <Button variant="outline" size="sm" onClick={copy} className="gap-2"><Copy className="h-4 w-4" />{t('shell.copy_output')}</Button>
              {state.rowCount !== null ? <span className="text-xs text-muted-foreground">{t('xlsx_to_json.row_count', { n: state.rowCount })}</span> : null}
            </div>
          </CardContent></Card>
      ) : null}
    </div>
  );
}
