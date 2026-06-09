// Favicon Generator (image.favicon_generator).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ImageInput } from '@/components/tools/ImageInput';
import { imageCanvasRunner } from '@/lib/runners/image-canvas-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface FaviconGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function FaviconGeneratorPage({ category, tool }: FaviconGeneratorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; sizes: Record<string, string> | null; ec: string | null; em: string | null; ms: number | null; }
const I: S = { status: 'idle', sizes: null, ec: null, em: null, ms: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [image, setImage] = useState('');
  const [state, setState] = useState<S>(I);
  async function run() {
    if (!image) return;
    setState({ ...I, status: 'running' });
    const r = await imageCanvasRunner.run({ toolId: 'image.favicon_generator', toolSlug: slug, inputs: { image } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setState({ status: 'success', sizes: o.sizes && typeof o.sizes === 'object' ? o.sizes as Record<string, string> : null, ec: null, em: null, ms: r.durationMs });
    } else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage, ms: r.durationMs });
  }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <ImageInput value={image} onChange={setImage} testidPrefix="fav" label={t('favicon_generator.image_label')} />
          <p className="text-xs text-muted-foreground">{t('favicon_generator.help')}</p>
          <Button onClick={run} disabled={!image || state.status === 'running'} size="lg" className="gap-2" data-testid="fav-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive" data-testid="fav-error"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent>
          {state.status === 'success' && state.sizes ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3" data-testid="fav-sizes">
              {Object.entries(state.sizes).map(([size, url]) => (
                <div key={size} className="rounded-md border bg-muted/20 p-3 text-center space-y-2" data-testid={`fav-size-${size}`}>
                  <img src={url} alt={`${size}x${size}`} className="mx-auto bg-white p-1 rounded" style={{ width: 64, height: 64 }} />
                  <div className="font-mono text-xs">{size}×{size}</div>
                  <Button asChild variant="outline" size="sm" className="gap-1 w-full">
                    <a href={url} download={`favicon-${size}.png`}><Download className="h-3 w-3" />PNG</a>
                  </Button>
                </div>
              ))}
            </div>
          ) : <p className="text-sm text-muted-foreground" data-testid="fav-placeholder">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
