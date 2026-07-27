// Tweet Threading Helper page (social_media.tweet_threading_helper).

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { socialMediaRunner } from '@/lib/runners/social-media-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface TweetThreadingHelperPageProps { category: PublicCategory; tool: PublicTool; }
export default function TweetThreadingHelperPage({ category, tool }: TweetThreadingHelperPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  tweets: readonly string[] | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', tweets: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('');
  const [max, setMax] = useState('280');
  const [numberThread, setNumberThread] = useState(true);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await socialMediaRunner.run({
      toolId: 'social_media.tweet_threading_helper',
      toolSlug: toolFullSlug,
      inputs: { text, max: Number(max), number_thread: numberThread },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      const list = Array.isArray(o.tweets) ? o.tweets.filter((x): x is string => typeof x === 'string') : null;
      setState({ status: 'success', tweets: list, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  async function copyOne(s: string) {
    try { await navigator.clipboard.writeText(s); toast.success(t('shell.copied')); }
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
            <Label htmlFor="tth-text">{t('tweet_threading_helper.text_label')}</Label>
            <Textarea id="tth-text" data-testid="tth-text" rows={10} value={text}
              onChange={(e) => setText(e.target.value)} className="resize-y" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="tth-max">{t('tweet_threading_helper.max_label')}</Label>
              <Input id="tth-max" data-testid="tth-max" type="number" min={50} max={500} step={1}
                value={max} onChange={(e) => setMax(e.target.value)} />
            </div>
            <div className="flex items-end gap-2 pb-2">
              <Checkbox id="tth-number" data-testid="tth-number" checked={numberThread}
                onCheckedChange={(v) => setNumberThread(v === true)} />
              <Label htmlFor="tth-number">{t('tweet_threading_helper.number_label')}</Label>
            </div>
          </div>
          <div>
            <Button data-testid="tth-run" size="lg" onClick={handleRun} disabled={isRunning || text.trim().length === 0} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="tth-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.tweets ? (
            <>
              <ol data-testid="tth-tweets" className="space-y-2">
                {state.tweets.map((tw, i) => (
                  <li key={i} className="flex items-start justify-between gap-3 rounded-md border bg-muted/20 px-3 py-2">
                    <span className="text-xs text-muted-foreground font-mono pt-0.5">#{i + 1}</span>
                    <pre className="flex-1 whitespace-pre-wrap break-words font-sans text-sm">{tw}</pre>
                    <Button variant="ghost" size="sm" onClick={() => copyOne(tw)} aria-label={`copy tweet ${i + 1}`} className="h-6 w-6 p-0 shrink-0">
                      <Copy className="h-3 w-3" aria-hidden="true" />
                    </Button>
                  </li>
                ))}
              </ol>
              <div className="flex gap-3 text-xs text-muted-foreground">
                <span data-testid="tth-count">{t('tweet_threading_helper.count_chip', { n: state.tweets.length })}</span>
                {state.durationMs !== null ? <span data-testid="tth-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="tth-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
