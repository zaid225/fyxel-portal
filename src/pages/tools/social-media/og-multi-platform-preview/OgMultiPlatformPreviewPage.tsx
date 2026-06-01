// OG Multi-Platform Preview (social_media.og_multi_platform_preview).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { socialMediaRunner } from '@/lib/runners/social-media-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface OgMultiPlatformPreviewPageProps { category: PublicCategory; tool: PublicTool; }
export default function OgMultiPlatformPreviewPage({ category, tool }: OgMultiPlatformPreviewPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; title: string | null; description: string | null; url: string | null; image: string | null; ec: string | null; em: string | null; ms: number | null; }
const I: S = { status: 'idle', title: null, description: null, url: null, image: null, ec: null, em: null, ms: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [title, setTitle] = useState('Nexvert — Convert anything');
  const [description, setDescription] = useState('Free converter tools for files, text, code, and color.');
  const [url, setUrl] = useState('https://nexvert.dev');
  const [image, setImage] = useState('https://nexvert.dev/og.png');
  const [state, setState] = useState<S>(I);
  async function run() {
    setState({ ...I, status: 'running' });
    const r = await socialMediaRunner.run({ toolId: 'social_media.og_multi_platform_preview', toolSlug: slug, inputs: { title, description, url, image } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setState({
        status: 'success',
        title: typeof o.title === 'string' ? o.title : null,
        description: typeof o.description === 'string' ? o.description : null,
        url: typeof o.url === 'string' ? o.url : null,
        image: typeof o.image === 'string' ? o.image : null,
        ec: null, em: null, ms: r.durationMs,
      });
    } else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage, ms: r.durationMs });
  }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  let host = '';
  try { if (state.url) host = new URL(state.url).hostname; } catch { /* noop */ }
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2"><Label htmlFor="omp-title">{t('og_multi_platform_preview.title_label')}</Label><Input id="omp-title" data-testid="omp-title" type="text" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
          <div className="space-y-2"><Label htmlFor="omp-desc">{t('og_multi_platform_preview.description_label')}</Label><Textarea id="omp-desc" data-testid="omp-desc" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} /></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="omp-url">{t('og_multi_platform_preview.url_label')}</Label><Input id="omp-url" data-testid="omp-url" type="url" value={url} onChange={(e) => setUrl(e.target.value)} className="font-mono" /></div>
            <div className="space-y-2"><Label htmlFor="omp-image">{t('og_multi_platform_preview.image_label')}</Label><Input id="omp-image" data-testid="omp-image" type="url" value={image} onChange={(e) => setImage(e.target.value)} className="font-mono" /></div>
          </div>
          <Button onClick={run} disabled={state.status === 'running'} size="lg" className="gap-2" data-testid="omp-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive" data-testid="omp-error"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}</Alert> : null}
      {state.status === 'success' && state.title ? (
        <div className="grid gap-4 md:grid-cols-2" data-testid="omp-previews">
          {/* Facebook / Twitter / LinkedIn — all use 1.91:1 image cards */}
          {[
            { name: 'Facebook', bg: 'bg-blue-600' },
            { name: 'Twitter / X', bg: 'bg-sky-500' },
            { name: 'LinkedIn', bg: 'bg-blue-700' },
            { name: 'Slack', bg: 'bg-purple-600' },
          ].map(({ name, bg }) => (
            <Card key={name} data-testid={`omp-preview-${name.toLowerCase().replace(/\s+/g, '-')}`}>
              <CardHeader className="flex flex-row items-center gap-2 space-y-0 py-3">
                <span className={`inline-block w-2 h-2 rounded-full ${bg}`} aria-hidden="true" />
                <CardTitle className="text-sm">{name}</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="overflow-hidden rounded-md border bg-card max-w-md">
                  {state.image ? <img src={state.image} alt="og" className="aspect-[1.91/1] w-full object-cover bg-muted" /> : null}
                  <div className="p-3 space-y-1">
                    {host ? <div className="text-xs text-muted-foreground truncate uppercase">{host}</div> : null}
                    {state.title ? <div className="font-medium text-base line-clamp-2">{state.title}</div> : null}
                    {state.description ? <div className="text-sm text-muted-foreground line-clamp-2">{state.description}</div> : null}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent><p className="text-sm text-muted-foreground" data-testid="omp-placeholder">{t('shell.output_placeholder')}</p></CardContent>
        </Card>
      )}
    </div>
  );
}
