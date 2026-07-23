// PDF Merger (pdf.merger).
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, FileText, Play, Plus, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { pdfRunner } from '@/lib/runners/pdf-runner';
import { readFileAsDataUrl, FileTooLargeError, formatBytes, DEFAULT_UPLOAD_MAX_BYTES } from '@/lib/file-read';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface Item { name: string; dataUrl: string; }

export interface PdfMergerPageProps { category: PublicCategory; tool: PublicTool; }
export default function PdfMergerPage({ category, tool }: PdfMergerPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; dataUrl: string | null; pageCount: number | null; ec: string | null; em: string | null; ms: number | null; }
const I: S = { status: 'idle', dataUrl: null, pageCount: null, ec: null, em: null, ms: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const fileRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [state, setState] = useState<S>(I);
  async function addFile(f: File) {
    try {
      const dataUrl = await readFileAsDataUrl(f);
      setItems((prev) => [...prev, { name: f.name, dataUrl }]);
    } catch (err) {
      const em = err instanceof FileTooLargeError
        ? t('shell.error_file_too_large', { defaultValue: `"${f.name}" is too large (max ${formatBytes(DEFAULT_UPLOAD_MAX_BYTES)}).`, name: f.name, size: formatBytes(DEFAULT_UPLOAD_MAX_BYTES) })
        : t('shell.error_file_read', { defaultValue: `Could not read "${f.name}".`, name: f.name });
      setState({ ...I, status: 'error', ec: 'VALIDATION_FAILED', em });
    }
  }
  function remove(i: number) { setItems(items.filter((_, idx) => idx !== i)); }
  function move(i: number, dir: -1 | 1) {
    const j = i + dir;
    if (j < 0 || j >= items.length) return;
    const next = items.slice();
    [next[i], next[j]] = [next[j]!, next[i]!];
    setItems(next);
  }
  async function run() {
    if (items.length < 2) return;
    setState({ ...I, status: 'running' });
    const r = await pdfRunner.run({ toolId: 'pdf.merger', toolSlug: slug, inputs: { pdfs: items.map((it) => it.dataUrl) } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setState({ status: 'success', dataUrl: typeof o.data_url === 'string' ? o.data_url : null, pageCount: typeof o.page_count === 'number' ? o.page_count : null, ec: null, em: null, ms: r.durationMs });
    } else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage, ms: r.durationMs });
  }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {items.map((it, i) => (
            <div key={i} className="flex items-center justify-between gap-2 rounded-md border bg-muted/20 px-3 py-2" data-testid={`pmrg-item-${i}`}>
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="h-4 w-4 shrink-0" /><span className="text-sm font-mono truncate">{it.name}</span>
              </div>
              <div className="flex gap-1">
                <Button variant="ghost" size="sm" onClick={() => move(i, -1)} disabled={i === 0} aria-label="move up">↑</Button>
                <Button variant="ghost" size="sm" onClick={() => move(i, 1)} disabled={i === items.length - 1} aria-label="move down">↓</Button>
                <Button variant="ghost" size="sm" onClick={() => remove(i)} aria-label="remove" className="h-7 w-7 p-0"><X className="h-3 w-3" /></Button>
              </div>
            </div>
          ))}
          <Button variant="outline" onClick={() => fileRef.current?.click()} className="gap-2" data-testid="pmrg-add"><Plus className="h-4 w-4" />{t('pdf_merger.add_cta')}</Button>
          <input ref={fileRef} type="file" accept="application/pdf,.pdf" multiple className="hidden"
            onChange={(e) => { const files = Array.from(e.target.files ?? []); files.forEach(addFile); if (fileRef.current) fileRef.current.value = ''; }} />
          <p className="text-xs text-muted-foreground">{t('pdf_merger.help')}</p>
          <Button onClick={run} disabled={items.length < 2 || state.status === 'running'} size="lg" className="gap-2" data-testid="pmrg-run">
            <Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}
          </Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive" data-testid="pmrg-error"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.dataUrl ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button asChild variant="outline" size="sm" className="gap-2"><a href={state.dataUrl} download="merged.pdf" data-testid="pmrg-download"><Download className="h-4 w-4" />{t('pdf_merger.download_cta')}</a></Button>
              <div className="flex gap-3 text-xs text-muted-foreground">
                {state.pageCount !== null ? <span data-testid="pmrg-pages">{t('pdf_merger.pages_chip', { n: state.pageCount })}</span> : null}
                {state.ms !== null ? <span data-testid="pmrg-duration">{t('shell.duration_ms', { ms: Math.round(state.ms) })}</span> : null}
              </div>
            </div>
          ) : <p className="text-sm text-muted-foreground" data-testid="pmrg-placeholder">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
