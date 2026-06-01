// OG Tag Previewer page (seo.og_tag_previewer).

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { seoRunner } from '@/lib/runners/seo-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface OgTagPreviewerPageProps { category: PublicCategory; tool: PublicTool; }
export default function OgTagPreviewerPage({ category, tool }: OgTagPreviewerPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  ogTags: string | null;
  title: string | null;
  description: string | null;
  url: string | null;
  image: string | null;
  siteName: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', ogTags: null, title: null, description: null, url: null, image: null, siteName: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [title, setTitle] = useState('Nexvert — Convert anything');
  const [description, setDescription] = useState('Free converter tools for files, text, code, and color.');
  const [url, setUrl] = useState('https://nexvert.dev');
  const [image, setImage] = useState('https://nexvert.dev/og.png');
  const [siteName, setSiteName] = useState('Nexvert');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await seoRunner.run({
      toolId: 'seo.og_tag_previewer',
      toolSlug: toolFullSlug,
      inputs: { title, description, url, image, site_name: siteName },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      setState({
        status: 'success',
        ogTags: typeof o.og_tags === 'string' ? o.og_tags : null,
        title: typeof o.title === 'string' ? o.title : null,
        description: typeof o.description === 'string' ? o.description : null,
        url: typeof o.url === 'string' ? o.url : null,
        image: typeof o.image === 'string' ? o.image : null,
        siteName: typeof o.site_name === 'string' ? o.site_name : null,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  async function handleCopy() {
    if (!state.ogTags) return;
    try { await navigator.clipboard.writeText(state.ogTags); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }
  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="ogp-title">{t('og_tag_previewer.title_label')}</Label>
            <Input id="ogp-title" data-testid="ogp-title" type="text" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="ogp-description">{t('og_tag_previewer.description_label')}</Label>
            <Textarea id="ogp-description" data-testid="ogp-description" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="ogp-url">{t('og_tag_previewer.url_label')}</Label>
              <Input id="ogp-url" data-testid="ogp-url" type="url" value={url} onChange={(e) => setUrl(e.target.value)} className="font-mono" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ogp-image">{t('og_tag_previewer.image_label')}</Label>
              <Input id="ogp-image" data-testid="ogp-image" type="url" value={image} onChange={(e) => setImage(e.target.value)} className="font-mono" />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="ogp-site">{t('og_tag_previewer.site_name_label')}</Label>
            <Input id="ogp-site" data-testid="ogp-site" type="text" value={siteName} onChange={(e) => setSiteName(e.target.value)} />
          </div>
          <div>
            <Button data-testid="ogp-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="ogp-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      {state.status === 'success' && state.ogTags ? (
        <>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('og_tag_previewer.preview_heading')}</CardTitle></CardHeader>
            <CardContent>
              <div className="overflow-hidden rounded-md border bg-card max-w-lg" data-testid="ogp-preview">
                {state.image ? <img src={state.image} alt="og preview" className="aspect-[1.91/1] w-full object-cover bg-muted" /> : null}
                <div className="p-3 space-y-1">
                  {state.url ? <div className="text-xs text-muted-foreground truncate uppercase">{new URL(state.url).hostname}</div> : null}
                  {state.title ? <div className="font-medium text-base line-clamp-2">{state.title}</div> : null}
                  {state.description ? <div className="text-sm text-muted-foreground line-clamp-2">{state.description}</div> : null}
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('og_tag_previewer.tags_heading')}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <pre data-testid="ogp-tags" className="overflow-x-auto whitespace-pre-wrap break-all rounded-md border bg-muted/30 p-3 text-xs font-mono">{state.ogTags}</pre>
              <Button variant="outline" size="sm" onClick={handleCopy} data-testid="ogp-copy" className="gap-2">
                <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
              </Button>
            </CardContent>
          </Card>
        </>
      ) : (
        <Card>
          <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground" data-testid="ogp-placeholder">{t('shell.output_placeholder')}</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
