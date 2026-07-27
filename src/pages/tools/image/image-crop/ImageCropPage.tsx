// Image Crop (image.image_crop).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ImageInput } from '@/components/tools/ImageInput';
import { imageCanvasRunner } from '@/lib/runners/image-canvas-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface ImageCropPageProps { category: PublicCategory; tool: PublicTool; }
export default function ImageCropPage({ category, tool }: ImageCropPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; dataUrl: string | null; w: number | null; h: number | null; ec: string | null; em: string | null; ms: number | null; }
const I: S = { status: 'idle', dataUrl: null, w: null, h: null, ec: null, em: null, ms: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [image, setImage] = useState('');
  const [x, setX] = useState('0'); const [y, setY] = useState('0');
  const [width, setWidth] = useState('100'); const [height, setHeight] = useState('100');
  const [state, setState] = useState<S>(I);
  async function run() {
    if (!image) return;
    setState({ ...I, status: 'running' });
    const r = await imageCanvasRunner.run({ toolId: 'image.image_crop', toolSlug: slug, inputs: { image, x: Number(x), y: Number(y), width: Number(width), height: Number(height) } });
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
          <ImageInput value={image} onChange={setImage} testidPrefix="ic" label={t('image_crop.image_label')} />
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="space-y-2"><Label htmlFor="ic-x">{t('image_crop.x_label')}</Label><Input id="ic-x" data-testid="ic-x" type="number" min={0} value={x} onChange={(e) => setX(e.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="ic-y">{t('image_crop.y_label')}</Label><Input id="ic-y" data-testid="ic-y" type="number" min={0} value={y} onChange={(e) => setY(e.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="ic-w">{t('image_crop.width_label')}</Label><Input id="ic-w" data-testid="ic-w" type="number" min={1} value={width} onChange={(e) => setWidth(e.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="ic-h">{t('image_crop.height_label')}</Label><Input id="ic-h" data-testid="ic-h" type="number" min={1} value={height} onChange={(e) => setHeight(e.target.value)} /></div>
          </div>
          <Button onClick={run} disabled={!image || state.status === 'running'} size="lg" className="gap-2" data-testid="ic-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive" data-testid="ic-error"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.dataUrl ? (
            <>
              <img src={state.dataUrl} alt="cropped" data-testid="ic-preview" className="mx-auto max-h-96 rounded-md border bg-muted/20" />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button asChild variant="outline" size="sm" className="gap-2"><a href={state.dataUrl} download="cropped.png" data-testid="ic-download"><Download className="h-4 w-4" />{t('shell.download_cta', { defaultValue: 'Download' })}</a></Button>
                <div className="flex gap-3 text-xs text-muted-foreground">
                  {state.w !== null ? <span data-testid="ic-dims">{state.w}×{state.h}</span> : null}
                  {state.ms !== null ? <span data-testid="ic-duration">{t('shell.duration_ms', { ms: Math.round(state.ms) })}</span> : null}
                </div>
              </div>
            </>
          ) : <p className="text-sm text-muted-foreground" data-testid="ic-placeholder">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
