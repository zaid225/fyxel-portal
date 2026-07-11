// Dual-mode shell for AI tools that accept EITHER a text topic OR an image.
//
// Used by the three social tools whose backend handlers were taught to accept
// both `inputs.text` and `inputs.image`:
//   - social_media.universal_caption_generator
//   - social_media.ai_hashtag_generator
//   - social_media.youtube_description_generator
//
// A small mode toggle ("Topic" | "From image") switches the input card between
// a Textarea (text mode) and the shared ImageInput (image mode). On Run we send
// `inputs: { text, ...extraInputs }` in text mode or `inputs: { image,
// ...extraInputs }` in image mode — the page-specific knobs in `extraInputs`
// (e.g. the caption tool's `platform`, the hashtag tool's `count`) apply in
// BOTH modes.
//
// Everything below the input card (error / plan upsell / truncated nudge /
// output pre / Copy / Regenerate / token chip — model name intentionally NOT
// shown) is shared verbatim with the text- and image-only shells via
// `AiRunOutput`.
//
// Layout:
//   ┌─ Input card ─────────────────────────────────────────────┐
//   │ [ Topic | From image ]  ← mode toggle                     │
//   │ Textarea (text mode) OR ImageInput (image mode)          │
//   │ [optional knobs slot — page-specific Select/Input]       │
//   │ Run button                                               │
//   └──────────────────────────────────────────────────────────┘
//   ┌─ AiRunOutput (error + output cards) ─────────────────────┐

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ImageInput } from '@/components/tools/ImageInput';
import {
  AiRunOutput, INITIAL_RUN_STATE, runStateFromOutputs, type AiRunState,
} from '@/components/tools/AiRunOutput';
import { aiRunner } from '@/lib/runners/ai-runner';
import { recordToolRun } from '@/lib/sharing/share-snapshot';
import { useToolRestore } from '@/hooks/useToolRestore';
import { usePlan } from '@/hooks/usePlan';
import { makeTextSchema, TEXT_TOOL_MAX } from '@/lib/schemas/tool-input';
import { ToolInputFooter } from './ToolInputFooter';

type InputMode = 'text' | 'image';

interface TextFormData {
  text: string;
}

export interface AiTextOrImageShellProps {
  toolId: string;
  toolFullSlug: string;
  /** Label above the textarea (text mode). */
  textLabel: string;
  textPlaceholder?: string;
  textHelp?: string;
  textRows?: number;
  defaultText?: string;
  /** Label above the image picker (image mode). */
  imageLabel: string;
  imageHelp?: string;
  /** Max image size in bytes (forwarded to ImageInput; default 8 MB). */
  maxImageBytes?: number;
  /** Additional inputs passed to the runner in BOTH modes. */
  extraInputs?: Record<string, unknown>;
  /** Page-specific control row rendered between the input and Run. */
  knobs?: ReactNode;
  /** key under outputs that holds the generated text (default 'text'). */
  outputKey?: string;
  testidPrefix: string;
}

export function AiTextOrImageShell({
  toolId, toolFullSlug,
  textLabel, textPlaceholder, textHelp, textRows = 6, defaultText = '',
  imageLabel, imageHelp, maxImageBytes,
  extraInputs = {}, knobs, outputKey = 'text', testidPrefix,
}: AiTextOrImageShellProps) {
  const { t } = useTranslation('tools');
  const { name: planName, planKey, isLoaded: planLoaded } = usePlan();
  const [mode, setMode] = useState<InputMode>('text');

  // RHF + Zod own the free-text `text` field so empty/whitespace-only input
  // is blocked client-side in text mode (mirrors AiPromptShell / the
  // humanizer's controlled-RHF wiring). The textarea is rendered here (not
  // via `{...register()}`), so the field is driven in controlled-input mode:
  // register once on mount, then read/write via `watch()` / `setValue()`.
  const schema = useMemo(() => z.object({ text: makeTextSchema({ max: TEXT_TOOL_MAX }) }), []);
  const form = useForm<TextFormData>({
    resolver: zodResolver(schema),
    mode: 'onChange',
    defaultValues: { text: defaultText },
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

  // `image` is a base64 data URL once a file is picked, or '' when empty.
  const [image, setImage] = useState('');
  const [state, setState] = useState<AiRunState>(INITIAL_RUN_STATE);

  // History "Restore": only the TEXT side is restorable (an image input is
  // stored as an omitted-field descriptor, never fabricated back). Restoring
  // also flips the mode toggle so the repopulated textarea is visible, and
  // routes through `setText` so the restored draft re-validates immediately.
  useToolRestore(
    toolFullSlug,
    useCallback((input: Record<string, unknown>) => {
      if (typeof input.text === 'string') {
        setText(input.text);
        setMode('text');
      }
    }, [setText]),
  );

  const canRun = mode === 'text' ? isValid : image.length > 0;

  async function run() {
    if (!canRun) return;
    setState({ ...INITIAL_RUN_STATE, status: 'running' });
    const inputs = mode === 'text'
      ? { text: schema.parse(getValues()).text, ...extraInputs }
      : { image, ...extraInputs };
    const result = await aiRunner.run({ toolId, toolSlug: toolFullSlug, inputs });
    if (result.ok) {
      setState(runStateFromOutputs(result.outputs as Record<string, unknown>, outputKey, result.durationMs));
      // Capture the run so "Share this tool" mints a non-blank share. Heavy
      // base64 image inputs are stripped by sanitizeSnapshot at share time.
      recordToolRun(toolFullSlug, { inputSnapshot: inputs, outputSnapshot: result.outputs as Record<string, unknown> });
    } else {
      setState({
        ...INITIAL_RUN_STATE, status: 'error',
        errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs,
      });
    }
  }

  const isRunning = state.status === 'running';

  // Soft input-length awareness for TEXT mode (proactive — the backend's
  // PAYLOAD_TOO_LARGE is the authoritative cap). ~4 chars/token; anonymous
  // resolves to 'Free'.
  // Keyed by plan SLUG; unknown/not-loaded → most generous cap (paid-safe).
  const INPUT_SOFT_CHARS: Record<string, number> = { free: 9000, starter: 16000, pro: 24000, pro_plus: 32000, team: 32000 };
  const softLimit = INPUT_SOFT_CHARS[planKey] ?? 32000;
  const inputLong = planLoaded && text.length > softLimit;

  // PAYLOAD_TOO_LARGE upsell phrasing differs by what was actually too big.
  const payloadTooLargeTitle = mode === 'image'
    ? t('shell.limit_image_payload_title', { plan: planName, defaultValue: 'Your image is a bit too large for the {plan} plan' })
    : t('shell.limit_payload_title', { plan: planName, defaultValue: 'Your input is a bit too long for the {plan} plan' });
  const payloadTooLargeBody = mode === 'image'
    ? t('shell.limit_image_body', { plan: planName, defaultValue: 'The {plan} plan accepts smaller images. Upgrade to Pro for larger uploads, more daily AI runs, and priority models.' })
    : t('shell.limit_body', { plan: planName, defaultValue: 'The {plan} plan has a smaller limit. Upgrade to Pro for longer inputs, more daily AI runs, and priority models.' });

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {/* Mode toggle — switches the input control without clearing the
              other mode's value, so users can flip back and forth. */}
          <Tabs value={mode} onValueChange={(v) => setMode(v as InputMode)}>
            <TabsList data-testid={`${testidPrefix}-mode`}>
              <TabsTrigger value="text" data-testid={`${testidPrefix}-mode-text`}>
                {t('shell.mode_text', { defaultValue: 'Topic' })}
              </TabsTrigger>
              <TabsTrigger value="image" data-testid={`${testidPrefix}-mode-image`}>
                {t('shell.mode_image', { defaultValue: 'From image' })}
              </TabsTrigger>
            </TabsList>
          </Tabs>

          {mode === 'text' ? (
            <div className="space-y-2">
              <Label htmlFor={`${testidPrefix}-text`}>{textLabel}</Label>
              <Textarea id={`${testidPrefix}-text`} data-testid={`${testidPrefix}-text`} rows={textRows}
                value={text} onChange={(e) => setText(e.target.value)} placeholder={textPlaceholder}
                className="resize-y" spellCheck={false} />
              {textHelp ? <p className="text-xs text-muted-foreground">{textHelp}</p> : null}
              <ToolInputFooter
                value={text}
                max={TEXT_TOOL_MAX}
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
          ) : (
            <>
              <ImageInput
                value={image}
                onChange={setImage}
                label={imageLabel}
                testidPrefix={`${testidPrefix}-image`}
                maxBytes={maxImageBytes}
              />
              {imageHelp ? <p className="text-xs text-muted-foreground">{imageHelp}</p> : null}
            </>
          )}

          {knobs}
          <Button onClick={run} disabled={!canRun || isRunning} size="lg" className="gap-2" data-testid={`${testidPrefix}-run`}>
            <Sparkles className="h-4 w-4" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
          </Button>
        </CardContent>
      </Card>
      <AiRunOutput
        state={state}
        canRun={canRun && !isRunning}
        onRegenerate={run}
        payloadTooLargeTitle={payloadTooLargeTitle}
        payloadTooLargeBody={payloadTooLargeBody}
        testidPrefix={testidPrefix}
      />
    </div>
  );
}
