// Shared shell for AI tools.
//
// Layout:
//   ┌─ Input card ─────────────────────────────────────────────┐
//   │ Textarea (`text` input)                                  │
//   │ [optional knobs slot — page-specific Select/Input]       │
//   │ Run button                                                │
//   └──────────────────────────────────────────────────────────┘
//   ┌─ Output card ────────────────────────────────────────────┐
//   │ pre + Copy + model_used chip + tokens chip + duration    │
//   └──────────────────────────────────────────────────────────┘

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Copy, Sparkles, Rocket, RefreshCw, Wand2, Shuffle, HelpCircle, X } from 'lucide-react';
import { toast } from 'sonner';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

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
import { makeTextSchema, TEXT_TOOL_MAX } from '@/lib/schemas/tool-input';
import { ToolInputFooter } from './ToolInputFooter';
import { QuotaUpsellActions } from './QuotaUpsellActions';

/** Backend plan-economics rejection codes that should render the upsell. */
const PLAN_LIMIT_CODES = new Set(['PAYLOAD_TOO_LARGE', 'QUOTA_EXCEEDED', 'RATE_LIMIT_EXCEEDED']);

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
  /** Optional validation overrides for the input text field. `max` defaults
   *  to `TEXT_TOOL_MAX` (20000); `requireLetters` defaults to false — many
   *  prompts are legitimately symbol/number-heavy (regex, SQL, …). */
  validation?: { max?: number; requireLetters?: boolean };
  /** When set, shows a live character-count chip per output option against this
   *  platform hard cap (e.g. Instagram bio 150, X bio 160, YouTube title 100).
   *  Numbered-list outputs are counted per option; a single block is counted
   *  whole. Purely informational — the prompt already targets the cap; the chip
   *  lets the user TRUST the fit at a glance and reruns if an option runs over. */
  charLimit?: number;
}

/**
 * Split a generated block into countable options + their code-point lengths.
 * A numbered list ("1. …", "2) …") with ≥2 items is counted per option (the
 * number prefix stripped); anything else is one whole-block count. Uses
 * Array.from so astral chars (emoji) count as ~1, closer to platform counting
 * than String.length's UTF-16 units.
 */
export function computeOptionCharCounts(
  text: string,
): Array<{ preview: string; count: number }> {
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const numbered = lines.filter((l) => /^\d+[.)]\s/.test(l));
  const items =
    numbered.length >= 2
      ? numbered.map((l) => l.replace(/^\d+[.)]\s*/, '').trim())
      : [text.trim()];
  return items.map((s) => ({ preview: s, count: Array.from(s).length }));
}

interface PromptFormData {
  text: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  text: string | null;
  modelUsed: string | null;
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
const INITIAL: RunState = {
  status: 'idle', text: null, modelUsed: null, tokensIn: null, tokensOut: null,
  truncated: false, incomplete: false, incomplete_reason: undefined,
  errorCode: null, errorMessage: null, durationMs: null,
};

export function AiPromptShell({
  toolId, toolFullSlug, inputLabel, inputPlaceholder, inputHelp,
  inputRows = 8, defaultInput = '', extraInputs = {},
  knobs, outputKey = 'text', testidPrefix, validation, charLimit,
}: AiPromptShellProps) {
  const { t } = useTranslation('tools');
  const { name: planName, planKey, isLoaded: planLoaded } = usePlan();

  // RHF + Zod own the free-text `text` field so empty/whitespace-only input
  // is blocked client-side (mirrors the humanizer's controlled-RHF wiring).
  // The textarea is a native uncontrolled-by-RHF element (rendered here, not
  // via `{...register()}`), so the field is driven in controlled-input mode:
  // register once on mount, then read/write via `watch()` / `setValue()`.
  const maxLen = validation?.max ?? TEXT_TOOL_MAX;
  const requireLetters = validation?.requireLetters ?? false;
  const schema = useMemo(
    () => z.object({ text: makeTextSchema({ max: maxLen, requireLetters }) }),
    [maxLen, requireLetters],
  );
  const form = useForm<PromptFormData>({
    resolver: zodResolver(schema),
    mode: 'onChange',
    defaultValues: { text: defaultInput },
  });
  const { register, setValue, watch, formState, getValues } = form;
  const { errors, isValid } = formState; // read at top level so the proxy subscribes (RHF docs)

  useEffect(() => {
    register('text');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [register]);

  const text = watch('text');
  const setText = useCallback(
    (v: string) => setValue('text', v, { shouldValidate: true, shouldDirty: true }),
    [setValue],
  );

  const [state, setState] = useState<RunState>(INITIAL);
  const [explanation, setExplanation] = useState<string | null>(null);

  // History "Restore": the per-tool history panel (a sibling) broadcasts a past
  // run's inputs; we re-populate the textarea from `input.text`. Stable handler
  // so the subscription doesn't churn each render. Routes through `setText` so
  // a restored draft re-validates immediately.
  useToolRestore(
    toolFullSlug,
    useCallback((input: Record<string, unknown>) => {
      if (typeof input.text === 'string') setText(input.text);
    }, [setText]),
  );

  async function run() {
    if (!isValid) return;
    const submitText = schema.parse(getValues()).text;
    setExplanation(null);
    setState({ ...INITIAL, status: 'running' });
    const result = await aiRunner.run({
      toolId, toolSlug: toolFullSlug,
      inputs: { text: submitText, ...extraInputs },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      setState({
        status: 'success',
        text: typeof o[outputKey] === 'string' ? o[outputKey] as string : JSON.stringify(o, null, 2),
        modelUsed: typeof o.model_used === 'string' ? o.model_used as string : null,
        tokensIn: typeof o.tokens_in === 'number' ? o.tokens_in : null,
        tokensOut: typeof o.tokens_out === 'number' ? o.tokens_out : null,
        truncated: o.truncated === true,
        incomplete: o.incomplete === true,
        incomplete_reason: typeof o.incomplete_reason === 'string' ? o.incomplete_reason : undefined,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
      // Capture the run so "Share this tool" mints a non-blank share.
      recordToolRun(toolFullSlug, { inputSnapshot: { text: submitText, ...extraInputs }, outputSnapshot: o });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  async function copy() {
    if (!state.text) return;
    try { await navigator.clipboard.writeText(state.text); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }

  const [actionRunning, setActionRunning] = useState(false);

  async function runOutputAction(actionToolId: string, extraActionInputs?: Record<string, unknown>) {
    // Guard: only run when there is output text and nothing is already in flight.
    if (!state.text || state.status === 'running' || actionRunning) return;
    setExplanation(null);
    setActionRunning(true);
    const result = await aiRunner.run({
      toolId: actionToolId,
      toolSlug: toolFullSlug,
      inputs: { text: state.text, ...extraActionInputs },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      setState((prev) => ({
        ...prev,
        status: 'success',
        text: typeof o[outputKey] === 'string' ? o[outputKey] as string : JSON.stringify(o, null, 2),
        modelUsed: typeof o.model_used === 'string' ? o.model_used as string : null,
        tokensIn: typeof o.tokens_in === 'number' ? o.tokens_in : null,
        tokensOut: typeof o.tokens_out === 'number' ? o.tokens_out : null,
        truncated: o.truncated === true,
        incomplete: o.incomplete === true,
        incomplete_reason: typeof o.incomplete_reason === 'string' ? o.incomplete_reason : undefined,
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      }));
    } else {
      setState((prev) => ({
        ...prev,
        status: 'error',
        errorCode: result.errorCode,
        errorMessage: result.errorMessage,
        durationMs: result.durationMs,
      }));
    }
    setActionRunning(false);
  }

  async function explainOutput() {
    // Guard: only when there is output text and nothing is already in flight.
    if (!state.text || state.status === 'running' || actionRunning) return;
    setActionRunning(true);
    try {
      const result = await aiRunner.run({
        toolId: 'ai.explain',
        toolSlug: toolFullSlug,
        inputs: { text: state.text },
      });
      if (result.ok) {
        const o = result.outputs as Record<string, unknown>;
        setExplanation(typeof o.text === 'string' ? o.text : JSON.stringify(o, null, 2));
      } else {
        toast.error(result.errorMessage ?? t('shell.error_unknown'));
      }
    } finally {
      setActionRunning(false);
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

  // Soft input-length awareness (proactive — the backend's PAYLOAD_TOO_LARGE is
  // the authoritative cap). Approximate per-plan input budgets in characters
  // (~4 chars/token). Anonymous resolves to 'Free'.
  // Keyed by plan SLUG (not display name). Unknown slug / not-yet-loaded →
  // most generous cap so a paid tier never sees a false free-tier nudge.
  const INPUT_SOFT_CHARS: Record<string, number> = { free: 9000, starter: 16000, pro: 24000, pro_plus: 32000, team: 32000 };
  const softLimit = INPUT_SOFT_CHARS[planKey] ?? 32000;
  const inputLong = planLoaded && text.length > softLimit;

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
            <ToolInputFooter
              value={text}
              max={maxLen}
              errorKey={errors.text?.message}
              softLimit={planLoaded ? softLimit : undefined}
              testidPrefix={testidPrefix}
            />
            {inputLong ? (
              <p className="text-xs text-amber-600 dark:text-amber-500">
                {t('shell.input_long_hint', {
                  plan: planName,
                  defaultValue: "That's a long input — on the {plan} plan it may be shortened. Upgrade for larger inputs.",
                })}{' '}
                <Link to="/pricing" className="font-medium text-primary underline-offset-4 hover:underline">
                  {t('shell.limit_upgrade_cta', { defaultValue: 'Upgrade plan' })}
                </Link>
              </p>
            ) : null}
          </div>
          {knobs}
          <Button onClick={run} disabled={!isValid || isRunning} size="lg" className="gap-2" data-testid={`${testidPrefix}-run`}>
            <Sparkles className="h-4 w-4" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
          </Button>
        </CardContent>
      </Card>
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
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.text !== null ? (
            <>
              <pre data-testid={`${testidPrefix}-output`} className="max-h-[40rem] overflow-auto whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 text-sm">{state.text}</pre>
              {charLimit && state.text ? (
                <div
                  data-testid={`${testidPrefix}-charcounts`}
                  className="flex flex-col gap-1"
                  aria-label={t('shell.char_count_aria', {
                    limit: charLimit,
                    defaultValue: 'Character counts against the {limit}-character limit',
                  })}
                >
                  {computeOptionCharCounts(state.text).map((opt, i, arr) => {
                    const over = opt.count > charLimit;
                    return (
                      <div
                        key={i}
                        data-testid={`${testidPrefix}-charcount-${i}`}
                        className={`flex items-center justify-between gap-3 text-xs ${over ? 'text-destructive' : 'text-muted-foreground'}`}
                      >
                        <span className="truncate">
                          {arr.length > 1 ? `#${i + 1} · ` : ''}
                          {opt.preview.length > 48 ? `${opt.preview.slice(0, 48)}…` : opt.preview}
                        </span>
                        <span className="shrink-0 tabular-nums" aria-hidden="true">
                          {opt.count}/{charLimit} {over ? '⚠' : '✓'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : null}
              {state.truncated ? (
                <Alert
                  data-testid={`${testidPrefix}-truncated`}
                  className="border-amber-500/40 bg-amber-500/5 text-foreground [&>svg]:text-amber-600 dark:[&>svg]:text-amber-500"
                >
                  <Rocket className="h-4 w-4" />
                  <AlertTitle>
                    {t('shell.truncated_title', { plan: planName, defaultValue: 'Response shortened to fit the {plan} plan' })}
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
              {explanation !== null ? (
                <div className="rounded-md border border-muted bg-muted/20 p-3 text-sm" data-testid={`${testidPrefix}-explanation`}>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <span className="font-medium text-muted-foreground">
                      {t('shell.explanation_heading', { defaultValue: 'Explanation' })}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setExplanation(null)}
                      className="h-6 w-6 p-0 text-muted-foreground hover:text-foreground"
                      aria-label={t('shell.dismiss_explanation', { defaultValue: 'Dismiss explanation' })}
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                  <p className="whitespace-pre-wrap break-words text-muted-foreground">{explanation}</p>
                </div>
              ) : null}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" onClick={copy} data-testid={`${testidPrefix}-copy`} className="gap-2">
                    <Copy className="h-4 w-4" />{t('shell.copy_output')}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={run}
                    disabled={!isValid || isRunning || actionRunning}
                    data-testid={`${testidPrefix}-regenerate`}
                    className="gap-2"
                  >
                    <RefreshCw className={cn('h-4 w-4', isRunning && 'animate-spin')} />
                    {t('shell.regenerate', { defaultValue: 'Regenerate' })}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => runOutputAction('ai.content_improver')}
                    disabled={isRunning || actionRunning}
                    data-testid={`${testidPrefix}-improve`}
                    className="gap-2"
                  >
                    <Wand2 className={cn('h-4 w-4', actionRunning && 'animate-pulse')} />
                    {t('shell.improve_output', { defaultValue: 'Improve' })}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => runOutputAction('ai.text_rewriter', { tone: 'neutral' })}
                    disabled={isRunning || actionRunning}
                    data-testid={`${testidPrefix}-create-variant`}
                    className="gap-2"
                  >
                    <Shuffle className={cn('h-4 w-4', actionRunning && 'animate-pulse')} />
                    {t('shell.create_variant', { defaultValue: 'Create variant' })}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={explainOutput}
                    disabled={isRunning || actionRunning}
                    data-testid={`${testidPrefix}-explain`}
                    className="gap-2"
                  >
                    <HelpCircle className={cn('h-4 w-4', actionRunning && 'animate-pulse')} />
                    {t('shell.explain_output', { defaultValue: 'Explain' })}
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
    </div>
  );
}
