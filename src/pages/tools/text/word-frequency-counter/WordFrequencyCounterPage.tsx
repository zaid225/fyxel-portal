// Word Frequency Counter page (text.word_frequency_counter).
//
// Textarea + case-sensitive Checkbox. Runner tokenizes on Unicode letter
// boundaries, optionally case-folds, counts occurrences, sorts by
// descending count then ascending word. Output: { frequencies: [{word,
// count}], total_words, unique_words }.

import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { textRunner } from '@/lib/runners/text-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface WordFrequencyCounterPageProps { category: PublicCategory; tool: PublicTool; }
export default function WordFrequencyCounterPage({ category, tool }: WordFrequencyCounterPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface Frequency { word: string; count: number; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  frequencies: Frequency[] | null;
  total: number | null;
  unique: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = {
  status: 'idle', frequencies: null, total: null, unique: null,
  errorCode: null, errorMessage: null, durationMs: null,
};

function isFrequencyArray(v: unknown): v is Frequency[] {
  return Array.isArray(v) && v.every((x) =>
    x && typeof x === 'object'
    && typeof (x as Record<string, unknown>).word === 'string'
    && typeof (x as Record<string, unknown>).count === 'number',
  );
}

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ status: 'running', frequencies: null, total: null, unique: null, errorCode: null, errorMessage: null, durationMs: null });
    const result = await textRunner.run({
      toolId: 'text.word_frequency_counter',
      toolSlug: toolFullSlug,
      inputs: { text, case_sensitive: caseSensitive },
    });
    if (result.ok) {
      const freqs = isFrequencyArray(result.outputs.frequencies) ? result.outputs.frequencies : [];
      const total = typeof result.outputs.total_words === 'number' ? result.outputs.total_words : null;
      const unique = typeof result.outputs.unique_words === 'number' ? result.outputs.unique_words : null;
      setState({ status: 'success', frequencies: freqs, total, unique, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    } else {
      setState({ status: 'error', frequencies: null, total: null, unique: null, errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }

  const csvCopy = useMemo(() => {
    if (!state.frequencies) return '';
    return ['word,count', ...state.frequencies.map((f) => `${f.word},${f.count}`)].join('\n');
  }, [state.frequencies]);

  async function handleCopy() {
    if (csvCopy === '') return;
    try { await navigator.clipboard.writeText(csvCopy); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }

  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation')
    : state.errorCode === 'NOT_IMPLEMENTED' ? t('shell.error_not_implemented') : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="word-frequency-counter-text">{t('word_frequency_counter.text_label')}</Label>
            <Textarea id="word-frequency-counter-text" data-testid="word-frequency-counter-text" rows={6} value={text}
              onChange={(e) => setText(e.target.value)} placeholder={t('word_frequency_counter.text_placeholder')}
              className="resize-y" />
          </div>
          <div className="flex items-start gap-3">
            <Checkbox id="word-frequency-counter-case" data-testid="word-frequency-counter-case"
              checked={caseSensitive} onCheckedChange={(v) => setCaseSensitive(v === true)} />
            <div className="space-y-1 leading-none">
              <Label htmlFor="word-frequency-counter-case" className="cursor-pointer">
                {t('word_frequency_counter.case_sensitive_label')}
              </Label>
              <p className="text-xs text-muted-foreground">{t('word_frequency_counter.case_sensitive_help')}</p>
            </div>
          </div>
          <div>
            <Button data-testid="word-frequency-counter-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="word-frequency-counter-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {state.status === 'success' && state.frequencies !== null ? (
            <>
              <div className="grid grid-cols-2 gap-3" data-testid="word-frequency-counter-stats">
                <div className="rounded-md border bg-muted/20 px-3 py-2">
                  <div className="text-xs text-muted-foreground">{t('word_frequency_counter.total_label')}</div>
                  <div className="font-mono text-2xl tabular-nums">{state.total ?? 0}</div>
                </div>
                <div className="rounded-md border bg-muted/20 px-3 py-2">
                  <div className="text-xs text-muted-foreground">{t('word_frequency_counter.unique_label')}</div>
                  <div className="font-mono text-2xl tabular-nums">{state.unique ?? 0}</div>
                </div>
              </div>
              {state.frequencies.length > 0 ? (
                <div className="rounded-md border" data-testid="word-frequency-counter-table">
                  <div className="grid grid-cols-[1fr_auto] gap-x-3 px-3 py-2 text-xs font-medium text-muted-foreground border-b">
                    <div>{t('word_frequency_counter.col_word')}</div>
                    <div>{t('word_frequency_counter.col_count')}</div>
                  </div>
                  <div className="max-h-96 overflow-auto">
                    {state.frequencies.slice(0, 200).map((f, i) => (
                      <div key={`${f.word}-${i}`}
                        className="grid grid-cols-[1fr_auto] gap-x-3 px-3 py-1.5 text-sm border-b last:border-b-0 hover:bg-muted/40">
                        <div className="font-mono truncate">{f.word}</div>
                        <div className="font-mono tabular-nums">{f.count}</div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
              <div className="flex items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="word-frequency-counter-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('word_frequency_counter.copy_csv')}
                </Button>
                {state.durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="word-frequency-counter-duration">
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="word-frequency-counter-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
