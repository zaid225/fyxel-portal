// Shared shell for AI AUDIO-TRANSCRIPTION tools (audio file → transcript text).
//
// Mirror of `AiImageShell` (image → text) with an AUDIO input instead of an
// image picker. The picked audio file is converted to a base64 data URL and
// sent to the backend as `inputs.audio`; the textual output (transcript) is
// rendered like AiImageShell's output (pre + Copy + Download .txt + Regenerate
// + truncated nudge + token chip — model name intentionally NOT shown).
//
// Key differences from AiImageShell:
//   - INPUT: an audio file picker (drop zone + filename + size readout +
//     clear + native <audio controls> preview), self-contained here (audio has
//     no equivalent of the shared ImageInput).
//   - OUTPUT: scrollable transcript with an extra "Download .txt" button and a
//     "Transcribing…" spinner copy (transcription is slow for long audio).
//   - PAYLOAD_TOO_LARGE is framed as "file too large" with trim/compress
//     guidance (audio is capped at ~18 MB on the backend).
//
// Layout:
//   ┌─ Input card ─────────────────────────────────────────────┐
//   │ Audio picker (drop / filename + size / clear / preview)  │
//   │ [optional knobs slot]                                    │
//   │ Run button (Transcribe)                                  │
//   └──────────────────────────────────────────────────────────┘
//   ┌─ Output card ────────────────────────────────────────────┐
//   │ pre + Copy + Download .txt + Regenerate + truncated nudge│
//   └──────────────────────────────────────────────────────────┘

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Copy, FileAudio, Loader2, Download, Rocket, RefreshCw, Upload, X } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Label } from '@/components/ui/label';
import { aiRunner } from '@/lib/runners/ai-runner';
import { recordToolRun } from '@/lib/sharing/share-snapshot';
import { usePlan } from '@/hooks/usePlan';
import { cn } from '@/lib/utils';
import { QuotaUpsellActions } from './QuotaUpsellActions';

/** Backend plan-economics rejection codes that should render the upsell. */
const PLAN_LIMIT_CODES = new Set(['PAYLOAD_TOO_LARGE', 'QUOTA_EXCEEDED', 'RATE_LIMIT_EXCEEDED']);

/** Audio is capped at ~18 MB on the backend; reject larger files client-side
 *  so we never spend a base64 encode (and a network round-trip) on a payload
 *  the backend will refuse anyway. */
const DEFAULT_MAX_BYTES = 18 * 1024 * 1024;

export interface AiAudioShellProps {
  toolId: string;
  toolFullSlug: string;
  /** Label rendered above the audio picker. */
  inputLabel: string;
  /** Optional helper copy under the audio picker. */
  inputHelp?: string;
  /** Additional inputs to pass to the runner alongside `audio`. */
  extraInputs?: Record<string, unknown>;
  /** Page-specific control row rendered between the picker and Run. */
  knobs?: ReactNode;
  /** key under outputs that holds the transcript text (default 'text'). */
  outputKey?: string;
  /** Max audio size in bytes (default 18 MB — matches backend cap). */
  maxBytes?: number;
  /** Filename stem for the downloaded transcript (no extension). */
  downloadName?: string;
  testidPrefix: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  text: string | null;
  tokensIn: number | null;
  tokensOut: number | null;
  /** Backend signalled the transcript was cut off by the plan's output cap. */
  truncated: boolean;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = {
  status: 'idle', text: null, tokensIn: null, tokensOut: null,
  truncated: false, errorCode: null, errorMessage: null, durationMs: null,
};

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function AiAudioShell({
  toolId, toolFullSlug, inputLabel, inputHelp, extraInputs = {},
  knobs, outputKey = 'text', maxBytes = DEFAULT_MAX_BYTES,
  downloadName = 'transcript', testidPrefix,
}: AiAudioShellProps) {
  const { t } = useTranslation('tools');
  const { name: planName } = usePlan();
  const inputId = useId();
  const fileRef = useRef<HTMLInputElement>(null);

  // `audio` is a base64 data URL once a file is picked, '' when empty.
  const [audio, setAudio] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileSize, setFileSize] = useState(0);
  // Object URL for the native <audio> preview — separate from the base64 data
  // URL we send to the backend (an object URL is far cheaper for playback).
  const [previewUrl, setPreviewUrl] = useState('');
  const [pickError, setPickError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [state, setState] = useState<RunState>(INITIAL);

  // Revoke the preview object URL on unmount / replacement to avoid leaks.
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  async function handleFile(file: File) {
    setPickError(null);
    if (file.size > maxBytes) {
      setPickError(t('shell.audio_too_large', {
        bytes: formatBytes(maxBytes),
        defaultValue: 'That file is over {bytes}. Trim or compress it and try again.',
      }));
      return;
    }
    if (!file.type.startsWith('audio/')) {
      setPickError(t('shell.audio_not_audio', { defaultValue: 'Please choose an audio file.' }));
      return;
    }
    const url = await readFileAsDataUrl(file);
    setAudio(url);
    setFileName(file.name);
    setFileSize(file.size);
    setPreviewUrl((prev) => { if (prev) URL.revokeObjectURL(prev); return URL.createObjectURL(file); });
    // A fresh pick invalidates any prior transcript.
    setState(INITIAL);
  }

  function onDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files[0];
    if (f) void handleFile(f);
  }

  function clearAudio() {
    setAudio('');
    setFileName('');
    setFileSize(0);
    setPreviewUrl((prev) => { if (prev) URL.revokeObjectURL(prev); return ''; });
    setPickError(null);
    if (fileRef.current) fileRef.current.value = '';
    setState(INITIAL);
  }

  async function run() {
    if (!audio) return;
    setState({ ...INITIAL, status: 'running' });
    const result = await aiRunner.run({
      toolId, toolSlug: toolFullSlug,
      inputs: { audio, ...extraInputs },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      setState({
        status: 'success',
        text: typeof o[outputKey] === 'string' ? o[outputKey] as string : JSON.stringify(o, null, 2),
        tokensIn: typeof o.tokens_in === 'number' ? o.tokens_in : null,
        tokensOut: typeof o.tokens_out === 'number' ? o.tokens_out : null,
        truncated: o.truncated === true,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
      // Capture the run so "Share this tool" mints a non-blank share. The
      // heavy base64 audio input is stripped by sanitizeSnapshot at share time.
      recordToolRun(toolFullSlug, { inputSnapshot: { audio, ...extraInputs }, outputSnapshot: o });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }

  async function copy() {
    if (!state.text) return;
    try { await navigator.clipboard.writeText(state.text); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }

  function downloadTxt() {
    if (!state.text) return;
    // Build a Blob object URL, click a transient anchor, then revoke — keeps
    // the transcript download self-contained with no server round-trip.
    const blob = new Blob([state.text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${downloadName}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  const isRunning = state.status === 'running';
  const isPlanLimit = !!state.errorCode && PLAN_LIMIT_CODES.has(state.errorCode);
  const isRateLimit = state.errorCode === 'RATE_LIMIT_EXCEEDED';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation')
    : state.errorCode === 'NOT_IMPLEMENTED' ? t('shell.error_not_implemented')
    : state.errorCode === 'MODEL_UNAVAILABLE' ? t('shell.error_model_unavailable')
    : t('shell.error_unknown');
  const limitTitle = state.errorCode === 'PAYLOAD_TOO_LARGE'
    ? t('shell.limit_audio_payload_title', { plan: planName, defaultValue: 'Your audio file is a bit too large for the {{plan}} plan' })
    : state.errorCode === 'QUOTA_EXCEEDED'
      ? t('shell.limit_quota_title', { plan: planName, defaultValue: "You've used up your {{plan}} plan AI runs" })
      : t('shell.limit_rate_title', { defaultValue: "You're going a little fast" });
  const limitBody = isRateLimit
    ? t('shell.limit_body_rate', { plan: planName, defaultValue: "You're sending requests very quickly. Wait a few seconds and try again — or upgrade for higher limits." })
    : state.errorCode === 'PAYLOAD_TOO_LARGE'
      ? t('shell.limit_audio_body', { plan: planName, defaultValue: 'Audio files are capped at about 18 MB. Trim the clip or compress it to a lower bitrate, then try again — or upgrade to Pro for larger uploads and more daily AI runs.' })
      : t('shell.limit_body', { plan: planName, defaultValue: 'The {{plan}} plan has a smaller limit. Upgrade to Pro for longer inputs, more daily AI runs, and priority models.' });

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            {inputLabel ? <Label htmlFor={inputId}>{inputLabel}</Label> : null}
            <div
              onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              className={cn(
                'rounded-md border-2 border-dashed p-4 transition-colors',
                dragging ? 'border-primary bg-primary/5' : 'border-muted-foreground/20',
              )}
              data-testid={`${testidPrefix}-dropzone`}
            >
              {audio ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <FileAudio className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium" data-testid={`${testidPrefix}-filename`}>{fileName}</p>
                      <p className="text-xs text-muted-foreground" data-testid={`${testidPrefix}-filesize`}>{formatBytes(fileSize)}</p>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} data-testid={`${testidPrefix}-replace`} className="gap-1">
                        <Upload className="h-3 w-3" aria-hidden="true" />{t('shell.audio_replace_cta', { defaultValue: 'Replace' })}
                      </Button>
                      <Button variant="ghost" size="sm" onClick={clearAudio} data-testid={`${testidPrefix}-clear`} className="gap-1">
                        <X className="h-3 w-3" aria-hidden="true" />{t('image_input.clear_cta')}
                      </Button>
                    </div>
                  </div>
                  {previewUrl ? (
                    /* eslint-disable-next-line jsx-a11y/media-has-caption -- user-supplied audio has no caption track */
                    <audio controls src={previewUrl} className="w-full" data-testid={`${testidPrefix}-preview`} />
                  ) : null}
                </div>
              ) : (
                <div className="py-6 text-center">
                  <FileAudio className="mx-auto mb-2 h-8 w-8 text-muted-foreground" aria-hidden="true" />
                  <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} data-testid={`${testidPrefix}-pick`}>
                    {t('shell.audio_pick_cta', { defaultValue: 'Choose an audio file' })}
                  </Button>
                  <p className="mt-2 text-xs text-muted-foreground">{t('shell.audio_drop_help', { defaultValue: 'or drop an audio file here (MP3, WAV, M4A — up to ~18 MB)' })}</p>
                </div>
              )}
              <input
                id={inputId}
                ref={fileRef}
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleFile(f); }}
                data-testid={`${testidPrefix}-file`}
              />
            </div>
            {pickError ? <p className="text-xs text-destructive" data-testid={`${testidPrefix}-pick-error`}>{pickError}</p> : null}
          </div>
          {inputHelp ? <p className="text-xs text-muted-foreground">{inputHelp}</p> : null}
          {knobs}
          <Button onClick={run} disabled={!audio || isRunning} size="lg" className="gap-2" data-testid={`${testidPrefix}-run`}>
            {isRunning ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <FileAudio className="h-4 w-4" aria-hidden="true" />}
            {isRunning ? t('shell.transcribing', { defaultValue: 'Transcribing…' }) : t('shell.transcribe_cta', { defaultValue: 'Transcribe' })}
          </Button>
          {isRunning ? (
            <p className="text-xs text-muted-foreground" data-testid={`${testidPrefix}-running-hint`}>
              {t('shell.transcribing_hint', { defaultValue: 'This can take a moment for long audio — hang tight.' })}
            </p>
          ) : null}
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
            <div className="flex items-center gap-2 text-sm text-muted-foreground" data-testid={`${testidPrefix}-loading`}>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              {t('shell.transcribing_long', { defaultValue: 'Transcribing… (this can take a moment for long audio)' })}
            </div>
          ) : state.status === 'success' && state.text !== null ? (
            <>
              <pre data-testid={`${testidPrefix}-output`} className="max-h-[40rem] overflow-auto whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 text-sm">{state.text}</pre>
              {state.truncated ? (
                <Alert
                  data-testid={`${testidPrefix}-truncated`}
                  className="border-amber-500/40 bg-amber-500/5 text-foreground [&>svg]:text-amber-600 dark:[&>svg]:text-amber-500"
                >
                  <Rocket className="h-4 w-4" />
                  <AlertTitle>
                    {t('shell.truncated_audio_title', { plan: planName, defaultValue: 'Transcript shortened to fit the {{plan}} plan' })}
                  </AlertTitle>
                  <AlertDescription className="space-y-2">
                    <p className="text-muted-foreground">
                      {t('shell.truncated_audio_body', {
                        defaultValue: "This transcript hit your plan's output limit and was cut off. Upgrade to Pro for longer, complete transcripts.",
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
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" onClick={copy} data-testid={`${testidPrefix}-copy`} className="gap-2">
                    <Copy className="h-4 w-4" />{t('shell.copy_output')}
                  </Button>
                  <Button variant="outline" size="sm" onClick={downloadTxt} data-testid={`${testidPrefix}-download`} className="gap-2">
                    <Download className="h-4 w-4" />{t('shell.download_txt', { defaultValue: 'Download .txt' })}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={run}
                    disabled={!audio || isRunning}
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
