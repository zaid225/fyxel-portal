// Image Watermark Add (image.image_watermark_add).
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
import { ColorInput } from '@/components/tools/ColorInput';
import { imageCanvasRunner } from '@/lib/runners/image-canvas-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const POSITIONS = ['top-left', 'top-right', 'bottom-left', 'bottom-right', 'center'] as const;
type Pos = (typeof POSITIONS)[number];

export interface ImageWatermarkAddPageProps { category: PublicCategory; tool: PublicTool; }
export default function ImageWatermarkAddPage({ category, tool }: ImageWatermarkAddPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; dataUrl: string | null; ec: string | null; em: string | null; ms: number | null; }
const I: S = { status: 'idle', dataUrl: null, ec: null, em: null, ms: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [image, setImage] = useState('');
  const [text, setText] = useState('© Fyxel');
  const [position, setPosition] = useState<Pos>('bottom-right');
  const [opacity, setOpacity] = useState('0.5');
  const [color, setColor] = useState('#ffffff');
  const [state, setState] = useState<S>(I);
  async function run() {
    if (!image) return;
    setState({ ...I, status: 'running' });
    const r = await imageCanvasRunner.run({ toolId: 'image.image_watermark_add', toolSlug: slug, inputs: { image, text, position, opacity: Number(opacity), color } });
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
          <ImageInput value={image} onChange={setImage} testidPrefix="iwm" label={t('image_watermark_add.image_label')} />
          <div className="space-y-2"><Label htmlFor="iwm-text">{t('image_watermark_add.text_label')}</Label><Input id="iwm-text" data-testid="iwm-text" type="text" value={text} onChange={(e) => setText(e.target.value)} /></div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2"><Label htmlFor="iwm-pos">{t('image_watermark_add.position_label')}</Label>
              <Select value={position} onValueChange={(v) => setPosition(v as Pos)}><SelectTrigger id="iwm-pos" data-testid="iwm-pos"><SelectValue /></SelectTrigger>
                <SelectContent>{POSITIONS.map((p) => <SelectItem key={p} value={p}>{t(`image_watermark_add.position_options.${p}`)}</SelectItem>)}</SelectContent></Select>
            </div>
            <div className="space-y-2"><Label htmlFor="iwm-opacity">{t('image_watermark_add.opacity_label')}</Label><Input id="iwm-opacity" data-testid="iwm-opacity" type="number" min={0} max={1} step={0.05} value={opacity} onChange={(e) => setOpacity(e.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="iwm-color">{t('image_watermark_add.color_label')}</Label><ColorInput id="iwm-color" data-testid="iwm-color" value={color} onChange={setColor} /></div>
          </div>
          <Button onClick={run} disabled={!image || state.status === 'running'} size="lg" className="gap-2" data-testid="iwm-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive" data-testid="iwm-error"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.dataUrl ? (
            <>
              <img src={state.dataUrl} alt="watermarked" data-testid="iwm-preview" className="mx-auto max-h-96 rounded-md border bg-muted/20" />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button asChild variant="outline" size="sm" className="gap-2"><a href={state.dataUrl} download="watermarked.png" data-testid="iwm-download"><Download className="h-4 w-4" />{t('shell.download_cta', { defaultValue: 'Download' })}</a></Button>
                {state.ms !== null ? <span className="text-xs text-muted-foreground" data-testid="iwm-duration">{t('shell.duration_ms', { ms: Math.round(state.ms) })}</span> : null}
              </div>
            </>
          ) : <p className="text-sm text-muted-foreground" data-testid="iwm-placeholder">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
