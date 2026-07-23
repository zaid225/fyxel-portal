// Shared shell for AI VISION tools (image → text).
//
// Mirror of `AiPromptShell` (text → text) with an IMAGE input instead of a
// textarea. The picked file is converted to a base64 data URL and sent to the
// backend as `inputs.image`; the textual output (alt text / caption) is
// rendered like AiPromptShell's output (pre + Copy + Regenerate + truncated
// nudge + token chip — model name intentionally NOT shown).
//
// Layout:
//   ┌─ Input card ─────────────────────────────────────────────┐
//   │ ImageInput (file pick / drag-drop / preview)             │
//   │ [optional knobs slot — page-specific Select/Input]       │
//   │ Run button                                               │
//   └──────────────────────────────────────────────────────────┘
//   ┌─ Output card ────────────────────────────────────────────┐
//   │ pre + Copy + Regenerate + truncated nudge + tokens chip  │
//   └──────────────────────────────────────────────────────────┘

import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Copy, Download, Sparkles, Rocket, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ImageInput, AI_VISION_MAX_IMAGE_BYTES } from '@/components/tools/ImageInput';
import { aiRunner } from '@/lib/runners/ai-runner';
import { recordToolRun } from '@/lib/sharing/share-snapshot';
import { usePlan } from '@/hooks/usePlan';
import { cn } from '@/lib/utils';
import { QuotaUpsellActions } from './QuotaUpsellActions';

/** Backend plan-economics rejection codes that should render the upsell. */
const PLAN_LIMIT_CODES = new Set(['PAYLOAD_TOO_LARGE', 'QUOTA_EXCEEDED', 'RATE_LIMIT_EXCEEDED']);

export interface AiImageShellProps {
  toolId: string;
  toolFullSlug: string;
  /** Label rendered above the image picker. */
  inputLabel: string;
  /** Optional helper copy under the image picker. */
  inputHelp?: string;
  /** Additional inputs to pass to the runner alongside `image`. */
  extraInputs?: Record<string, unknown>;
  /** Page-specific control row rendered between the picker and Run. */
  knobs?: ReactNode;
  /** key under outputs that holds the generated text (default 'text'). */
  outputKey?: string;
  /** Max image size in bytes (forwarded to ImageInput; default 8 MB). */
  maxBytes?: number;
  testidPrefix: string;
  /**
   * When set, a Download button appears in the output action row that saves
   * `outputs.text` as a file with this filename. Strips leading ```html / ```
   * fences before saving. Omit (default) for all tools that do NOT need it —
   * this keeps the default output rendering for every other image tool unchanged.
   */
  downloadCodeAs?: string;
}

interface RunState {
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
const INITIAL: RunState = {
  status: 'idle', text: null, tokensIn: null, tokensOut: null,
  truncated: false, incomplete: false, incomplete_reason: undefined,
  errorCode: null, errorMessage: null, durationMs: null,
};

function downloadCode(text: string, filename: string) {
  const stripped = text.replace(/^```[a-zA-Z]*\n?/, '').replace(/\n?```\s*$/, '');
  const blob = new Blob([stripped], { type: 'text/html' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function AiImageShell({
  toolId, toolFullSlug, inputLabel, inputHelp, extraInputs = {},
  knobs, outputKey = 'text', maxBytes = AI_VISION_MAX_IMAGE_BYTES, testidPrefix, downloadCodeAs,
}: AiImageShellProps) {
  const { t } = useTranslation('tools');
  const { name: planName } = usePlan();
  // `image` is a base64 data URL (`data:image/png;base64,...`) once a file is
  // picked, or '' when empty. ImageInput owns the FileReader.readAsDataURL.
  const [image, setImage] = useState('');
  const [state, setState] = useState<RunState>(INITIAL);

  async function run() {
    if (!image) return;
    setState({ ...INITIAL, status: 'running' });
    const result = await aiRunner.run({
      toolId, toolSlug: toolFullSlug,
      inputs: { image, ...extraInputs },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      setState({
        status: 'success',
        text: typeof o[outputKey] === 'string' ? o[outputKey] as string : JSON.stringify(o, null, 2),
        tokensIn: typeof o.tokens_in === 'number' ? o.tokens_in : null,
        tokensOut: typeof o.tokens_out === 'number' ? o.tokens_out : null,
        truncated: o.truncated === true,
        incomplete: o.incomplete === true,
        incomplete_reason: typeof o.incomplete_reason === 'string' ? o.incomplete_reason : undefined,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
      // Capture the run so "Share this tool" mints a non-blank share. The
      // heavy base64 image input is stripped by sanitizeSnapshot at share time.
      recordToolRun(toolFullSlug, { inputSnapshot: { image, ...extraInputs }, outputSnapshot: o });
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
  const isPlanLimit = !!state.errorCode && PLAN_LIMIT_CODES.has(state.errorCode);
  const isRateLimit = state.errorCode === 'RATE_LIMIT_EXCEEDED';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation')
    : state.errorCode === 'NOT_IMPLEMENTED' ? t('shell.error_not_implemented')
    : t('shell.error_unknown');
  const limitTitle = state.errorCode === 'PAYLOAD_TOO_LARGE'
    ? t('shell.limit_image_payload_title', { plan: planName, defaultValue: 'Your image is a bit too large for the {plan} plan' })
    : state.errorCode === 'QUOTA_EXCEEDED'
      ? t('shell.limit_quota_title', { plan: planName, defaultValue: "You've used up your {plan} plan AI runs" })
      : t('shell.limit_rate_title', { defaultValue: "You're going a little fast" });
  const limitBody = isRateLimit
    ? t('shell.limit_body_rate', { plan: planName, defaultValue: 'You\'re sending requests very quickly. Wait a few seconds and try again — or upgrade for higher limits.' })
    : state.errorCode === 'PAYLOAD_TOO_LARGE'
      ? t('shell.limit_image_body', { plan: planName, defaultValue: 'The {plan} plan accepts smaller images. Upgrade to Pro for larger uploads, more daily AI runs, and priority models.' })
      : t('shell.limit_body', { plan: planName, defaultValue: 'The {plan} plan has a smaller limit. Upgrade to Pro for longer inputs, more daily AI runs, and priority models.' });

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <ImageInput
            value={image}
            onChange={setImage}
            label={inputLabel}
            testidPrefix={`${testidPrefix}-image`}
            maxBytes={maxBytes}
          />
          {inputHelp ? <p className="text-xs text-muted-foreground">{inputHelp}</p> : null}
          {knobs}
          <Button onClick={run} disabled={!image || isRunning} size="lg" className="gap-2" data-testid={`${testidPrefix}-run`}>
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
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" onClick={copy} data-testid={`${testidPrefix}-copy`} className="gap-2">
                    <Copy className="h-4 w-4" />{t('shell.copy_output')}
                  </Button>
                  {downloadCodeAs && state.text ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => downloadCode(state.text!, downloadCodeAs)}
                      data-testid={`${testidPrefix}-download`}
                      className="gap-2"
                    >
                      <Download className="h-4 w-4" />
                      {t('shell.download_code', { defaultValue: 'Download .html' })}
                    </Button>
                  ) : null}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={run}
                    disabled={!image || isRunning}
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
    </div>
  );
}
