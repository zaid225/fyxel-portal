// Image Color Picker (image.image_color_picker).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ImageInput } from '@/components/tools/ImageInput';
import { imageCanvasRunner } from '@/lib/runners/image-canvas-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface ImageColorPickerPageProps { category: PublicCategory; tool: PublicTool; }
export default function ImageColorPickerPage({ category, tool }: ImageColorPickerPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; hex: string | null; rgba: string | null; r: number | null; g: number | null; b: number | null; a: number | null; ec: string | null; em: string | null; ms: number | null; }
const I: S = { status: 'idle', hex: null, rgba: null, r: null, g: null, b: null, a: null, ec: null, em: null, ms: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [image, setImage] = useState('');
  const [x, setX] = useState('0'); const [y, setY] = useState('0');
  const [state, setState] = useState<S>(I);
  async function run(coords?: { x: number; y: number }) {
    if (!image) return;
    if (coords) { setX(String(coords.x)); setY(String(coords.y)); }
    const xv = coords ? coords.x : Number(x);
    const yv = coords ? coords.y : Number(y);
    setState({ ...I, status: 'running' });
    const r = await imageCanvasRunner.run({ toolId: 'image.image_color_picker', toolSlug: slug, inputs: { image, x: xv, y: yv } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setState({ status: 'success',
        hex: typeof o.hex === 'string' ? o.hex : null,
        rgba: typeof o.rgba === 'string' ? o.rgba : null,
        r: typeof o.r === 'number' ? o.r : null, g: typeof o.g === 'number' ? o.g : null,
        b: typeof o.b === 'number' ? o.b : null, a: typeof o.a === 'number' ? o.a : null,
        ec: null, em: null, ms: r.durationMs });
    } else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage, ms: r.durationMs });
  }
  async function copy(s: string) {
    try { await navigator.clipboard.writeText(s); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }
  function onImageClick(e: React.MouseEvent<HTMLImageElement>) {
    const target = e.currentTarget;
    const rect = target.getBoundingClientRect();
    const scaleX = target.naturalWidth / rect.width;
    const scaleY = target.naturalHeight / rect.height;
    const xv = Math.round((e.clientX - rect.left) * scaleX);
    const yv = Math.round((e.clientY - rect.top) * scaleY);
    void run({ x: xv, y: yv });
  }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <ImageInput value={image} onChange={setImage} testidPrefix="icp" label={t('image_color_picker.image_label')} />
          {image ? (
            <div className="rounded-md border bg-muted/20 p-2">
              <p className="text-xs text-muted-foreground mb-2">{t('image_color_picker.click_help')}</p>
              <img src={image} alt="pick" onClick={onImageClick} data-testid="icp-pick-image" className="mx-auto max-h-80 cursor-crosshair rounded-md border" />
            </div>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2"><Label htmlFor="icp-x">{t('image_color_picker.x_label')}</Label><Input id="icp-x" data-testid="icp-x" type="number" min={0} value={x} onChange={(e) => setX(e.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="icp-y">{t('image_color_picker.y_label')}</Label><Input id="icp-y" data-testid="icp-y" type="number" min={0} value={y} onChange={(e) => setY(e.target.value)} /></div>
            <div className="flex items-end"><Button onClick={() => void run()} disabled={!image || state.status === 'running'} size="lg" className="gap-2 w-full" data-testid="icp-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button></div>
          </div>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive" data-testid="icp-error"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent>
          {state.status === 'success' && state.hex ? (
            <div className="flex items-center gap-4">
              <div className="h-24 w-24 rounded-md border shadow-sm" style={{ backgroundColor: state.rgba ?? state.hex }} data-testid="icp-swatch" />
              <div className="space-y-1 flex-1">
                <div className="flex items-center justify-between gap-2"><span className="font-mono text-xl uppercase" data-testid="icp-hex">{state.hex}</span><Button variant="ghost" size="sm" onClick={() => copy(state.hex!)} aria-label="copy hex" className="h-6 w-6 p-0"><Copy className="h-3 w-3" /></Button></div>
                <div className="flex items-center justify-between gap-2"><span className="font-mono text-sm text-muted-foreground" data-testid="icp-rgba">{state.rgba}</span><Button variant="ghost" size="sm" onClick={() => copy(state.rgba!)} aria-label="copy rgba" className="h-6 w-6 p-0"><Copy className="h-3 w-3" /></Button></div>
                <div className="text-xs text-muted-foreground font-mono">R={state.r} G={state.g} B={state.b} A={state.a}</div>
                {state.ms !== null ? <span className="text-xs text-muted-foreground" data-testid="icp-duration">{t('shell.duration_ms', { ms: Math.round(state.ms) })}</span> : null}
              </div>
            </div>
          ) : <p className="text-sm text-muted-foreground" data-testid="icp-placeholder">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
