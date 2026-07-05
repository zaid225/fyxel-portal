// Shared shell for AI IMAGE-GENERATION tools (text prompt → generated image).
//
// Sibling of `AiPromptShell` (text → text) and `AiImageShell` (image → text).
// Here the input is a prompt Textarea (`inputs.text`) plus an optional knobs
// slot (e.g. a style / aspect Select feeding `extraInputs`); the OUTPUT is an
// IMAGE — the backend returns `outputs.image_url` as a `data:image/png;base64,…`
// data URL, which we render in an <img> with Download + Regenerate controls.
//
// The error / plan-upsell UI is shared verbatim with the text/image shells
// (same PLAN_LIMIT_CODES, same upgrade nudge). The success branch diverges:
// instead of a <pre> of text we show the image, a Download anchor (the data
// URL is directly downloadable — no extra fetch), and a Regenerate button.
// Image generation takes several seconds, so the running state shows a
// skeleton + spinner rather than a bare disabled button.
//
// Model name is intentionally NOT surfaced (IP / provider abstraction) — same
// rule as the other AI shells.
//
// Layout:
//   ┌─ Input card ─────────────────────────────────────────────┐
//   │ Textarea (`text` prompt)                                 │
//   │ [optional knobs slot — page-specific Select/Input]       │
//   │ Generate button                                          │
//   └──────────────────────────────────────────────────────────┘
//   ┌─ Output card ────────────────────────────────────────────┐
//   │ running → skeleton + spinner                             │
//   │ success → <img> + Download + Regenerate + token/duration │
//   │ error   → plan upsell OR destructive alert (shared)      │
//   └──────────────────────────────────────────────────────────┘

import { useCallback, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Sparkles, Rocket, RefreshCw, Download, ImageIcon, Loader2 } from 'lucide-react';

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

/** Backend plan-economics rejection codes that should render the upsell. */
const PLAN_LIMIT_CODES = new Set(['PAYLOAD_TOO_LARGE', 'QUOTA_EXCEEDED', 'RATE_LIMIT_EXCEEDED']);

export interface AiImageGenShellProps {
  toolId: string;
  toolFullSlug: string;
  /** Label above the prompt textarea. */
  promptLabel: string;
  promptPlaceholder?: string;
  promptHelp?: string;
  promptRows?: number;
  defaultPrompt?: string;
  /** Additional inputs passed to the runner alongside `text` (e.g. style/aspect). */
  extraInputs?: Record<string, unknown>;
  /** Page-specific control row rendered between the prompt and Generate. */
  knobs?: ReactNode;
  /** Aspect-ratio class for the output frame (e.g. 'aspect-video'). Defaults to 'aspect-video'. */
  previewAspectClass?: string;
  /** Filename stem for the downloaded PNG (no extension). Defaults to 'nexvert-image'. */
  downloadName?: string;
  testidPrefix: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  imageUrl: string | null;
  tokensIn: number | null;
  tokensOut: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = {
  status: 'idle', imageUrl: null, tokensIn: null, tokensOut: null,
  errorCode: null, errorMessage: null, durationMs: null,
};

export function AiImageGenShell({
  toolId, toolFullSlug, promptLabel, promptPlaceholder, promptHelp,
  promptRows = 4, defaultPrompt = '', extraInputs = {}, knobs,
  previewAspectClass = 'aspect-video', downloadName = 'nexvert-image', testidPrefix,
}: AiImageGenShellProps) {
  const { t } = useTranslation('tools');
  const { name: planName, planKey, isLoaded: planLoaded } = usePlan();
  const [text, setText] = useState(defaultPrompt);
  const [state, setState] = useState<RunState>(INITIAL);

  // History "Restore": re-populate the prompt from `input.text`. Stable
  // handler so the subscription doesn't churn each render.
  useToolRestore(
    toolFullSlug,
    useCallback((input: Record<string, unknown>) => {
      if (typeof input.text === 'string') setText(input.text);
    }, []),
  );

  async function run() {
    if (!text) return;
    setState({ ...INITIAL, status: 'running' });
    const result = await aiRunner.run({
      toolId, toolSlug: toolFullSlug,
      inputs: { text, ...extraInputs },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      const imageUrl = typeof o.image_url === 'string' ? o.image_url : null;
      if (imageUrl) {
        setState({
          status: 'success',
          imageUrl,
          tokensIn: typeof o.tokens_in === 'number' ? o.tokens_in : null,
          tokensOut: typeof o.tokens_out === 'number' ? o.tokens_out : null,
          errorCode: null, errorMessage: null, durationMs: result.durationMs,
        });
        // Capture the run so "Share this tool" mints a non-blank share.
        recordToolRun(toolFullSlug, { inputSnapshot: { text, ...extraInputs }, outputSnapshot: o });
      } else {
        // Success envelope without an image_url — surface as a generic error so
        // the user isn't left staring at an empty frame.
        setState({
          ...INITIAL, status: 'error', errorCode: 'NO_IMAGE',
          errorMessage: 'Backend returned no image_url', durationMs: result.durationMs,
        });
      }
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }

  const isRunning = state.status === 'running';
  const isPlanLimit = !!state.errorCode && PLAN_LIMIT_CODES.has(state.errorCode);
  const isRateLimit = state.errorCode === 'RATE_LIMIT_EXCEEDED';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation')
    : state.errorCode === 'NOT_IMPLEMENTED' ? t('shell.error_not_implemented')
    : state.errorCode === 'MODEL_UNAVAILABLE'
      ? t('shell.error_model_unavailable', { defaultValue: 'Image generation is temporarily unavailable. Please try again in a moment.' })
      : t('shell.error_unknown');
  const limitTitle = state.errorCode === 'PAYLOAD_TOO_LARGE'
    ? t('shell.limit_payload_title', { plan: planName, defaultValue: 'Your input is a bit too long for the {plan} plan' })
    : state.errorCode === 'QUOTA_EXCEEDED'
      ? t('shell.limit_quota_title', { plan: planName, defaultValue: "You've used up your {plan} plan AI runs" })
      : t('shell.limit_rate_title', { defaultValue: "You're going a little fast" });
  const limitBody = isRateLimit
    ? t('shell.limit_body_rate', { plan: planName, defaultValue: 'You\'re sending requests very quickly. Wait a few seconds and try again — or upgrade for higher limits.' })
    : t('shell.limit_body', { plan: planName, defaultValue: 'The {plan} plan has a smaller limit. Upgrade to Pro for more daily AI runs and priority models.' });

  // Soft input-length awareness (proactive — PAYLOAD_TOO_LARGE is authoritative).
  // Keyed by plan SLUG; unknown/not-loaded → most generous cap (paid-safe).
  const INPUT_SOFT_CHARS: Record<string, number> = { free: 2000, starter: 3000, pro: 4000, pro_plus: 6000, team: 6000 };
  const inputLong = planLoaded && text.length > (INPUT_SOFT_CHARS[planKey] ?? 6000);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor={`${testidPrefix}-text`}>{promptLabel}</Label>
            <Textarea id={`${testidPrefix}-text`} data-testid={`${testidPrefix}-text`} rows={promptRows}
              value={text} onChange={(e) => setText(e.target.value)} placeholder={promptPlaceholder}
              className="resize-y" />
            {promptHelp ? <p className="text-xs text-muted-foreground">{promptHelp}</p> : null}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
              <span
                data-testid={`${testidPrefix}-input-count`}
                className={cn('tabular-nums', inputLong ? 'text-amber-600 dark:text-amber-500' : 'text-muted-foreground')}
              >
                {t('shell.input_chars', { count: text.length.toLocaleString(), defaultValue: '{count} characters' })}
              </span>
              {inputLong ? (
                <span className="text-amber-600 dark:text-amber-500">
                  {t('shell.input_long_hint', {
                    plan: planName,
                    defaultValue: "That's a long prompt — on the {plan} plan it may be shortened. Upgrade for larger inputs.",
                  })}{' '}
                  <Link to="/pricing" className="font-medium text-primary underline-offset-4 hover:underline">
                    {t('shell.limit_upgrade_cta', { defaultValue: 'Upgrade plan' })}
                  </Link>
                </span>
              ) : null}
            </div>
          </div>
          {knobs}
          <Button onClick={run} disabled={!text || isRunning} size="lg" className="gap-2" data-testid={`${testidPrefix}-run`}>
            {isRunning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {isRunning
              ? t('shell.generating', { defaultValue: 'Generating your image…' })
              : t('shell.generate_cta', { defaultValue: 'Generate image' })}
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
          {isRunning ? (
            <div
              data-testid={`${testidPrefix}-generating`}
              className={cn(
                'flex w-full flex-col items-center justify-center gap-3 overflow-hidden rounded-md border bg-muted/30',
                previewAspectClass,
              )}
              role="status"
              aria-live="polite"
            >
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
              <p className="text-sm text-muted-foreground">{t('shell.generating', { defaultValue: 'Generating your image…' })}</p>
            </div>
          ) : state.status === 'success' && state.imageUrl ? (
            <>
              <div className={cn('overflow-hidden rounded-md border bg-muted/20', previewAspectClass)}>
                <img
                  src={state.imageUrl}
                  alt={t('shell.generated_image_alt', { defaultValue: 'AI-generated image from your prompt' })}
                  data-testid={`${testidPrefix}-output`}
                  className="h-full w-full object-contain"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  <Button asChild size="sm" className="gap-2" data-testid={`${testidPrefix}-download`}>
                    {/* The image_url is a base64 data URL — directly downloadable, no fetch needed. */}
                    <a href={state.imageUrl} download={`${downloadName}.png`}>
                      <Download className="h-4 w-4" />{t('shell.download_image', { defaultValue: 'Download' })}
                    </a>
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={run}
                    disabled={!text || isRunning}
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
            <div
              className={cn('flex w-full flex-col items-center justify-center gap-2 rounded-md border border-dashed bg-muted/20', previewAspectClass)}
              data-testid={`${testidPrefix}-placeholder`}
            >
              <ImageIcon className="h-8 w-8 text-muted-foreground/60" />
              <p className="px-4 text-center text-sm text-muted-foreground">
                {t('shell.image_output_placeholder', { defaultValue: 'Your generated image will appear here.' })}
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
