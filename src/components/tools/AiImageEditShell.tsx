// Shared shell for AI IMAGE-EDITING tools (image IN → edited image OUT).
//
// Combines the two existing AI shells:
//   - INPUT  from `AiImageShell`  — an `ImageInput` (file pick / drag-drop /
//     preview) that yields a base64 data URL sent to the backend as
//     `inputs.image`. Optionally a single instruction `Textarea`
//     (`inputs.text`) is shown when `showInstruction` is true — used by
//     object-remover ("What should we remove?"). bg-remover and
//     watermark-remove need no extra input.
//   - OUTPUT from `AiImageGenShell` — the backend returns `outputs.image_url`
//     as a `data:image/…;base64,…` data URL, rendered in an <img> with a
//     Download anchor (the data URL is directly downloadable, no fetch) and a
//     Regenerate button. Editing takes several seconds, so the running state
//     shows a spinner. The error / plan-upsell UI (same PLAN_LIMIT_CODES, same
//     upgrade nudge) is shared verbatim with the sibling shells.
//
// A before/after pairing (source vs result) is shown side-by-side once a
// result is ready so the user can judge the edit at a glance.
//
// Model name is intentionally NOT surfaced (IP / provider abstraction) — same
// rule as the other AI shells.
//
// Layout:
//   ┌─ Input card ─────────────────────────────────────────────┐
//   │ ImageInput (source image → data URL)                     │
//   │ [optional instruction Textarea — showInstruction]        │
//   │ Edit button                                              │
//   └──────────────────────────────────────────────────────────┘
//   ┌─ Output card ────────────────────────────────────────────┐
//   │ running → spinner                                        │
//   │ success → before/after <img>s + Download + Regenerate    │
//   │ error   → plan upsell OR destructive alert (shared)      │
//   └──────────────────────────────────────────────────────────┘

import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Sparkles, Rocket, RefreshCw, Download, ImageIcon, Loader2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ImageInput, AI_VISION_MAX_IMAGE_BYTES } from '@/components/tools/ImageInput';
import { aiRunner } from '@/lib/runners/ai-runner';
import { recordToolRun } from '@/lib/sharing/share-snapshot';
import { useToolRestore } from '@/hooks/useToolRestore';
import { usePlan } from '@/hooks/usePlan';
import { cn } from '@/lib/utils';
import { QuotaUpsellActions } from './QuotaUpsellActions';

/** Backend plan-economics rejection codes that should render the upsell. */
const PLAN_LIMIT_CODES = new Set(['PAYLOAD_TOO_LARGE', 'QUOTA_EXCEEDED', 'RATE_LIMIT_EXCEEDED']);

export interface AiImageEditShellProps {
  toolId: string;
  toolFullSlug: string;
  /** Label rendered above the source-image picker. */
  inputLabel: string;
  /** Optional helper copy under the image picker. */
  inputHelp?: string;
  /** Show the instruction Textarea (`inputs.text`) — e.g. object-remover. */
  showInstruction?: boolean;
  /** Label above the instruction Textarea (only when `showInstruction`). */
  instructionLabel?: string;
  instructionPlaceholder?: string;
  instructionHelp?: string;
  instructionRows?: number;
  /** Additional inputs passed to the runner alongside `image`/`text`. */
  extraInputs?: Record<string, unknown>;
  /** Aspect-ratio class for the output frames (e.g. 'aspect-video'). */
  previewAspectClass?: string;
  /** Filename stem for the downloaded PNG (no extension). */
  downloadName?: string;
  /** Max image size in bytes (forwarded to ImageInput; default 8 MB). */
  maxBytes?: number;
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

export function AiImageEditShell({
  toolId, toolFullSlug, inputLabel, inputHelp,
  showInstruction = false, instructionLabel, instructionPlaceholder, instructionHelp, instructionRows = 3,
  extraInputs = {}, previewAspectClass = 'aspect-square',
  downloadName = 'fyxel-image', maxBytes = AI_VISION_MAX_IMAGE_BYTES, testidPrefix,
}: AiImageEditShellProps) {
  const { t } = useTranslation('tools');
  const { name: planName } = usePlan();
  // `image` is a base64 data URL once a file is picked, or '' when empty.
  // ImageInput owns the FileReader.readAsDataURL.
  const [image, setImage] = useState('');
  const [instruction, setInstruction] = useState('');
  const [state, setState] = useState<RunState>(INITIAL);

  // History "Restore": the source image is binary (history stores it as an
  // omitted-field descriptor) and is never fabricated back — only the
  // instruction text (`input.text`) is restorable. setInstruction is a
  // stable useState setter, so the handler can be dep-free.
  useToolRestore(
    toolFullSlug,
    useCallback((input: Record<string, unknown>) => {
      if (typeof input.text === 'string') setInstruction(input.text);
    }, []),
  );

  // object-remover needs an instruction; the other tools run on image alone.
  const instructionRequired = showInstruction;
  const canRun = !!image && (!instructionRequired || instruction.trim().length > 0);

  async function run() {
    if (!canRun) return;
    setState({ ...INITIAL, status: 'running' });
    const trimmed = instruction.trim();
    const result = await aiRunner.run({
      toolId, toolSlug: toolFullSlug,
      inputs: {
        image,
        ...(showInstruction && trimmed ? { text: trimmed } : {}),
        ...extraInputs,
      },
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
        // Capture the run so "Share this tool" mints a non-blank share —
        // parity with the sibling AI shells (AiImageShell etc.). The image
        // data URL is stripped to a descriptor at share time by sanitizeSnapshot.
        recordToolRun(toolFullSlug, {
          inputSnapshot: { image, ...(showInstruction && trimmed ? { text: trimmed } : {}), ...extraInputs },
          outputSnapshot: o,
        });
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
      ? t('shell.error_model_unavailable', { defaultValue: 'Image editing is temporarily unavailable. Please try again in a moment.' })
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
      : t('shell.limit_body', { plan: planName, defaultValue: 'The {plan} plan has a smaller limit. Upgrade to Pro for more daily AI runs and priority models.' });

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
          {showInstruction ? (
            <div className="space-y-2">
              <Label htmlFor={`${testidPrefix}-instruction`}>
                {instructionLabel ?? t('shell.edit_instruction_label', { defaultValue: 'What should we remove?' })}
              </Label>
              <Textarea
                id={`${testidPrefix}-instruction`}
                data-testid={`${testidPrefix}-instruction`}
                rows={instructionRows}
                value={instruction}
                onChange={(e) => setInstruction(e.target.value)}
                placeholder={instructionPlaceholder}
                className="resize-y"
              />
              {instructionHelp ? <p className="text-xs text-muted-foreground">{instructionHelp}</p> : null}
            </div>
          ) : null}
          <Button onClick={run} disabled={!canRun || isRunning} size="lg" className="gap-2" data-testid={`${testidPrefix}-run`}>
            {isRunning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {isRunning
              ? t('shell.editing', { defaultValue: 'Editing your image…' })
              : t('shell.edit_cta', { defaultValue: 'Edit image' })}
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
              <p className="text-sm text-muted-foreground">{t('shell.editing', { defaultValue: 'Editing your image…' })}</p>
            </div>
          ) : state.status === 'success' && state.imageUrl ? (
            <>
              {/* Before / after — lets the user judge the edit at a glance. */}
              <div className="grid gap-3 sm:grid-cols-2">
                <figure className="space-y-1.5">
                  <figcaption className="text-xs font-medium text-muted-foreground">
                    {t('shell.before_label', { defaultValue: 'Before' })}
                  </figcaption>
                  <div className={cn('overflow-hidden rounded-md border bg-muted/20', previewAspectClass)}>
                    <img
                      src={image}
                      alt={t('shell.source_image_alt', { defaultValue: 'Your source image' })}
                      data-testid={`${testidPrefix}-source`}
                      className="h-full w-full object-contain"
                    />
                  </div>
                </figure>
                <figure className="space-y-1.5">
                  <figcaption className="text-xs font-medium text-muted-foreground">
                    {t('shell.after_label', { defaultValue: 'After' })}
                  </figcaption>
                  <div className={cn('overflow-hidden rounded-md border bg-muted/20', previewAspectClass)}>
                    <img
                      src={state.imageUrl}
                      alt={t('shell.edited_image_alt', { defaultValue: 'Your edited image' })}
                      data-testid={`${testidPrefix}-output`}
                      className="h-full w-full object-contain"
                    />
                  </div>
                </figure>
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
                    disabled={!canRun || isRunning}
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
                {t('shell.edited_output_placeholder', { defaultValue: 'Your edited image will appear here.' })}
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
