// Image to PDF (image.image_to_pdf).
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Image as ImageIcon, Play, Plus, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { pdfRunner } from '@/lib/runners/pdf-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface Item { name: string; dataUrl: string; }
const PAGE_SIZES = ['auto', 'a4', 'letter'] as const;
type PageSize = (typeof PAGE_SIZES)[number];

export interface ImageToPdfPageProps { category: PublicCategory; tool: PublicTool; }
export default function ImageToPdfPage({ category, tool }: ImageToPdfPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; dataUrl: string | null; pageCount: number | null; ec: string | null; em: string | null; ms: number | null; }
const I: S = { status: 'idle', dataUrl: null, pageCount: null, ec: null, em: null, ms: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const fileRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [pageSize, setPageSize] = useState<PageSize>('auto');
  const [state, setState] = useState<S>(I);
  function addFile(f: File) {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setItems((prev) => [...prev, { name: f.name, dataUrl: reader.result as string }]);
    };
    reader.readAsDataURL(f);
  }
  function remove(i: number) { setItems(items.filter((_, idx) => idx !== i)); }
  async function run() {
    if (items.length === 0) return;
    setState({ ...I, status: 'running' });
    const r = await pdfRunner.run({ toolId: 'image.image_to_pdf', toolSlug: slug, inputs: { images: items.map((it) => it.dataUrl), page_size: pageSize } });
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
            <div key={i} className="flex items-center justify-between gap-2 rounded-md border bg-muted/20 px-3 py-2" data-testid={`i2pdf-item-${i}`}>
              <div className="flex items-center gap-2 min-w-0">
                <ImageIcon className="h-4 w-4 shrink-0" /><span className="text-sm font-mono truncate">{it.name}</span>
              </div>
              <Button variant="ghost" size="sm" onClick={() => remove(i)} aria-label="remove" className="h-7 w-7 p-0"><X className="h-3 w-3" /></Button>
            </div>
          ))}
          <Button variant="outline" onClick={() => fileRef.current?.click()} className="gap-2" data-testid="i2pdf-add"><Plus className="h-4 w-4" />{t('image_to_pdf.add_cta')}</Button>
          <input ref={fileRef} type="file" accept="image/png,image/jpeg" multiple className="hidden"
            onChange={(e) => { const files = Array.from(e.target.files ?? []); files.forEach(addFile); if (fileRef.current) fileRef.current.value = ''; }} />
          <p className="text-xs text-muted-foreground">{t('image_to_pdf.help')}</p>
          <div className="space-y-2 sm:w-1/3"><Label htmlFor="i2pdf-size">{t('image_to_pdf.page_size_label')}</Label>
            <Select value={pageSize} onValueChange={(v) => setPageSize(v as PageSize)}>
              <SelectTrigger id="i2pdf-size" data-testid="i2pdf-size"><SelectValue /></SelectTrigger>
              <SelectContent>{PAGE_SIZES.map((s) => <SelectItem key={s} value={s}>{t(`image_to_pdf.page_size_options.${s}`)}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <Button onClick={run} disabled={items.length === 0 || state.status === 'running'} size="lg" className="gap-2" data-testid="i2pdf-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive" data-testid="i2pdf-error"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.dataUrl ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button asChild variant="outline" size="sm" className="gap-2"><a href={state.dataUrl} download="images.pdf" data-testid="i2pdf-download"><Download className="h-4 w-4" />{t('image_to_pdf.download_cta')}</a></Button>
              {state.pageCount !== null ? <span className="text-xs text-muted-foreground" data-testid="i2pdf-pages">{t('image_to_pdf.pages_chip', { n: state.pageCount })}</span> : null}
            </div>
          ) : <p className="text-sm text-muted-foreground" data-testid="i2pdf-placeholder">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
