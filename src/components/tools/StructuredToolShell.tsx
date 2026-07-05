// nexvert-portal/src/components/tools/StructuredToolShell.tsx
//
// Shell for STRUCTURED AI tools (writing.*). Mirrors AiPromptShell's run
// lifecycle (input → aiRunner.run → state) but, instead of a <pre>, hands the
// validated outputs.data to a render-prop so each tool draws its own result.
// Reuses the quota-upsell + history wiring. Per the platform invariant the
// result is read-only diagnosis — no "apply fix" affordance.

import { useCallback, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Sparkles, Rocket, RefreshCw } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { aiRunner } from '@/lib/runners/ai-runner';
import { recordToolRun } from '@/lib/sharing/share-snapshot';
import { useToolRestore } from '@/hooks/useToolRestore';
import { usePlan } from '@/hooks/usePlan';
import { cn } from '@/lib/utils';
import { QuotaUpsellActions } from './QuotaUpsellActions';

const PLAN_LIMIT_CODES = new Set(['PAYLOAD_TOO_LARGE', 'QUOTA_EXCEEDED', 'RATE_LIMIT_EXCEEDED']);

export interface StructuredToolShellProps {
  toolId: string;
  toolFullSlug: string;
  inputLabel: string;
  inputPlaceholder?: string;
  inputHelp?: string;
  inputRows?: number;
  defaultInput?: string;
  extraInputs?: Record<string, unknown>;
  knobs?: ReactNode;
  /** Optional controlled text. When provided the shell defers to the parent's
   *  state (needed for tools whose input can come from an upload tab etc.). */
  value?: string;
  onValueChange?: (next: string) => void;
  /** Optional content rendered ABOVE the textarea (e.g. an input-mode tab row). */
  inputAccessory?: ReactNode;
  testidPrefix: string;
  /** Render the validated outputs.data. Receives `unknown`; narrow inside. */
  children: (data: unknown) => ReactNode;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  data: unknown;
  errorCode: string | null;
  errorMessage: string | null;
}
const INITIAL: RunState = { status: 'idle', data: null, errorCode: null, errorMessage: null };

export function StructuredToolShell({
  toolId, toolFullSlug, inputLabel, inputPlaceholder, inputHelp,
  inputRows = 10, defaultInput = '', extraInputs = {}, knobs,
  value, onValueChange, inputAccessory, testidPrefix, children,
}: StructuredToolShellProps) {
  const { t } = useTranslation('tools');
  const { name: planName } = usePlan();
  const [internalText, setInternalText] = useState(defaultInput);
  // Controlled when the parent passes `value`; otherwise the shell owns the text.
  const controlled = value !== undefined;
  const text = controlled ? value : internalText;
  const setText = (next: string) => (controlled ? onValueChange?.(next) : setInternalText(next));
  const [state, setState] = useState<RunState>(INITIAL);

  // History "Restore": keep the subscription handler STABLE while never
  // invoking a stale closure — in controlled mode `setText` closes over the
  // parent's `onValueChange`, so route through a ref updated each render
  // (latest-ref pattern) instead of capturing the first render's `setText`.
  const setTextRef = useRef(setText);
  setTextRef.current = setText;
  useToolRestore(
    toolFullSlug,
    useCallback((input: Record<string, unknown>) => {
      if (typeof input.text === 'string') setTextRef.current(input.text);
    }, []),
  );

  async function run() {
    if (!text) return;
    setState({ ...INITIAL, status: 'running' });
    try {
      const result = await aiRunner.run({ toolId, toolSlug: toolFullSlug, inputs: { text, ...extraInputs } });
      if (result.ok) {
        const o = result.outputs as Record<string, unknown>;
        setState({ status: 'success', data: o.data ?? null, errorCode: null, errorMessage: null });
        recordToolRun(toolFullSlug, { inputSnapshot: { text, ...extraInputs }, outputSnapshot: o });
      } else {
        setState({ status: 'error', data: null, errorCode: result.errorCode, errorMessage: result.errorMessage });
      }
    } catch (e) {
      // Defense-in-depth: aiRunner.run() already catches AI failures and returns
      // { ok: false }, so this only fires on an unexpected throw (broken import,
      // setState during a concurrent transition) — don't strand the shell in
      // 'running' forever.
      setState({
        status: 'error',
        data: null,
        errorCode: 'UNKNOWN',
        errorMessage: e instanceof Error ? e.message : 'unexpected error',
      });
    }
  }

  const isRunning = state.status === 'running';
  const isPlanLimit = !!state.errorCode && PLAN_LIMIT_CODES.has(state.errorCode);
  const isRateLimit = state.errorCode === 'RATE_LIMIT_EXCEEDED';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation')
    : state.errorCode === 'NOT_IMPLEMENTED' ? t('shell.error_not_implemented')
    : t('shell.error_unknown');
  const limitTitle = state.errorCode === 'PAYLOAD_TOO_LARGE'
    ? t('shell.limit_payload_title', { plan: planName, defaultValue: 'Your input is a bit too long for the {plan} plan' })
    : state.errorCode === 'QUOTA_EXCEEDED'
      ? t('shell.limit_quota_title', { plan: planName, defaultValue: "You've used up your {plan} plan AI runs" })
      : t('shell.limit_rate_title', { defaultValue: "You're going a little fast" });
  const limitBody = isRateLimit
    ? t('shell.limit_body_rate', { plan: planName, defaultValue: 'You\'re sending requests very quickly. Wait a few seconds and try again — or upgrade for higher limits.' })
    : t('shell.limit_body', { plan: planName, defaultValue: 'The {plan} plan has a smaller limit. Upgrade to Pro for longer inputs, more daily AI runs, and priority models.' });

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {inputAccessory}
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
        isPlanLimit ? (
          <Alert data-testid={`${testidPrefix}-limit`} className="border-primary/40 bg-primary/5 text-foreground [&>svg]:text-primary">
            <Rocket className="h-4 w-4" />
            <AlertTitle>{limitTitle}</AlertTitle>
            <AlertDescription className="space-y-3">
              <p className="text-muted-foreground">{limitBody}</p>
              <QuotaUpsellActions errorCode={state.errorCode} />
            </AlertDescription>
          </Alert>
        ) : (
          <Alert variant="destructive" data-testid={`${testidPrefix}-error`}>
            <AlertTitle>{errorBlurb}</AlertTitle>
            {state.errorMessage ? <AlertDescription className="break-words font-mono text-xs">{state.errorMessage}</AlertDescription> : null}
          </Alert>
        )
      ) : null}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle>
          {state.status === 'success' ? (
            <Button variant="outline" size="sm" onClick={run} disabled={!text || isRunning}
              data-testid={`${testidPrefix}-regenerate`} className="gap-2">
              <RefreshCw className={cn('h-4 w-4', isRunning && 'animate-spin')} />
              {t('shell.regenerate', { defaultValue: 'Regenerate' })}
            </Button>
          ) : null}
        </CardHeader>
        <CardContent>
          {state.status === 'success' && state.data !== null ? (
            <div data-testid={`${testidPrefix}-output`}>{children(state.data)}</div>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid={`${testidPrefix}-placeholder`}>{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
