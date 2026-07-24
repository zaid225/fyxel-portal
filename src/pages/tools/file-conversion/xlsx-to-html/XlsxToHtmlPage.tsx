// XLSX → HTML (file_conversion.xlsx_to_html).
import { useRef, useState, useEffect } from 'react';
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

export interface XlsxToHtmlPageProps { category: PublicCategory; tool: PublicTool; }
export default function XlsxToHtmlPage({ category, tool }: XlsxToHtmlPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; html: string; sanitizedHtml: string; ec: string | null; em: string | null; }
const I: S = { status: 'idle', html: '', sanitizedHtml: '', ec: null, em: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const fileRef = useRef<HTMLInputElement>(null);
  const [xlsx, setXlsx] = useState('');
  const [fileName, setFileName] = useState('');
  const [state, setState] = useState<S>(I);
  // Defense-in-depth: sanitize the runner's HTML output via DOMPurify before
  // rendering. The runner's csv→html escapes every cell, but a CI sanitizer
  // pass on the rendered surface eliminates any XSS-vector regression risk
  // if upstream HTML generation logic ever changes.
  useEffect(() => {
    if (!state.html) { setState((s) => ({ ...s, sanitizedHtml: '' })); return; }
    let cancelled = false;
    void import('dompurify').then((mod) => {
      if (cancelled) return;
      const DOMPurify = mod.default;
      const safe = DOMPurify.sanitize(state.html, {
        ALLOWED_TAGS: ['table', 'thead', 'tbody', 'tr', 'th', 'td', 'caption'],
        ALLOWED_ATTR: [],
      });
      setState((s) => ({ ...s, sanitizedHtml: safe }));
    });
    return () => { cancelled = true; };
  }, [state.html]);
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
    const r = await fileConversionRunner.run({ toolId: 'file_conversion.xlsx_to_html', toolSlug: slug, inputs: { xlsx } });
    if (r.ok) setState({ status: 'success', html: String((r.outputs as Record<string, unknown>).html ?? ''), sanitizedHtml: '', ec: null, em: null });
    else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage });
  }
  async function copy() { try { await navigator.clipboard.writeText(state.html); toast.success(t('shell.copied')); } catch { toast.error(t('shell.copy_failed')); } }
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2"><Label htmlFor="xth-file">{t('xlsx_to_html.file_label')}</Label>
            <div className="flex items-center gap-2">
              <input ref={fileRef} id="xth-file" data-testid="xth-file" type="file" accept=".xlsx,.xls" onChange={(e) => { const f = e.target.files?.[0]; if (f) pick(f); }} className="text-sm" />
              {fileName ? (<><span className="flex items-center gap-1 text-sm text-muted-foreground"><FileSpreadsheet className="h-4 w-4" />{fileName}</span><Button variant="ghost" size="icon" onClick={clear} data-testid="xth-clear"><X className="h-4 w-4" /></Button></>) : <span className="text-xs text-muted-foreground"><Upload className="inline h-3.5 w-3.5" /> {t('xlsx_to_html.upload_hint')}</span>}
            </div>
          </div>
          <Button onClick={run} disabled={!xlsx || state.status === 'running'} size="lg" className="gap-2" data-testid="xth-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive"><AlertTitle>{t('shell.error_validation')}</AlertTitle>{state.em ? <AlertDescription>{state.em}</AlertDescription> : null}</Alert> : null}
      {state.status === 'success' && state.html ? (
        <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="rounded-md border bg-white p-3 dark:bg-muted/20 [&_table]:w-full [&_table]:text-xs [&_th]:border [&_th]:p-1 [&_td]:border [&_td]:p-1" data-testid="xth-preview" dangerouslySetInnerHTML={{ __html: state.sanitizedHtml }} />
            <details className="text-xs"><summary className="cursor-pointer text-muted-foreground">{t('xlsx_to_html.show_source')}</summary>
              <pre className="mt-2 max-h-64 overflow-auto rounded-md border bg-muted/20 p-2 font-mono" data-testid="xth-output">{state.html}</pre>
            </details>
            <Button variant="outline" size="sm" onClick={copy} className="gap-2"><Copy className="h-4 w-4" />{t('shell.copy_output')}</Button>
          </CardContent></Card>
      ) : null}
    </div>
  );
}
