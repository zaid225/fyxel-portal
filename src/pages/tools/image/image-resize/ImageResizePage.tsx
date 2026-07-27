// Image Resize (image.image_resize).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ImageInput } from '@/components/tools/ImageInput';
import { imageCanvasRunner } from '@/lib/runners/image-canvas-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const FORMATS = ['png', 'jpeg', 'webp'] as const;
type Format = (typeof FORMATS)[number];

export interface ImageResizePageProps { category: PublicCategory; tool: PublicTool; }
export default function ImageResizePage({ category, tool }: ImageResizePageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; dataUrl: string | null; w: number | null; h: number | null; ec: string | null; em: string | null; ms: number | null; }
const I: S = { status: 'idle', dataUrl: null, w: null, h: null, ec: null, em: null, ms: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [image, setImage] = useState('');
  const [width, setWidth] = useState('800');
  const [height, setHeight] = useState('0');
  const [format, setFormat] = useState<Format>('png');
  const [state, setState] = useState<S>(I);
  async function run() {
    if (!image) return;
    setState({ ...I, status: 'running' });
    const r = await imageCanvasRunner.run({ toolId: 'image.image_resize', toolSlug: slug, inputs: { image, width: Number(width), height: Number(height), format } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setState({ status: 'success', dataUrl: typeof o.data_url === 'string' ? o.data_url : null, w: typeof o.width === 'number' ? o.width : null, h: typeof o.height === 'number' ? o.height : null, ec: null, em: null, ms: r.durationMs });
    } else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage, ms: r.durationMs });
  }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <ImageInput value={image} onChange={setImage} testidPrefix="ir" label={t('image_resize.image_label')} />
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2"><Label htmlFor="ir-width">{t('image_resize.width_label')}</Label><Input id="ir-width" data-testid="ir-width" type="number" min={0} value={width} onChange={(e) => setWidth(e.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="ir-height">{t('image_resize.height_label')}</Label><Input id="ir-height" data-testid="ir-height" type="number" min={0} value={height} onChange={(e) => setHeight(e.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="ir-format">{t('image_resize.format_label')}</Label>
              <Select value={format} onValueChange={(v) => setFormat(v as Format)}><SelectTrigger id="ir-format" data-testid="ir-format"><SelectValue /></SelectTrigger>
                <SelectContent>{FORMATS.map((f) => <SelectItem key={f} value={f}>{f.toUpperCase()}</SelectItem>)}</SelectContent></Select>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">{t('image_resize.help')}</p>
          <Button onClick={run} disabled={!image || state.status === 'running'} size="lg" className="gap-2" data-testid="ir-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive" data-testid="ir-error"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.dataUrl ? (
            <>
              <img src={state.dataUrl} alt="resized" data-testid="ir-preview" className="mx-auto max-h-96 rounded-md border bg-muted/20" />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button asChild variant="outline" size="sm" className="gap-2"><a href={state.dataUrl} download={`resized.${format}`} data-testid="ir-download"><Download className="h-4 w-4" />{t('shell.download_cta', { defaultValue: 'Download' })}</a></Button>
                <div className="flex gap-3 text-xs text-muted-foreground">
                  {state.w !== null ? <span data-testid="ir-dims">{state.w}×{state.h}</span> : null}
                  {state.ms !== null ? <span data-testid="ir-duration">{t('shell.duration_ms', { ms: Math.round(state.ms) })}</span> : null}
                </div>
              </div>
            </>
          ) : <p className="text-sm text-muted-foreground" data-testid="ir-placeholder">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
