// Tweet Generator page (social_media.tweet_generator).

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
import { socialMediaRunner } from '@/lib/runners/social-media-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface TweetGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function TweetGeneratorPage({ category, tool }: TweetGeneratorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  tweet: string | null;
  weighted: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', tweet: null, weighted: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [draft, setDraft] = useState('Just launched something new');
  const [hashtags, setHashtags] = useState('buildinpublic, launch, indie');
  const [mentions, setMentions] = useState('');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await socialMediaRunner.run({
      toolId: 'social_media.tweet_generator',
      toolSlug: toolFullSlug,
      inputs: { draft, hashtags, mentions },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      setState({
        status: 'success',
        tweet: typeof o.tweet === 'string' ? o.tweet : null,
        weighted: typeof o.weighted_count === 'number' ? o.weighted_count : null,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  async function handleCopy() {
    if (!state.tweet) return;
    try { await navigator.clipboard.writeText(state.tweet); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }
  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  const over = state.weighted !== null && state.weighted > 280;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="tg-draft">{t('tweet_generator.draft_label')}</Label>
            <Textarea id="tg-draft" data-testid="tg-draft" rows={4} value={draft}
              onChange={(e) => setDraft(e.target.value)} className="resize-y" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="tg-hashtags">{t('tweet_generator.hashtags_label')}</Label>
              <Input id="tg-hashtags" data-testid="tg-hashtags" type="text" value={hashtags}
                onChange={(e) => setHashtags(e.target.value)} className="font-mono"
                placeholder="launch, buildinpublic" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="tg-mentions">{t('tweet_generator.mentions_label')}</Label>
              <Input id="tg-mentions" data-testid="tg-mentions" type="text" value={mentions}
                onChange={(e) => setMentions(e.target.value)} className="font-mono"
                placeholder="@alice, @bob" />
            </div>
          </div>
          <div>
            <Button data-testid="tg-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="tg-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.tweet ? (
            <>
              <pre data-testid="tg-tweet" className="overflow-x-auto whitespace-pre-wrap rounded-md border bg-muted/30 p-4 text-base">{state.tweet}</pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="tg-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                </Button>
                <div className="flex gap-3 text-xs">
                  {state.weighted !== null ? (
                    <span data-testid="tg-weighted" className={over ? 'text-destructive' : 'text-muted-foreground'}>
                      {t('tweet_generator.weighted_chip', { n: state.weighted })}
                    </span>
                  ) : null}
                  {state.durationMs !== null ? <span className="text-muted-foreground" data-testid="tg-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="tg-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
