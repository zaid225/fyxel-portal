// Shared output / error / upsell / truncated UI for AI tool shells.
//
// Extracted from `AiPromptShell` (text → text) and `AiImageShell`
// (image → text) so the plan-aware upsell, truncated-output nudge, error
// rendering, Copy + Regenerate controls, and the token chip live in ONE
// place. `AiTextOrImageShell` (text OR image) reuses this verbatim — the
// "model name intentionally NOT surfaced" rule is encoded here so it can't
// drift between modes.
//
// The owning shell holds the `RunState` (status / outputs / error) and the
// input gating (`canRun`) and `run` callback; this component is pure
// presentation over that state.

import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Copy, Rocket, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { usePlan } from '@/hooks/usePlan';
import { cn } from '@/lib/utils';

/** Backend plan-economics rejection codes that should render the upsell. */
export const PLAN_LIMIT_CODES = new Set(['PAYLOAD_TOO_LARGE', 'QUOTA_EXCEEDED', 'RATE_LIMIT_EXCEEDED']);

export interface AiRunState {
  status: 'idle' | 'running' | 'success' | 'error';
  text: string | null;
  tokensIn: number | null;
  tokensOut: number | null;
  /** Backend signalled the answer was cut off by the plan's output cap. */
  truncated: boolean;
  /** Backend signalled the output may be incomplete (e.g. model stopped early). */
  incomplete?: boolean;
  /** Stable code from the backend: 'OUTPUT_TRUNCATED' | 'OUTPUT_INCOMPLETE'. Present only when incomplete is true. */
  incomplete_reason?: string;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

export const INITIAL_RUN_STATE: AiRunState = {
  status: 'idle', text: null, tokensIn: null, tokensOut: null,
  truncated: false, incomplete: false, incomplete_reason: undefined,
  errorCode: null, errorMessage: null, durationMs: null,
};

/** Normalize a successful runner envelope into `AiRunState`. */
export function runStateFromOutputs(
  outputs: Record<string, unknown>,
  outputKey: string,
  durationMs: number | null,
): AiRunState {
  return {
    status: 'success',
    text: typeof outputs[outputKey] === 'string'
      ? (outputs[outputKey] as string)
      : JSON.stringify(outputs, null, 2),
    tokensIn: typeof outputs.tokens_in === 'number' ? outputs.tokens_in : null,
    tokensOut: typeof outputs.tokens_out === 'number' ? outputs.tokens_out : null,
    truncated: outputs.truncated === true,
    incomplete: outputs.incomplete === true,
    incomplete_reason: typeof outputs.incomplete_reason === 'string' ? outputs.incomplete_reason : undefined,
    errorCode: null, errorMessage: null, durationMs,
  };
}

export interface AiRunOutputProps {
  state: AiRunState;
  /** Whether the Run/Regenerate action can fire (input present + not running). */
  canRun: boolean;
  /** Re-run the current inputs. */
  onRegenerate: () => void;
  /**
   * Title for the PAYLOAD_TOO_LARGE upsell. Text vs image shells phrase this
   * differently ("input too long" vs "image too large"), so the owner passes it.
   */
  payloadTooLargeTitle: string;
  /** Body for the PAYLOAD_TOO_LARGE upsell (text vs image phrasing). */
  payloadTooLargeBody: string;
  testidPrefix: string;
}

/** Error + output cards, including the plan upsell and truncated nudge. */
export function AiRunOutput({
  state, canRun, onRegenerate, payloadTooLargeTitle, payloadTooLargeBody, testidPrefix,
}: AiRunOutputProps) {
  const { t } = useTranslation('tools');
  const { name: planName } = usePlan();

  async function copy() {
    if (!state.text) return;
    try { await navigator.clipboard.writeText(state.text); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }

  const isRunning = state.status === 'running';
  const isPlanLimit = !!state.errorCode && PLAN_LIMIT_CODES.has(state.errorCode);
  const isRateLimit = state.errorCode === 'RATE_LIMIT_EXCEEDED';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation')
    : state.errorCode === 'NOT_IMPLEMENTED' ? t('shell.error_not_implemented')
    : t('shell.error_unknown');
  const limitTitle = state.errorCode === 'PAYLOAD_TOO_LARGE'
    ? payloadTooLargeTitle
    : state.errorCode === 'QUOTA_EXCEEDED'
      ? t('shell.limit_quota_title', { plan: planName, defaultValue: "You've used up your {{plan}} plan AI runs" })
      : t('shell.limit_rate_title', { defaultValue: "You're going a little fast" });
  const limitBody = isRateLimit
    ? t('shell.limit_body_rate', { plan: planName, defaultValue: 'You\'re sending requests very quickly. Wait a few seconds and try again — or upgrade for higher limits.' })
    : state.errorCode === 'PAYLOAD_TOO_LARGE'
      ? payloadTooLargeBody
      : t('shell.limit_body', { plan: planName, defaultValue: 'The {{plan}} plan has a smaller limit. Upgrade to Pro for longer inputs, more daily AI runs, and priority models.' });

  return (
    <>
      {state.status === 'error' ? (
        isPlanLimit ? (
          <Alert
            data-testid={`${testidPrefix}-limit`}
            className="border-primary/40 bg-primary/5 text-foreground [&>svg]:text-primary"
          >
            <Rocket className="h-4 w-4" />
            <AlertTitle>{limitTitle}</AlertTitle>
            <AlertDescription className="space-y-3">
              <p className="text-muted-foreground">{limitBody}</p>
              <Button asChild size="sm" className="gap-1.5">
                <Link to="/pricing">
                  <Rocket className="h-3.5 w-3.5" />
                  {isRateLimit
                    ? t('shell.limit_view_plans', { defaultValue: 'See plans & pricing' })
                    : t('shell.limit_upgrade_cta', { defaultValue: 'Upgrade plan' })}
                </Link>
              </Button>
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
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.text !== null ? (
            <>
              <pre data-testid={`${testidPrefix}-output`} className="max-h-[40rem] overflow-auto whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 text-sm">{state.text}</pre>
              {state.truncated ? (
                <Alert
                  data-testid={`${testidPrefix}-truncated`}
                  className="border-amber-500/40 bg-amber-500/5 text-foreground [&>svg]:text-amber-600 dark:[&>svg]:text-amber-500"
                >
                  <Rocket className="h-4 w-4" />
                  <AlertTitle>
                    {t('shell.truncated_title', { plan: planName, defaultValue: 'Response shortened to fit the {{plan}} plan' })}
                  </AlertTitle>
                  <AlertDescription className="space-y-2">
                    <p className="text-muted-foreground">
                      {t('shell.truncated_body', {
                        defaultValue:
                          "This answer hit your plan's output limit and was cut off. Upgrade to Pro for longer, complete responses.",
                      })}
                    </p>
                    <Button asChild size="sm" className="gap-1.5">
                      <Link to="/pricing">
                        <Rocket className="h-3.5 w-3.5" />
                        {t('shell.truncated_upgrade', { defaultValue: 'Upgrade for longer output' })}
                      </Link>
                    </Button>
                  </AlertDescription>
                </Alert>
              ) : null}
              {state.incomplete ? (
                <Alert
                  variant="destructive"
                  data-testid={`${testidPrefix}-incomplete`}
                  className="mt-2"
                >
                  <AlertDescription>
                    {t(`shell.incomplete.${state.incomplete_reason ?? 'OUTPUT_INCOMPLETE'}`, {
                      defaultValue:
                        state.incomplete_reason === 'OUTPUT_TRUNCATED'
                          ? 'This output was cut off. Try again, or upgrade for longer output.'
                          : 'This output may be incomplete. Try running it again.',
                    })}
                  </AlertDescription>
                </Alert>
              ) : null}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" onClick={copy} data-testid={`${testidPrefix}-copy`} className="gap-2">
                    <Copy className="h-4 w-4" />{t('shell.copy_output')}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={onRegenerate}
                    disabled={!canRun}
                    data-testid={`${testidPrefix}-regenerate`}
                    className="gap-2"
                  >
                    <RefreshCw className={cn('h-4 w-4', isRunning && 'animate-spin')} />
                    {t('shell.regenerate', { defaultValue: 'Regenerate' })}
                  </Button>
                </div>
                <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                  {/* Model name intentionally NOT surfaced to users (IP / provider abstraction). */}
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
    </>
  );
}
