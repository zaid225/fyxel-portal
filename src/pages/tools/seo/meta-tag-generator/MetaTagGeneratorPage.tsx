// Meta Tag Generator page (seo.meta_tag_generator).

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

export interface MetaTagGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function MetaTagGeneratorPage({ category, tool }: MetaTagGeneratorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  html: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', html: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [title, setTitle] = useState('Nexvert — Convert Anything');
  const [description, setDescription] = useState('Free converter tools for files, text, code, and color.');
  const [url, setUrl] = useState('https://nexvert.dev');
  const [image, setImage] = useState('https://nexvert.dev/og.png');
  const [twitterHandle, setTwitterHandle] = useState('@nexvert');
  const [keywords, setKeywords] = useState('');
  const [author, setAuthor] = useState('');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await seoRunner.run({
      toolId: 'seo.meta_tag_generator',
      toolSlug: toolFullSlug,
      inputs: { title, description, url, image, twitter_handle: twitterHandle, keywords, author },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      setState({ status: 'success', html: typeof o.html === 'string' ? o.html : null, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  async function handleCopy() {
    if (!state.html) return;
    try { await navigator.clipboard.writeText(state.html); toast.success(t('shell.copied')); }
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
            <Label htmlFor="mtg-title">{t('meta_tag_generator.title_label')}</Label>
            <Input id="mtg-title" data-testid="mtg-title" type="text" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="mtg-description">{t('meta_tag_generator.description_label')}</Label>
            <Textarea id="mtg-description" data-testid="mtg-description" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="mtg-url">{t('meta_tag_generator.url_label')}</Label>
              <Input id="mtg-url" data-testid="mtg-url" type="url" value={url} onChange={(e) => setUrl(e.target.value)} className="font-mono" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="mtg-image">{t('meta_tag_generator.image_label')}</Label>
              <Input id="mtg-image" data-testid="mtg-image" type="url" value={image} onChange={(e) => setImage(e.target.value)} className="font-mono" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="mtg-twitter">{t('meta_tag_generator.twitter_label')}</Label>
              <Input id="mtg-twitter" data-testid="mtg-twitter" type="text" value={twitterHandle} onChange={(e) => setTwitterHandle(e.target.value)} className="font-mono" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="mtg-author">{t('meta_tag_generator.author_label')}</Label>
              <Input id="mtg-author" data-testid="mtg-author" type="text" value={author} onChange={(e) => setAuthor(e.target.value)} />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="mtg-keywords">{t('meta_tag_generator.keywords_label')}</Label>
            <Input id="mtg-keywords" data-testid="mtg-keywords" type="text" value={keywords} onChange={(e) => setKeywords(e.target.value)} placeholder="convert, tools, files" />
          </div>
          <div>
            <Button data-testid="mtg-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="mtg-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.html !== null ? (
            <>
              <pre data-testid="mtg-html" className="overflow-x-auto whitespace-pre-wrap break-all rounded-md border bg-muted/30 p-3 text-xs font-mono">{state.html}</pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="mtg-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? <span className="text-xs text-muted-foreground" data-testid="mtg-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="mtg-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
