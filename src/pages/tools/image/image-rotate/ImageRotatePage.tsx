// Image Rotate (image.image_rotate).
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

export interface ImageRotatePageProps { category: PublicCategory; tool: PublicTool; }
export default function ImageRotatePage({ category, tool }: ImageRotatePageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; dataUrl: string | null; w: number | null; h: number | null; ec: string | null; em: string | null; ms: number | null; }
const I: S = { status: 'idle', dataUrl: null, w: null, h: null, ec: null, em: null, ms: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [image, setImage] = useState('');
  const [degrees, setDegrees] = useState('90');
  const [state, setState] = useState<S>(I);
  async function run(deg?: string) {
    if (!image) return;
    const d = deg ?? degrees;
    if (deg !== undefined) setDegrees(d);
    setState({ ...I, status: 'running' });
    const r = await imageCanvasRunner.run({ toolId: 'image.image_rotate', toolSlug: slug, inputs: { image, degrees: Number(d) } });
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
          <ImageInput value={image} onChange={setImage} testidPrefix="irot" label={t('image_rotate.image_label')} />
          <div className="space-y-2 sm:w-1/3"><Label htmlFor="irot-deg">{t('image_rotate.degrees_label')}</Label>
            <Input id="irot-deg" data-testid="irot-deg" type="number" value={degrees} onChange={(e) => setDegrees(e.target.value)} />
          </div>
          <div className="flex flex-wrap gap-2">
            {[90, 180, 270].map((d) => (
              <Button key={d} variant="outline" size="sm" onClick={() => void run(String(d))} disabled={!image} data-testid={`irot-quick-${d}`}>{d}°</Button>
            ))}
            <Button onClick={() => void run()} disabled={!image || state.status === 'running'} size="lg" className="gap-2" data-testid="irot-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
          </div>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive" data-testid="irot-error"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.dataUrl ? (
            <>
              <img src={state.dataUrl} alt="rotated" data-testid="irot-preview" className="mx-auto max-h-96 rounded-md border bg-muted/20" />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button asChild variant="outline" size="sm" className="gap-2"><a href={state.dataUrl} download="rotated.png" data-testid="irot-download"><Download className="h-4 w-4" />{t('shell.download_cta', { defaultValue: 'Download' })}</a></Button>
                <div className="flex gap-3 text-xs text-muted-foreground">
                  {state.w !== null ? <span data-testid="irot-dims">{state.w}×{state.h}</span> : null}
                  {state.ms !== null ? <span data-testid="irot-duration">{t('shell.duration_ms', { ms: Math.round(state.ms) })}</span> : null}
                </div>
              </div>
            </>
          ) : <p className="text-sm text-muted-foreground" data-testid="irot-placeholder">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
