// Twitter Character Counter page (social_media.twitter_character_counter).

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

export interface TwitterCharacterCounterPageProps { category: PublicCategory; tool: PublicTool; }
export default function TwitterCharacterCounterPage({ category, tool }: TwitterCharacterCounterPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  outputs: Record<string, unknown> | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', outputs: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('Just shipped a new tool — check it out at https://nexvert.dev #buildinpublic');
  const [max, setMax] = useState('280');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await socialMediaRunner.run({
      toolId: 'social_media.twitter_character_counter',
      toolSlug: toolFullSlug,
      inputs: { text, max: Number(max) },
    });
    if (result.ok) setState({ status: 'success', outputs: result.outputs, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    else setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
  }
  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  const o = state.outputs;
  const over = o?.over_limit === true;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="tcc-text">{t('twitter_character_counter.text_label')}</Label>
            <Textarea id="tcc-text" data-testid="tcc-text" rows={6} value={text}
              onChange={(e) => setText(e.target.value)} className="resize-y" />
          </div>
          <div className="space-y-2 sm:w-1/3">
            <Label htmlFor="tcc-max">{t('twitter_character_counter.max_label')}</Label>
            <Input id="tcc-max" data-testid="tcc-max" type="number" min={1} step={1}
              value={max} onChange={(e) => setMax(e.target.value)} />
          </div>
          <div>
            <Button data-testid="tcc-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="tcc-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && o ? (
            <>
              <div className={`rounded-md border p-6 text-center ${over ? 'bg-destructive/10' : 'bg-muted/30'}`}>
                <div data-testid="tcc-weighted" className="font-mono text-4xl tabular-nums">{String(o.weighted_count)} / {String(o.limit)}</div>
                <div className="text-xs text-muted-foreground mt-1" data-testid="tcc-remaining">
                  {over
                    ? t('twitter_character_counter.over_by', { n: Math.abs(Number(o.remaining)) })
                    : t('twitter_character_counter.remaining_chip', { n: Number(o.remaining) })}
                </div>
              </div>
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div className="rounded-md border bg-muted/20 px-3 py-2 text-center">
                  <dt className="text-xs text-muted-foreground">{t('twitter_character_counter.code_points_chip')}</dt>
                  <dd className="font-mono text-base tabular-nums" data-testid="tcc-code-points">{String(o.code_points)}</dd>
                </div>
                <div className="rounded-md border bg-muted/20 px-3 py-2 text-center">
                  <dt className="text-xs text-muted-foreground">{t('twitter_character_counter.raw_chip')}</dt>
                  <dd className="font-mono text-base tabular-nums" data-testid="tcc-raw">{String(o.raw_length)}</dd>
                </div>
                <div className="rounded-md border bg-muted/20 px-3 py-2 text-center">
                  <dt className="text-xs text-muted-foreground">{t('twitter_character_counter.weighted_chip')}</dt>
                  <dd className="font-mono text-base tabular-nums">{String(o.weighted_count)}</dd>
                </div>
              </dl>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="tcc-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
