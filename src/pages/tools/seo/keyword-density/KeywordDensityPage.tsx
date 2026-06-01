// Keyword Density page (seo.keyword_density).

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { seoRunner } from '@/lib/runners/seo-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface Keyword { word: string; count: number; density: number; }

export interface KeywordDensityPageProps { category: PublicCategory; tool: PublicTool; }
export default function KeywordDensityPage({ category, tool }: KeywordDensityPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

function isKeyword(v: unknown): v is Keyword {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return typeof o.word === 'string' && typeof o.count === 'number' && typeof o.density === 'number';
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  keywords: readonly Keyword[] | null;
  totalWords: number | null;
  uniqueWords: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', keywords: null, totalWords: null, uniqueWords: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('SEO keyword density is a classic content audit signal. Modern SEO guidance values clarity over keyword stuffing, but density still helps identify topic drift.');
  const [removeStop, setRemoveStop] = useState(true);
  const [top, setTop] = useState('20');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await seoRunner.run({
      toolId: 'seo.keyword_density',
      toolSlug: toolFullSlug,
      inputs: { text, remove_stop_words: removeStop, top: Number(top) },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      const list = Array.isArray(o.keywords) ? o.keywords.filter(isKeyword) : null;
      setState({
        status: 'success',
        keywords: list,
        totalWords: typeof o.total_words === 'number' ? o.total_words : null,
        uniqueWords: typeof o.unique_words === 'number' ? o.unique_words : null,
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
            <Label htmlFor="kd-text">{t('keyword_density.text_label')}</Label>
            <Textarea id="kd-text" data-testid="kd-text" rows={10} value={text}
              onChange={(e) => setText(e.target.value)} className="resize-y" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="kd-top">{t('keyword_density.top_label')}</Label>
              <Input id="kd-top" data-testid="kd-top" type="number" min={1} max={50} step={1}
                value={top} onChange={(e) => setTop(e.target.value)} />
            </div>
            <div className="flex items-end gap-2 pb-2">
              <Checkbox id="kd-stop" data-testid="kd-stop" checked={removeStop}
                onCheckedChange={(v) => setRemoveStop(v === true)} />
              <Label htmlFor="kd-stop">{t('keyword_density.remove_stop_label')}</Label>
            </div>
          </div>
          <div>
            <Button data-testid="kd-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="kd-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.keywords ? (
            <>
              <table className="w-full text-sm" data-testid="kd-table">
                <thead>
                  <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                    <th className="px-2 py-1">#</th>
                    <th className="px-2 py-1">{t('keyword_density.word_header')}</th>
                    <th className="px-2 py-1 text-right">{t('keyword_density.count_header')}</th>
                    <th className="px-2 py-1 text-right">{t('keyword_density.density_header')}</th>
                  </tr>
                </thead>
                <tbody>
                  {state.keywords.map((k, i) => (
                    <tr key={i} className="border-b last:border-0">
                      <td className="px-2 py-1 text-muted-foreground">{i + 1}</td>
                      <td className="px-2 py-1 font-mono">{k.word}</td>
                      <td className="px-2 py-1 text-right font-mono tabular-nums">{k.count}</td>
                      <td className="px-2 py-1 text-right font-mono tabular-nums">{k.density}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="flex gap-3 text-xs text-muted-foreground">
                {state.totalWords !== null ? <span data-testid="kd-total">{t('keyword_density.total_chip', { n: state.totalWords })}</span> : null}
                {state.uniqueWords !== null ? <span data-testid="kd-unique">{t('keyword_density.unique_chip', { n: state.uniqueWords })}</span> : null}
                {state.durationMs !== null ? <span data-testid="kd-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="kd-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
