// SERP Previewer page (seo.serp_previewer).

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play, AlertTriangle } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { seoRunner } from '@/lib/runners/seo-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface SerpPreviewerPageProps { category: PublicCategory; tool: PublicTool; }
export default function SerpPreviewerPage({ category, tool }: SerpPreviewerPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  title: string | null;
  url: string | null;
  description: string | null;
  titleLength: number | null;
  descLength: number | null;
  titleWarning: string | null;
  descWarning: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', title: null, url: null, description: null, titleLength: null, descLength: null, titleWarning: null, descWarning: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [title, setTitle] = useState('Nexvert — Convert anything in your browser');
  const [url, setUrl] = useState('https://nexvert.dev');
  const [description, setDescription] = useState('Free, fast, private converter tools that run entirely in your browser. No upload, no signup, no tracking.');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await seoRunner.run({
      toolId: 'seo.serp_previewer',
      toolSlug: toolFullSlug,
      inputs: { title, url, description },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      setState({
        status: 'success',
        title: typeof o.title === 'string' ? o.title : null,
        url: typeof o.url === 'string' ? o.url : null,
        description: typeof o.description === 'string' ? o.description : null,
        titleLength: typeof o.title_length === 'number' ? o.title_length : null,
        descLength: typeof o.description_length === 'number' ? o.description_length : null,
        titleWarning: typeof o.title_warning === 'string' ? o.title_warning : null,
        descWarning: typeof o.description_warning === 'string' ? o.description_warning : null,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="sp-title">{t('serp_previewer.title_label')}</Label>
            <Input id="sp-title" data-testid="sp-title" type="text" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="sp-url">{t('serp_previewer.url_label')}</Label>
            <Input id="sp-url" data-testid="sp-url" type="url" value={url} onChange={(e) => setUrl(e.target.value)} className="font-mono" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="sp-description">{t('serp_previewer.description_label')}</Label>
            <Textarea id="sp-description" data-testid="sp-description" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div>
            <Button data-testid="sp-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="sp-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      {state.status === 'success' && state.title ? (
        <Card>
          <CardHeader><CardTitle className="text-lg">{t('serp_previewer.preview_heading')}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="rounded-md border bg-background p-4 max-w-2xl" data-testid="sp-preview">
              <div className="text-xs text-muted-foreground truncate">{state.url}</div>
              <div className="mt-1 text-xl text-blue-700 dark:text-blue-400 hover:underline cursor-pointer line-clamp-1" data-testid="sp-preview-title">{state.title}</div>
              <div className="mt-1 text-sm text-muted-foreground line-clamp-3" data-testid="sp-preview-description">{state.description}</div>
            </div>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-md border bg-muted/20 px-3 py-2">
                <dt className="text-xs text-muted-foreground">{t('serp_previewer.title_length_chip')}</dt>
                <dd className="font-mono tabular-nums" data-testid="sp-title-length">{state.titleLength} / 60</dd>
              </div>
              <div className="rounded-md border bg-muted/20 px-3 py-2">
                <dt className="text-xs text-muted-foreground">{t('serp_previewer.desc_length_chip')}</dt>
                <dd className="font-mono tabular-nums" data-testid="sp-desc-length">{state.descLength} / 160</dd>
              </div>
            </dl>
            {state.titleWarning ? (
              <Alert data-testid="sp-title-warning">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                <AlertDescription>{state.titleWarning}</AlertDescription>
              </Alert>
            ) : null}
            {state.descWarning ? (
              <Alert data-testid="sp-desc-warning">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                <AlertDescription>{state.descWarning}</AlertDescription>
              </Alert>
            ) : null}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground" data-testid="sp-placeholder">{t('shell.output_placeholder')}</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
