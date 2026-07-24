// FfmpegToolShell — shared shell for client-side ffmpeg.wasm tools.
//
// Handles the common UX: file upload → optional knobs → Run button →
// progress hint while the ffmpeg core (~30 MB) downloads + processes →
// downloadable result with byte-size delta. The first run is slow (core
// download); subsequent runs reuse the cached FFmpeg instance.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Loader2, Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { QuotaUpsellActions } from '@/components/tools/QuotaUpsellActions';
import { mediaClientRunner, setFfmpegProgressListener } from '@/lib/runners/media-client-runner';
import { recordToolRun } from '@/lib/sharing/share-snapshot';
import { useToolRestore } from '@/hooks/useToolRestore';
import { usePlan } from '@/hooks/usePlan';
import { chooseLane, CLIENT_HARD_CAP_BYTES } from '@/lib/media-routing';
import { useMediaConvert } from '@/hooks/useMediaConvert';
import { isServerMediaAvailable, type MediaTool } from '@/lib/mediaApi';

export interface FfmpegToolShellProps {
  toolId: string;
  toolFullSlug: string;
  testidPrefix: string;
  inputs: ReactNode;
  /** Map UI state into the runner inputs object. */
  buildInputs: () => Record<string, unknown>;
  /** Disable Run when fields are empty / invalid. */
  canRun: boolean;
  /** Download filename suggestion (e.g. "trimmed.mp4"). */
  downloadName?: string;
  /** Optional history/draft "Restore" receiver. The shell doesn't own the
   *  input fields (the page does, via `inputs` + `buildInputs`), so restore
   *  is forwarded: only primitive CONFIG fields (trim times, quality,
   *  format, …) from the recorded snapshot are handed to the page — the
   *  media file itself is never restorable (data:/blob: URLs and
   *  omitted-field descriptors are dropped; never fabricate a file). When
   *  absent the shell doesn't subscribe, so the history panel keeps its
   *  Restore button hidden for this tool. */
  onRestore?: (input: Record<string, unknown>) => void;
  /** Raw File for the large-file server lane. Omit → always client. */
  file?: File | null;
  /** Server job descriptor for the large-file lane. Omit → always client. */
  serverJob?: () => { tool: MediaTool; params: Record<string, unknown> };
}

interface S {
  status: 'idle' | 'running' | 'success' | 'error';
  dataUrl: string;
  byteSize: number | null;
  originalSize: number | null;
  outputExt: string;
  errorCode: string | null;
  errorMessage: string | null;
}
const INITIAL: S = { status: 'idle', dataUrl: '', byteSize: null, originalSize: null, outputExt: '', errorCode: null, errorMessage: null };

// Plans that satisfy plan_gate:'pro' (slug-keyed, per usePlan's "prefer
// planKey" contract — mirrors AiVideoDetectorPage's PRO_SATISFYING_PLANS; no
// shared export exists yet, so this is duplicated per-file until one lands).
const PRO_SATISFYING_PLANS = new Set(['pro', 'pro_plus', 'team']);

export function FfmpegToolShell({ toolId, toolFullSlug, testidPrefix, inputs, buildInputs, canRun, downloadName, onRestore, file, serverJob }: FfmpegToolShellProps) {
  const { t } = useTranslation('tools');
  const [state, setState] = useState<S>(INITIAL);
  // Live ffmpeg encode progress (0..1), or null before the first tick arrives.
  const [progress, setProgress] = useState<number | null>(null);
  const { planKey, isLoaded } = usePlan();
  const isPro = isLoaded && PRO_SATISFYING_PLANS.has(planKey);
  const media = useMediaConvert();
  const [mode, setMode] = useState<'client' | 'server'>('client');

  // History "Restore" — forwarded to the page via `onRestore` (the page owns
  // the config state). Latest-ref keeps the subscribed handler stable without
  // ever invoking a stale page closure; subscribing under '' (a no-op slug)
  // when the page didn't opt in keeps the panel's Restore button hidden.
  const onRestoreRef = useRef(onRestore);
  onRestoreRef.current = onRestore;
  useToolRestore(
    onRestore ? toolFullSlug : '',
    useCallback((input: Record<string, unknown>) => {
      const primitives: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(input)) {
        if (typeof v === 'number' || typeof v === 'boolean') primitives[k] = v;
        else if (typeof v === 'string' && !v.startsWith('data:') && !v.startsWith('blob:')) primitives[k] = v;
      }
      onRestoreRef.current?.(primitives);
    }, []),
  );

  // Maps the reactive `media.state` (useMediaConvert) into this shell's own
  // `state`/`progress` while a server job is active, so the existing render
  // below works unchanged for both lanes.
  useEffect(() => {
    if (mode !== 'server') return;
    const ms = media.state;
    if (ms.phase === 'completed') {
      setState({ status: 'success', dataUrl: ms.downloadUrl ?? '', byteSize: null, originalSize: file?.size ?? null, outputExt: (ms.downloadName?.split('.').pop() ?? ''), errorCode: null, errorMessage: null });
    } else if (ms.phase === 'failed') {
      const mapped = ms.errorCode === 'payment_required' ? 'QUOTA_EXCEEDED'
        : ms.errorCode === 'too_many_requests' ? 'RATE_LIMIT_EXCEEDED'
        : ms.errorCode === 'forbidden' ? 'PLAN_GATE_REQUIRED'
        : 'MEDIA_JOB_FAILED';
      setState({ ...INITIAL, status: 'error', errorCode: mapped, errorMessage: ms.error ?? 'Processing failed.' });
    } else {
      setProgress(ms.progress / 100);
    }
  }, [mode, media.state, file]);

  async function run() {
    if (file && serverJob && isServerMediaAvailable()) {
      const decision = chooseLane({ sizeBytes: file.size, isPro, serverAvailable: true });
      if (decision.lane === 'blocked') {
        setMode('client');
        setState({ ...INITIAL, status: 'error', errorCode: 'PLAN_GATE_REQUIRED', errorMessage: t('shell.server_needs_pro', { defaultValue: 'This video is too large for in-browser processing. Upgrade to Pro to process large videos on our servers.' }) });
        return;
      }
      if (decision.lane === 'server') {
        setMode('server');
        setState({ ...INITIAL, status: 'running' });
        setProgress(0);
        const { tool, params } = serverJob();
        await media.run(file, tool, params);
        return;
      }
    }
    if (file && file.size > CLIENT_HARD_CAP_BYTES) {
      setMode('client');
      setState({ ...INITIAL, status: 'error', errorCode: 'PLAN_GATE_REQUIRED', errorMessage: t('shell.server_needs_pro', { defaultValue: 'This video is too large for in-browser processing. Upgrade to Pro to process large videos on our servers.' }) });
      return;
    }
    setMode('client');
    setState({ ...INITIAL, status: 'running' });
    setProgress(null);
    // Subscribe to encode progress for the duration of this run only.
    setFfmpegProgressListener((ratio) => setProgress(ratio));
    const builtInputs = buildInputs();
    let r;
    try {
      r = await mediaClientRunner.run({ toolId, toolSlug: toolFullSlug, inputs: builtInputs });
    } finally {
      setFfmpegProgressListener(null);
    }
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      const byteSize = typeof o.byte_size === 'number' ? o.byte_size : null;
      const originalSize = typeof o.original_size === 'number' ? o.original_size : null;
      const outputExt = String(o.output_ext ?? '');
      setState({
        status: 'success',
        dataUrl: String(o.data_url ?? ''),
        byteSize,
        originalSize,
        outputExt,
        errorCode: null, errorMessage: null,
      });
      // Capture for sharing. Media outputs are megabytes of base64 (the
      // `data_url`) — useless and far too large to embed as JSON — so we
      // share the run CONFIG + a lightweight result descriptor (size/ext)
      // instead of the bytes. Any heavy fields in `builtInputs` (e.g. an
      // uploaded source data: URL) get stripped by the snapshot sanitizer.
      recordToolRun(toolFullSlug, {
        inputSnapshot: builtInputs,
        outputSnapshot: {
          output_ext: outputExt,
          byte_size: byteSize,
          original_size: originalSize,
          note: 'Media output not embedded — open the tool to reproduce.',
        },
      });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: r.errorCode, errorMessage: r.errorMessage });
    }
  }

  function cancelServer() {
    media.reset();
    setMode('client');
    setState(INITIAL);
    setProgress(null);
  }

  const errorBlurb = state.errorCode === 'NOT_IMPLEMENTED'
    ? t('shell.error_ffmpeg_blocked', { defaultValue: 'ffmpeg.wasm unavailable in this environment' })
    : state.errorCode === 'VALIDATION_FAILED'
      ? t('shell.error_validation')
      : t('shell.error_unknown');

  const reductionPct = state.byteSize !== null && state.originalSize !== null && state.originalSize > 0
    ? Math.round(((state.originalSize - state.byteSize) / state.originalSize) * 1000) / 10
    : null;
  const filename = downloadName ?? (state.outputExt ? `output.${state.outputExt}` : 'output');
  // A server-eligible file is picked but the plan hasn't resolved yet — hold
  // Run so `run()` never has to guess isPro from a not-yet-loaded 'free'
  // default (which would wrongly route a Pro user's large file to `blocked`).
  const waitingOnPlan = !!file && !!serverJob && isServerMediaAvailable() && !isLoaded;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {inputs}
          <Button onClick={run} disabled={!canRun || state.status === 'running' || waitingOnPlan} size="lg" className="gap-2" data-testid={`${testidPrefix}-run`}>
            {state.status === 'running' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            {state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}
          </Button>
          {waitingOnPlan ? (
            <p className="text-xs text-muted-foreground" data-testid={`${testidPrefix}-checking-plan`}>
              {t('shell.checking_plan', { defaultValue: 'Checking your plan…' })}
            </p>
          ) : null}
          {state.status === 'running' ? (
            <div className="space-y-1.5" data-testid={`${testidPrefix}-progress`}>
              {progress !== null ? (
                <>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary transition-[width] duration-200"
                      style={{ width: `${Math.round(progress * 100)}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs text-muted-foreground">
                      {mode === 'server'
                        ? t('shell.server_processing', { defaultValue: 'Processing on server… {pct}%', pct: Math.round(progress * 100) })
                        : t('shell.ffmpeg_encoding_pct', { defaultValue: 'Encoding… {pct}%', pct: Math.round(progress * 100) })}
                    </p>
                    {mode === 'server' ? (
                      <Button variant="ghost" size="sm" onClick={cancelServer} data-testid={`${testidPrefix}-cancel`}>
                        {t('shell.server_cancel_cta', { defaultValue: 'Cancel' })}
                      </Button>
                    ) : null}
                  </div>
                </>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {t('shell.ffmpeg_progress_hint', { defaultValue: 'First run downloads the ffmpeg.wasm core (~30 MB). Subsequent runs are instant.' })}
                </p>
              )}
            </div>
          ) : null}
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant={state.errorCode === 'NOT_IMPLEMENTED' ? 'default' : 'destructive'} data-testid={`${testidPrefix}-error`}>
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words text-xs">{state.errorMessage}</AlertDescription> : null}
          {/* Quota spent (incl. video minutes + credits) → Upgrade / Buy credits.
              Self-gates on the code, so it's inert for other errors. */}
          <QuotaUpsellActions errorCode={state.errorCode} />
        </Alert>
      ) : null}

      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.dataUrl ? (
            <>
              {state.dataUrl.startsWith('data:video/') ? (
                <video src={state.dataUrl} controls className="w-full rounded-md border" data-testid={`${testidPrefix}-preview`} />
              ) : state.dataUrl.startsWith('data:audio/') ? (
                <audio src={state.dataUrl} controls className="w-full" data-testid={`${testidPrefix}-preview`} />
              ) : state.dataUrl.startsWith('data:image/') ? (
                <img src={state.dataUrl} alt={t('shell.output_image_alt', { defaultValue: 'Converted image result' })} className="mx-auto max-w-full rounded-md border" data-testid={`${testidPrefix}-preview`} />
              ) : null}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button asChild variant="outline" size="sm" className="gap-2" data-testid={`${testidPrefix}-download`}>
                  <a href={state.dataUrl} download={filename}>
                    <Download className="h-4 w-4" />{t('shell.download_cta', { defaultValue: 'Download' })}
                  </a>
                </Button>
                <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                  {state.byteSize !== null ? <span data-testid={`${testidPrefix}-size`}>{Math.round(state.byteSize / 1024)} KB</span> : null}
                  {reductionPct !== null && reductionPct !== 0 ? (
                    <span data-testid={`${testidPrefix}-delta`}>
                      {reductionPct > 0 ? `↓${reductionPct}%` : `↑${-reductionPct}%`} vs source
                    </span>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid={`${testidPrefix}-placeholder`}>
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
