// Random Word Generator page (TOOL-text.random_word_generator — phase-5-tool-builds-p1).
//
// Single numeric input (count). No textarea — the runner picks `count`
// random words from a built-in 30-word bank. Runner:
//   { count=5 (clamped to [1, 500]) } → { words: string[], text: string }

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { textRunner } from '@/lib/runners/text-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const DEFAULT_COUNT = 5;
const MIN_COUNT = 1;
const MAX_COUNT = 500;

export interface RandomWordGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function RandomWordGeneratorPage({ category, tool }: RandomWordGeneratorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  output: string | null;
  wordCount: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = {
  status: 'idle', output: null, wordCount: null,
  errorCode: null, errorMessage: null, durationMs: null,
};

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [count, setCount] = useState<string>(String(DEFAULT_COUNT));
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ status: 'running', output: null, wordCount: null, errorCode: null, errorMessage: null, durationMs: null });
    const parsedCount = Number(count);
    const result = await textRunner.run({
      toolId: 'text.random_word_generator',
      toolSlug: toolFullSlug,
      inputs: { count: Number.isFinite(parsedCount) ? parsedCount : DEFAULT_COUNT },
    });
    if (result.ok) {
      const outputText = typeof result.outputs.text === 'string' ? result.outputs.text : '';
      const words = Array.isArray(result.outputs.words) ? result.outputs.words : [];
      setState({
        status: 'success', output: outputText, wordCount: words.length,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error', output: null, wordCount: null,
        errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs,
      });
    }
  }

  async function handleCopy() {
    if (state.output === null) return;
    try { await navigator.clipboard.writeText(state.output); toast.success(t('shell.copied')); }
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
            <Label htmlFor="random-word-generator-count">{t('random_word_generator.count_label')}</Label>
            <Input id="random-word-generator-count" data-testid="random-word-generator-count" type="number"
              inputMode="numeric" min={MIN_COUNT} max={MAX_COUNT} step={1}
              value={count} onChange={(e) => setCount(e.target.value)} />
            <p className="text-xs text-muted-foreground">
              {t('random_word_generator.count_help', { min: MIN_COUNT, max: MAX_COUNT })}
            </p>
          </div>
          <div>
            <Button data-testid="random-word-generator-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="random-word-generator-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.output !== null ? (
            <>
              <pre data-testid="random-word-generator-output"
                className="whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 text-sm font-mono">
                {state.output}
              </pre>
              <div className="flex items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="random-word-generator-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                <div className="flex items-center gap-3">
                  {state.wordCount !== null ? (
                    <span className="text-xs text-muted-foreground" data-testid="random-word-generator-words-chip">
                      {t('random_word_generator.words_chip', { count: state.wordCount })}
                    </span>
                  ) : null}
                  {state.durationMs !== null ? (
                    <span className="text-xs text-muted-foreground" data-testid="random-word-generator-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="random-word-generator-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
