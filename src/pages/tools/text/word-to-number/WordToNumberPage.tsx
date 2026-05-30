// Word to Number page (text.word_to_number).
//
// Textarea + Run. Runner case-folds, treats hyphens as spaces, drops
// commas + "and", then walks the token stream accumulating into a number
// using the standard scale words (hundred / thousand / million / billion
// / trillion). Output: { number, text } where `text` is the canonical
// English re-spelling.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { textRunner } from '@/lib/runners/text-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface WordToNumberPageProps { category: PublicCategory; tool: PublicTool; }
export default function WordToNumberPage({ category, tool }: WordToNumberPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  number: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', number: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ status: 'running', number: null, errorCode: null, errorMessage: null, durationMs: null });
    const result = await textRunner.run({
      toolId: 'text.word_to_number',
      toolSlug: toolFullSlug,
      inputs: { text },
    });
    if (result.ok) {
      const num = typeof result.outputs.number === 'number' ? result.outputs.number : null;
      setState({ status: 'success', number: num, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    } else {
      setState({ status: 'error', number: null, errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }

  async function handleCopy() {
    if (state.number === null) return;
    try { await navigator.clipboard.writeText(String(state.number)); toast.success(t('shell.copied')); }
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
            <Label htmlFor="word-to-number-text">{t('word_to_number.text_label')}</Label>
            <Textarea id="word-to-number-text" data-testid="word-to-number-text" rows={4} value={text}
              onChange={(e) => setText(e.target.value)} placeholder={t('word_to_number.text_placeholder')}
              className="resize-y" />
            <p className="text-xs text-muted-foreground">{t('word_to_number.help')}</p>
          </div>
          <div>
            <Button data-testid="word-to-number-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="word-to-number-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.number !== null ? (
            <>
              <div data-testid="word-to-number-output"
                className="rounded-md border bg-muted/30 p-4 text-center font-mono text-3xl tabular-nums">
                {state.number.toLocaleString()}
              </div>
              <div className="flex items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="word-to-number-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="word-to-number-duration">
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="word-to-number-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
