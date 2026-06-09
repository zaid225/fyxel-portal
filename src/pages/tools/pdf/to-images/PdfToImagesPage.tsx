// PDF to Images (pdf.to_images).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { PdfInput } from '@/components/tools/PdfInput';
import { pdfRunner } from '@/lib/runners/pdf-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface Page { page: number; data_url: string; width: number; height: number; }

export interface PdfToImagesPageProps { category: PublicCategory; tool: PublicTool; }
export default function PdfToImagesPage({ category, tool }: PdfToImagesPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; images: readonly Page[] | null; ec: string | null; em: string | null; ms: number | null; }
const I: S = { status: 'idle', images: null, ec: null, em: null, ms: null };

function isPage(v: unknown): v is Page {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return typeof o.page === 'number' && typeof o.data_url === 'string';
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [pdf, setPdf] = useState('');
  const [scale, setScale] = useState('2');
  const [state, setState] = useState<S>(I);
  async function run() {
    if (!pdf) return;
    setState({ ...I, status: 'running' });
    const r = await pdfRunner.run({ toolId: 'pdf.to_images', toolSlug: slug, inputs: { pdf, scale: Number(scale) } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      const images = Array.isArray(o.images) ? o.images.filter(isPage) : null;
      setState({ status: 'success', images, ec: null, em: null, ms: r.durationMs });
    } else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage, ms: r.durationMs });
  }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <PdfInput value={pdf} onChange={setPdf} testidPrefix="pdf2img-pdf" label={t('pdf_to_images.pdf_label')} />
          <div className="space-y-2 sm:w-1/3"><Label htmlFor="pdf2img-scale">{t('pdf_to_images.scale_label')}</Label>
            <Input id="pdf2img-scale" data-testid="pdf2img-scale" type="number" min={0.5} max={4} step={0.5} value={scale} onChange={(e) => setScale(e.target.value)} />
            <p className="text-xs text-muted-foreground">{t('pdf_to_images.scale_help')}</p>
          </div>
          <Button onClick={run} disabled={!pdf || state.status === 'running'} size="lg" className="gap-2" data-testid="pdf2img-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive" data-testid="pdf2img-error"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent>
          {state.status === 'success' && state.images ? (
            <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3" data-testid="pdf2img-pages">
              {state.images.map((p) => (
                <div key={p.page} className="rounded-md border bg-muted/20 p-2 space-y-2" data-testid={`pdf2img-page-${p.page}`}>
                  <img src={p.data_url} alt={`page ${p.page}`} className="w-full rounded border bg-white" />
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono">Page {p.page}</span>
                    <Button asChild variant="ghost" size="sm" className="h-6 px-2 text-xs gap-1">
                      <a href={p.data_url} download={`page-${p.page}.png`}><Download className="h-3 w-3" />PNG</a>
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          ) : <p className="text-sm text-muted-foreground" data-testid="pdf2img-placeholder">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
