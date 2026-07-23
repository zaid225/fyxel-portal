// DOCX to HTML (file_conversion.docx_to_html) — mammoth.js.
import { useRef, useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, FileText, Play, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { fileConversionRunner } from '@/lib/runners/file-conversion-runner';
import { readFileAsDataUrl, FileTooLargeError, formatBytes, DEFAULT_UPLOAD_MAX_BYTES } from '@/lib/file-read';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface DocxToHtmlPageProps { category: PublicCategory; tool: PublicTool; }
export default function DocxToHtmlPage({ category, tool }: DocxToHtmlPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const fileRef = useRef<HTMLInputElement>(null);
  const [docx, setDocx] = useState('');
  const [fileName, setFileName] = useState('');
  const [html, setHtml] = useState('');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [safeHtml, setSafeHtml] = useState('');
  // Sanitize mammoth output before rendering — mammoth strips scripts by
  // design but DOMPurify defense-in-depth catches any future regression.
  useEffect(() => {
    if (!html) { setSafeHtml(''); return; }
    let cancelled = false;
    void import('dompurify').then((mod) => {
      if (cancelled) return;
      setSafeHtml(mod.default.sanitize(html, { USE_PROFILES: { html: true } }));
    });
    return () => { cancelled = true; };
  }, [html]);
  async function pick(f: File) {
    try {
      const dataUrl = await readFileAsDataUrl(f);
      setDocx(dataUrl); setFileName(f.name); setHtml(''); setWarnings([]); setErr(null);
    } catch (e) {
      setErr(e instanceof FileTooLargeError
        ? t('shell.error_file_too_large', { defaultValue: `"${f.name}" is too large (max ${formatBytes(DEFAULT_UPLOAD_MAX_BYTES)}).`, name: f.name, size: formatBytes(DEFAULT_UPLOAD_MAX_BYTES) })
        : t('shell.error_file_read', { defaultValue: `Could not read "${f.name}".`, name: f.name }));
    }
  }
  function clear() { setDocx(''); setFileName(''); setHtml(''); setWarnings([]); setErr(null); if (fileRef.current) fileRef.current.value = ''; }
  async function run() {
    if (!docx) return;
    setErr(null);
    const r = await fileConversionRunner.run({ toolId: 'file_conversion.docx_to_html', toolSlug: slug, inputs: { docx } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setHtml(String(o.html ?? ''));
      setWarnings(Array.isArray(o.mammoth_warnings) ? o.mammoth_warnings as string[] : []);
    } else setErr(r.errorMessage);
  }
  async function copy() { try { await navigator.clipboard.writeText(html); toast.success(t('shell.copied')); } catch { toast.error(t('shell.copy_failed')); } }
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <Label htmlFor="dth-file">{t('docx_to_html.file_label')}</Label>
          <div className="flex items-center gap-2">
            <input ref={fileRef} id="dth-file" data-testid="dth-file" type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(e) => { const f = e.target.files?.[0]; if (f) pick(f); }} className="text-sm" />
            {fileName ? (<><span className="flex items-center gap-1 text-sm text-muted-foreground"><FileText className="h-4 w-4" />{fileName}</span><Button variant="ghost" size="icon" onClick={clear} data-testid="dth-clear"><X className="h-4 w-4" /></Button></>)
              : <span className="text-xs text-muted-foreground"><Upload className="inline h-3.5 w-3.5" /> {t('docx_to_html.upload_hint')}</span>}
          </div>
          <Button onClick={run} disabled={!docx} size="lg" className="gap-2" data-testid="dth-run"><Play className="h-4 w-4" />{t('shell.run_cta')}</Button>
        </CardContent></Card>
      {err ? <Alert variant="destructive"><AlertTitle>{t('shell.error_validation')}</AlertTitle><AlertDescription>{err}</AlertDescription></Alert> : null}
      {warnings.length > 0 ? (
        <Alert><AlertTitle>{t('docx_to_html.warnings_title', { count: warnings.length })}</AlertTitle>
          <AlertDescription><ul className="ml-4 list-disc space-y-1 text-xs">{warnings.slice(0, 10).map((w, i) => <li key={i}>{w}</li>)}</ul></AlertDescription>
        </Alert>
      ) : null}
      {html ? (
        <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="prose prose-sm max-w-none rounded-md border bg-white p-4 dark:bg-muted/20" dangerouslySetInnerHTML={{ __html: safeHtml }} data-testid="dth-preview" />
            <details className="text-xs"><summary className="cursor-pointer text-muted-foreground">{t('docx_to_html.show_source')}</summary>
              <pre className="mt-2 max-h-64 overflow-auto rounded-md border bg-muted/20 p-2 font-mono" data-testid="dth-output">{html}</pre>
            </details>
            <Button variant="outline" size="sm" onClick={copy} className="gap-2"><Copy className="h-4 w-4" />{t('shell.copy_output')}</Button>
          </CardContent></Card>
      ) : null}
    </div>
  );
}
