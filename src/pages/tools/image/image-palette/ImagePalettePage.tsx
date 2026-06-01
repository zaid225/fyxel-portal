// Image Palette (image.image_palette).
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

interface Color { hex: string; r: number; g: number; b: number; count: number; }

export interface ImagePalettePageProps { category: PublicCategory; tool: PublicTool; }
export default function ImagePalettePage({ category, tool }: ImagePalettePageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; palette: readonly Color[] | null; ec: string | null; em: string | null; ms: number | null; }
const I: S = { status: 'idle', palette: null, ec: null, em: null, ms: null };

function isColor(v: unknown): v is Color {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return typeof o.hex === 'string' && typeof o.r === 'number';
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [image, setImage] = useState('');
  const [count, setCount] = useState('6');
  const [state, setState] = useState<S>(I);
  async function run() {
    if (!image) return;
    setState({ ...I, status: 'running' });
    const r = await imageCanvasRunner.run({ toolId: 'image.image_palette', toolSlug: slug, inputs: { image, count: Number(count) } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      const p = Array.isArray(o.palette) ? o.palette.filter(isColor) : null;
      setState({ status: 'success', palette: p, ec: null, em: null, ms: r.durationMs });
    } else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage, ms: r.durationMs });
  }
  async function copy(s: string) { try { await navigator.clipboard.writeText(s); toast.success(t('shell.copied')); } catch { toast.error(t('shell.copy_failed')); } }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <ImageInput value={image} onChange={setImage} testidPrefix="ipal" label={t('image_palette.image_label')} />
          <div className="space-y-2 sm:w-1/3"><Label htmlFor="ipal-count">{t('image_palette.count_label')}</Label><Input id="ipal-count" data-testid="ipal-count" type="number" min={2} max={16} value={count} onChange={(e) => setCount(e.target.value)} /></div>
          <Button onClick={run} disabled={!image || state.status === 'running'} size="lg" className="gap-2" data-testid="ipal-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive" data-testid="ipal-error"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent>
          {state.status === 'success' && state.palette ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-6" data-testid="ipal-swatches">
              {state.palette.map((c, i) => (
                <div key={i} className="overflow-hidden rounded-md border" data-testid={`ipal-swatch-${i}`}>
                  <div className="h-24 w-full" style={{ backgroundColor: c.hex }} />
                  <div className="bg-muted/30 px-2 py-1 flex items-center justify-between">
                    <span className="font-mono text-xs uppercase">{c.hex}</span>
                    <Button variant="ghost" size="sm" onClick={() => copy(c.hex)} aria-label={`copy ${c.hex}`} className="h-6 w-6 p-0"><Copy className="h-3 w-3" /></Button>
                  </div>
                </div>
              ))}
            </div>
          ) : <p className="text-sm text-muted-foreground" data-testid="ipal-placeholder">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
