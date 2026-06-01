// Base64 to Image (image.base64_to_image).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { imageCanvasRunner } from '@/lib/runners/image-canvas-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface Base64ToImagePageProps { category: PublicCategory; tool: PublicTool; }
export default function Base64ToImagePage({ category, tool }: Base64ToImagePageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; dataUrl: string | null; w: number | null; h: number | null; ec: string | null; em: string | null; ms: number | null; }
const I: S = { status: 'idle', dataUrl: null, w: null, h: null, ec: null, em: null, ms: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [b64, setB64] = useState('');
  const [state, setState] = useState<S>(I);
  async function run() {
    setState({ ...I, status: 'running' });
    const r = await imageCanvasRunner.run({ toolId: 'image.base64_to_image', toolSlug: slug, inputs: { base64: b64 } });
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
          <div className="space-y-2">
            <Label htmlFor="b2i-text">{t('base64_to_image.base64_label')}</Label>
            <Textarea id="b2i-text" data-testid="b2i-text" rows={8} value={b64} onChange={(e) => setB64(e.target.value)} className="font-mono text-xs resize-y" placeholder="data:image/png;base64,iVBORw0KGgo..." />
            <p className="text-xs text-muted-foreground">{t('base64_to_image.help')}</p>
          </div>
          <Button onClick={run} disabled={!b64 || state.status === 'running'} size="lg" className="gap-2" data-testid="b2i-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="b2i-error"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}</Alert>
      ) : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.dataUrl ? (
            <>
              <img src={state.dataUrl} alt="decoded" data-testid="b2i-preview" className="mx-auto max-h-96 rounded-md border bg-muted/20" />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button asChild variant="outline" size="sm" className="gap-2">
                  <a href={state.dataUrl} download="image" data-testid="b2i-download"><Download className="h-4 w-4" />{t('base64_to_image.download_cta')}</a>
                </Button>
                <div className="flex gap-3 text-xs text-muted-foreground">
                  {state.w !== null ? <span data-testid="b2i-dims">{state.w}×{state.h}</span> : null}
                  {state.ms !== null ? <span data-testid="b2i-duration">{t('shell.duration_ms', { ms: Math.round(state.ms) })}</span> : null}
                </div>
              </div>
            </>
          ) : <p className="text-sm text-muted-foreground" data-testid="b2i-placeholder">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
