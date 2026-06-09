// Image Dominant Color (image.image_dominant_color).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ImageInput } from '@/components/tools/ImageInput';
import { imageCanvasRunner } from '@/lib/runners/image-canvas-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface ImageDominantColorPageProps { category: PublicCategory; tool: PublicTool; }
export default function ImageDominantColorPage({ category, tool }: ImageDominantColorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; hex: string | null; rgb: string | null; ec: string | null; em: string | null; ms: number | null; }
const I: S = { status: 'idle', hex: null, rgb: null, ec: null, em: null, ms: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [image, setImage] = useState('');
  const [state, setState] = useState<S>(I);
  async function run() {
    if (!image) return;
    setState({ ...I, status: 'running' });
    const r = await imageCanvasRunner.run({ toolId: 'image.image_dominant_color', toolSlug: slug, inputs: { image } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setState({ status: 'success', hex: typeof o.hex === 'string' ? o.hex : null, rgb: typeof o.rgb === 'string' ? o.rgb : null, ec: null, em: null, ms: r.durationMs });
    } else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage, ms: r.durationMs });
  }
  async function copy(s: string) { try { await navigator.clipboard.writeText(s); toast.success(t('shell.copied')); } catch { toast.error(t('shell.copy_failed')); } }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <ImageInput value={image} onChange={setImage} testidPrefix="idc" label={t('image_dominant_color.image_label')} />
          <Button onClick={run} disabled={!image || state.status === 'running'} size="lg" className="gap-2" data-testid="idc-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive" data-testid="idc-error"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent>
          {state.status === 'success' && state.hex ? (
            <div className="flex items-center gap-4">
              <div className="h-32 w-32 rounded-md border shadow-sm" style={{ backgroundColor: state.hex }} data-testid="idc-swatch" />
              <div className="space-y-2 flex-1">
                <div className="flex items-center justify-between gap-2"><span className="font-mono text-2xl uppercase" data-testid="idc-hex">{state.hex}</span><Button variant="ghost" size="sm" onClick={() => copy(state.hex!)} aria-label="copy hex"><Copy className="h-4 w-4" /></Button></div>
                <div className="flex items-center justify-between gap-2"><span className="font-mono text-sm text-muted-foreground" data-testid="idc-rgb">{state.rgb}</span><Button variant="ghost" size="sm" onClick={() => copy(state.rgb!)} aria-label="copy rgb"><Copy className="h-4 w-4" /></Button></div>
                {state.ms !== null ? <span className="text-xs text-muted-foreground" data-testid="idc-duration">{t('shell.duration_ms', { ms: Math.round(state.ms) })}</span> : null}
              </div>
            </div>
          ) : <p className="text-sm text-muted-foreground" data-testid="idc-placeholder">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
