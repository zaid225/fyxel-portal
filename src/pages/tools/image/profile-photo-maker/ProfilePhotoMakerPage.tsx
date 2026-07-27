// Profile Photo Maker (image.profile_photo_maker).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ImageInput } from '@/components/tools/ImageInput';
import { imageCanvasRunner } from '@/lib/runners/image-canvas-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const SHAPES = ['circle', 'square'] as const;
type Shape = (typeof SHAPES)[number];
const SIZES = [128, 256, 400, 512, 1024] as const;

export interface ProfilePhotoMakerPageProps { category: PublicCategory; tool: PublicTool; }
export default function ProfilePhotoMakerPage({ category, tool }: ProfilePhotoMakerPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; dataUrl: string | null; ec: string | null; em: string | null; ms: number | null; }
const I: S = { status: 'idle', dataUrl: null, ec: null, em: null, ms: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [image, setImage] = useState('');
  const [shape, setShape] = useState<Shape>('circle');
  const [size, setSize] = useState<number>(400);
  const [state, setState] = useState<S>(I);

  async function run() {
    if (!image) return;
    setState({ ...I, status: 'running' });
    const r = await imageCanvasRunner.run({ toolId: 'image.profile_photo_maker', toolSlug: slug, inputs: { image, shape, size } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setState({ status: 'success', dataUrl: typeof o.data_url === 'string' ? o.data_url : null, ec: null, em: null, ms: r.durationMs });
    } else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage, ms: r.durationMs });
  }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <ImageInput value={image} onChange={setImage} testidPrefix="ppm" label={t('profile_photo_maker.image_label')} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="ppm-shape">{t('profile_photo_maker.shape_label')}</Label>
              <Select value={shape} onValueChange={(v) => setShape(v as Shape)}>
                <SelectTrigger id="ppm-shape" data-testid="ppm-shape"><SelectValue /></SelectTrigger>
                <SelectContent>{SHAPES.map((s) => <SelectItem key={s} value={s}>{t(`profile_photo_maker.shape_options.${s}`)}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="ppm-size">{t('profile_photo_maker.size_label')}</Label>
              <Select value={String(size)} onValueChange={(v) => setSize(Number(v))}>
                <SelectTrigger id="ppm-size" data-testid="ppm-size"><SelectValue /></SelectTrigger>
                <SelectContent>{SIZES.map((s) => <SelectItem key={s} value={String(s)}>{s}×{s}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <Button onClick={run} disabled={!image || state.status === 'running'} size="lg" className="gap-2" data-testid="ppm-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive" data-testid="ppm-error"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.dataUrl ? (
            <>
              <img src={state.dataUrl} alt={t('profile_photo_maker.output_alt')} data-testid="ppm-preview" className="mx-auto max-h-96 rounded-md border bg-muted/20" />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button asChild variant="outline" size="sm" className="gap-2"><a href={state.dataUrl} download="profile-photo.png" data-testid="ppm-download"><Download className="h-4 w-4" />{t('shell.download_cta', { defaultValue: 'Download' })}</a></Button>
                {state.ms !== null ? <span className="text-xs text-muted-foreground" data-testid="ppm-duration">{t('shell.duration_ms', { ms: Math.round(state.ms) })}</span> : null}
              </div>
            </>
          ) : <p className="text-sm text-muted-foreground" data-testid="ppm-placeholder">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
