// Shared shell for AI tools.
//
// Layout:
//   ┌─ Input card ─────────────────────────────────────────────┐
//   │ Textarea (`text` input)                                  │
//   │ [optional knobs slot — page-specific Select/Input]       │
//   │ Run button                                               │
//   └──────────────────────────────────────────────────────────┘
//   ┌─ Output card ────────────────────────────────────────────┐
//   │ pre + Copy + model_used chip + tokens chip + duration    │
//   └──────────────────────────────────────────────────────────┘

import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Sparkles } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { aiRunner } from '@/lib/runners/ai-runner';

export interface AiPromptShellProps {
  toolId: string;
  toolFullSlug: string;
  inputLabel: string;
  inputPlaceholder?: string;
  inputHelp?: string;
  inputRows?: number;
  defaultInput?: string;
  /** Additional inputs to pass to the runner alongside `text`. */
  extraInputs?: Record<string, unknown>;
  /** Page-specific control row rendered between the textarea and Run. */
  knobs?: ReactNode;
  /** key under outputs that holds the generated text (default 'text'). */
  outputKey?: string;
  testidPrefix: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  text: string | null;
  modelUsed: string | null;
  tokensIn: number | null;
  tokensOut: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = {
  status: 'idle', text: null, modelUsed: null, tokensIn: null, tokensOut: null,
  errorCode: null, errorMessage: null, durationMs: null,
};

export function AiPromptShell({
  toolId, toolFullSlug, inputLabel, inputPlaceholder, inputHelp,
  inputRows = 8, defaultInput = '', extraInputs = {},
  knobs, outputKey = 'text', testidPrefix,
}: AiPromptShellProps) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState(defaultInput);
  const [state, setState] = useState<RunState>(INITIAL);

  async function run() {
    if (!text) return;
    setState({ ...INITIAL, status: 'running' });
    const result = await aiRunner.run({
      toolId, toolSlug: toolFullSlug,
      inputs: { text, ...extraInputs },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      setState({
        status: 'success',
        text: typeof o[outputKey] === 'string' ? o[outputKey] as string : JSON.stringify(o, null, 2),
        modelUsed: typeof o.model_used === 'string' ? o.model_used as string : null,
        tokensIn: typeof o.tokens_in === 'number' ? o.tokens_in : null,
        tokensOut: typeof o.tokens_out === 'number' ? o.tokens_out : null,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  async function copy() {
    if (!state.text) return;
    try { await navigator.clipboard.writeText(state.text); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }
  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation')
    : state.errorCode === 'NOT_IMPLEMENTED' ? t('shell.error_not_implemented')
    : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor={`${testidPrefix}-text`}>{inputLabel}</Label>
            <Textarea id={`${testidPrefix}-text`} data-testid={`${testidPrefix}-text`} rows={inputRows}
              value={text} onChange={(e) => setText(e.target.value)} placeholder={inputPlaceholder}
              className="resize-y" spellCheck={false} />
            {inputHelp ? <p className="text-xs text-muted-foreground">{inputHelp}</p> : null}
          </div>
          {knobs}
          <Button onClick={run} disabled={!text || isRunning} size="lg" className="gap-2" data-testid={`${testidPrefix}-run`}>
            <Sparkles className="h-4 w-4" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
          </Button>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid={`${testidPrefix}-error`}>
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words font-mono text-xs">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.text !== null ? (
            <>
              <pre data-testid={`${testidPrefix}-output`} className="max-h-[40rem] overflow-auto whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 text-sm">{state.text}</pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={copy} data-testid={`${testidPrefix}-copy`} className="gap-2">
                  <Copy className="h-4 w-4" />{t('shell.copy_output')}
                </Button>
                <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                  {state.modelUsed ? <span data-testid={`${testidPrefix}-model`} className="font-mono">{state.modelUsed}</span> : null}
                  {state.tokensIn !== null && state.tokensOut !== null ? (
                    <span data-testid={`${testidPrefix}-tokens`}>{state.tokensIn} in · {state.tokensOut} out</span>
                  ) : null}
                  {state.durationMs !== null ? <span data-testid={`${testidPrefix}-duration`}>{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid={`${testidPrefix}-placeholder`}>{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
