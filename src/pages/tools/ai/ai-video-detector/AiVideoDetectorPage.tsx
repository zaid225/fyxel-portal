// AI Video Detector (ai.video_detection) — dual-mode async detection.
//
// ONE UI, two ingest modes (segmented via <Tabs>). Upload is the FIRST-CLASS,
// default-selected path — it's 100% reliable for every user and every source;
// the YouTube URL is a convenience shortcut (server-side fetches are unreliable
// from datacenter IPs, so they can fail → the fallback below routes to upload):
//   MODE B — direct upload (DEFAULT): presigned upload-url → PUT bytes to R2
//            (progress) → upload-complete → poll.
//   MODE A — YouTube URL: POST /api/detect/youtube → poll.
// Both funnel into one async job whose terminal state is polled via
// GET /api/detect/video/:jobId (see hooks/useAsyncVideoDetection +
// lib/videoDetectApi). Results render the clip AI-probability on a ScoreDonut
// plus an anomaly timeline of flagged timestamps, always beside a visible
// caveat.
//
// KEY FALLBACK UX: a terminal `error` job carrying
// data.error_code === 'YT_DOWNLOAD_FAILED_UPLOAD_INSTEAD' does NOT show a scary
// error — it shows a friendly prompt + a button that switches the UI to MODE B
// (upload). That is the whole point of the two-mode design.
//
// HARD RULES (mirrored from the image/video detectors):
//   • NO binary "AI / real" verdict — a ternary band + an always-visible caveat.
//   • Plan-gated (tool row plan_gate=pro): free/starter users see the upsell;
//     the backend enforces the real gate server-side regardless.
//   • All display strings via t() (single-brace ICU). Module-level
//     sub-components only. Conditionals via ternary, not &&-with-number.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import {
  Download,
  Info,
  Loader2,
  RefreshCw,
  Rocket,
  ScanSearch,
  Upload as UploadIcon,
  Youtube,
} from 'lucide-react';

import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { QuotaUpsellActions } from '@/components/tools/QuotaUpsellActions';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ScoreDonut } from '@/components/tools/detection/ScoreDonut';
import { usePlan } from '@/hooks/usePlan';
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion';
import {
  useAsyncVideoDetection,
  type DetectPhase,
  type DetectState,
} from '@/hooks/useAsyncVideoDetection';
import type { VideoAnomaly } from '@/lib/videoDetectApi';
import { recordToolRun } from '@/lib/sharing/share-snapshot';
import { downloadBlob } from '@/lib/tools/export-text';
import { cn } from '@/lib/utils';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

// ── Constants ────────────────────────────────────────────────────────────────

// Plans that satisfy plan_gate:'pro' (slug-keyed, per usePlan's "prefer planKey").
const PRO_SATISFYING_PLANS = new Set(['pro', 'pro_plus', 'team']);

// Permissive client-side accept list — the backend is the source of truth for
// UNSUPPORTED_VIDEO_TYPE, so we never hard-block here, only hint the picker.
const VIDEO_ACCEPT = 'video/*,.mkv,.avi,.mov,.webm,.mp4';

const REPORT_FILENAME = 'ai-video-detection-report.json';

// Backend plan-economics rejections → plan-aware upsell instead of a scary error.
const PLAN_LIMIT_CODES = new Set(['PAYLOAD_TOO_LARGE', 'QUOTA_EXCEEDED', 'RATE_LIMIT_EXCEEDED']);

// The special job-error code that flips MODE A → MODE B.
const YT_FALLBACK_CODE = 'YT_DOWNLOAD_FAILED_UPLOAD_INSTEAD';

const BUSY_PHASES: DetectPhase[] = ['submitting', 'uploading', 'queued', 'processing'];

type Mode = 'youtube' | 'upload';

// ── Value normalization (defensive: ai_probability / score may be [0,1] or [0,100]) ──

function toPercent(v: number | undefined): number {
  if (typeof v !== 'number' || Number.isNaN(v)) return 0;
  const pct = v <= 1 ? v * 100 : v;
  return Math.max(0, Math.min(100, Math.round(pct)));
}

function toFraction(v: number): number {
  const f = v <= 1 ? v : v / 100;
  return Math.max(0, Math.min(1, f));
}

type Band = 'likely-ai' | 'uncertain' | 'likely-real';
function bandForPercent(aiPercent: number): Band {
  if (aiPercent >= 65) return 'likely-ai';
  if (aiPercent <= 35) return 'likely-real';
  return 'uncertain';
}

function formatClock(s: number): string {
  const total = Math.max(0, Math.round(s));
  const m = Math.floor(total / 60);
  const sec = total % 60;
  return `${m}:${String(sec).padStart(2, '0')}`;
}

// ── Pro gate ─────────────────────────────────────────────────────────────────

function ProGatePanel() {
  const { t } = useTranslation('tools');
  return (
    <Alert
      data-testid="aivid-gate"
      className="border-primary/40 bg-primary/5 text-foreground [&>svg]:text-primary"
    >
      <AlertTitle>
        {t('video_detection.pro_required_title', {
          defaultValue: 'Video detection is a Pro feature',
        })}
      </AlertTitle>
      <AlertDescription className="space-y-3">
        <p className="text-muted-foreground">
          {t('video_detection.pro_required_body', {
            defaultValue:
              'Frame-by-frame video analysis runs on dedicated processing capacity. Upgrade to Pro to analyze videos, or explore the free AI text and image detectors.',
          })}
        </p>
        <Button asChild size="sm" className="gap-1.5">
          <Link to="/pricing">
            <Rocket className="h-3.5 w-3.5" />
            {t('shell.limit_upgrade_cta', { defaultValue: 'Upgrade plan' })}
          </Link>
        </Button>
      </AlertDescription>
    </Alert>
  );
}

// ── Anomaly timeline (scrubber + list; pure inline SVG, no chart lib) ─────────

interface AnomalyTimelineProps {
  anomalies: VideoAnomaly[];
}

function AnomalyTimeline({ anomalies }: AnomalyTimelineProps) {
  const { t } = useTranslation('tools');

  const ordered = useMemo(
    () => [...anomalies].sort((a, b) => a.t - b.t),
    [anomalies],
  );
  const maxT = useMemo(
    () => Math.max(1, ...ordered.map((a) => a.t)),
    [ordered],
  );

  if (ordered.length === 0) {
    return (
      <p className="text-sm text-muted-foreground" data-testid="aivid-no-anomalies">
        {t('video_detection.no_anomalies', {
          defaultValue: 'No individual moments were flagged in the sampled timeline.',
        })}
      </p>
    );
  }

  const ariaLabel = t('video_detection.anomaly_aria', {
    count: ordered.length,
    defaultValue:
      '{count} flagged moments across the video timeline. Each mark is a probabilistic signal, not a verdict.',
  });

  return (
    <div className="space-y-3" data-testid="aivid-anomalies">
      {/* Scrubber: a track with a mark per flagged moment (opacity ∝ score). */}
      <div
        role="img"
        aria-label={ariaLabel}
        className="relative h-8 w-full overflow-hidden rounded-md border border-border bg-muted/50"
      >
        {ordered.map((a, i) => {
          const left = (Math.min(a.t, maxT) / maxT) * 100;
          const opacity = 0.35 + 0.65 * toFraction(a.score);
          return (
            <span
              key={`${a.t}-${i}`}
              aria-hidden="true"
              className="absolute top-0 h-full w-[3px] -translate-x-1/2 rounded-full bg-amber-500 dark:bg-amber-400"
              style={{ left: `${left}%`, opacity }}
            />
          );
        })}
      </div>
      <div className="flex justify-between text-[0.7rem] tabular-nums text-muted-foreground">
        <span>0:00</span>
        <span>{formatClock(maxT)}</span>
      </div>

      {/* Accessible list of the same data. */}
      <ul className="space-y-1.5">
        {ordered.map((a, i) => (
          <li
            key={`row-${a.t}-${i}`}
            className="flex items-center justify-between gap-3 rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-1.5 text-sm"
          >
            <span className="font-medium tabular-nums">{formatClock(a.t)}</span>
            <span className="text-xs text-muted-foreground">
              {t('video_detection.anomaly_score', {
                score: toPercent(a.score),
                defaultValue: 'AI-likelihood {score}%',
              })}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ── Always-visible caveat ─────────────────────────────────────────────────────

function CaveatPanel() {
  const { t } = useTranslation('tools');
  return (
    <section
      className="space-y-2 rounded-md border border-border bg-muted/40 p-4"
      aria-labelledby="aivid-caveats-heading"
      data-testid="aivid-caveats"
    >
      <div className="flex items-center gap-2">
        <Info className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
        <h3 id="aivid-caveats-heading" className="text-sm font-semibold text-foreground">
          {t('video_detection.caveats_heading', { defaultValue: 'How to read this result' })}
        </h3>
      </div>
      <p className="text-sm text-muted-foreground">
        {t('video_detection.what_this_means', {
          defaultValue:
            'This is a probabilistic signal, not a verdict. Frame sampling can miss short or partially generated segments — never treat this as proof that a video is or is not AI-generated.',
        })}
      </p>
    </section>
  );
}

// ── Result dashboard ─────────────────────────────────────────────────────────

interface ResultDashboardProps {
  result: NonNullable<DetectState['result']>;
}

function ResultDashboard({ result }: ResultDashboardProps) {
  const { t } = useTranslation('tools');
  const reducedMotion = usePrefersReducedMotion();

  const aiPercent = toPercent(result.aiProbability);
  const humanPercent = 100 - aiPercent;
  const band = bandForPercent(aiPercent);
  const dominant: 'ai' | 'human' | null =
    band === 'likely-ai' ? 'ai' : band === 'likely-real' ? 'human' : null;
  const bandLabel =
    band === 'likely-ai'
      ? t('video_detection.verdict_likely_ai', { defaultValue: 'Likely AI-generated' })
      : band === 'likely-real'
        ? t('video_detection.verdict_likely_real', { defaultValue: 'Likely real' })
        : t('video_detection.verdict_uncertain', { defaultValue: 'Uncertain' });

  const exportReport = useCallback(() => {
    downloadBlob(REPORT_FILENAME, JSON.stringify(result, null, 2), 'application/json');
  }, [result]);

  return (
    <div className="space-y-8" data-testid="aivid-result">
      <div className="flex flex-col-reverse items-start gap-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-3">
          <Badge
            variant="outline"
            data-testid="aivid-band"
            className={cn(
              band === 'likely-ai' &&
                'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300',
              band === 'likely-real' &&
                'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
              band === 'uncertain' && 'border-border bg-muted text-muted-foreground',
            )}
          >
            {bandLabel}
          </Badge>
          <p className="text-sm text-muted-foreground">
            {t('video_detection.probability_readout', {
              ai: aiPercent,
              defaultValue: 'Estimated AI-likelihood: {ai}%',
            })}
          </p>
        </div>

        <ScoreDonut
          aiPercent={aiPercent}
          humanPercent={humanPercent}
          dominant={dominant}
          bandLabel={bandLabel}
          ariaLabel={t('video_detection.donut_aria', {
            ai: aiPercent,
            human: humanPercent,
            defaultValue:
              'Estimated AI-likelihood {ai} percent, human-likelihood {human} percent for this video. This is a probabilistic proxy, not a verdict.',
          })}
          reducedMotion={reducedMotion}
          inconclusive={band === 'uncertain'}
        />
      </div>

      <section className="space-y-3" aria-labelledby="aivid-anomalies-heading">
        <h3 id="aivid-anomalies-heading" className="text-sm font-medium text-muted-foreground">
          {t('video_detection.anomalies_heading', { defaultValue: 'Flagged moments' })}
        </h3>
        <AnomalyTimeline anomalies={result.anomalies} />
      </section>

      <CaveatPanel />

      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          className="gap-1.5"
          onClick={exportReport}
          data-testid="aivid-export"
        >
          <Download className="h-3.5 w-3.5" />
          {t('video_detection.export_cta', { defaultValue: 'Download report (JSON)' })}
        </Button>
      </div>
    </div>
  );
}

// ── Error panel (with the YouTube→upload fallback special case) ───────────────

interface ErrorPanelProps {
  state: DetectState;
  planName: string;
  onSwitchToUpload: () => void;
}

function ErrorPanel({ state, planName, onSwitchToUpload }: ErrorPanelProps) {
  const { t } = useTranslation('tools');
  const code = state.errorCode ?? 'UNKNOWN';

  // ── KEY FALLBACK UX ──
  // A failed server-side YouTube fetch is an EXPECTED, routine outcome (some
  // links are private/blocked, datacenter IPs get throttled) — never a scary
  // error. Render it as a calm, primary-tinted nudge (no destructive/red
  // styling) with a prominent button that switches to the reliable upload path.
  if (state.jobErrorCode === YT_FALLBACK_CODE) {
    return (
      <Alert
        data-testid="aivid-yt-fallback"
        className="border-primary/40 bg-primary/5 text-foreground [&>svg]:text-primary"
      >
        <UploadIcon className="h-4 w-4" aria-hidden="true" />
        <AlertTitle>
          {t('video_detection.yt_fallback_title', {
            defaultValue: 'Upload this one directly',
          })}
        </AlertTitle>
        <AlertDescription className="space-y-3">
          <p className="text-muted-foreground">
            {t('video_detection.yt_fallback_body', {
              defaultValue:
                "This link can't be fetched right now — just upload the file and we'll analyze it exactly the same way.",
            })}
          </p>
          <Button
            size="lg"
            className="w-full gap-1.5 sm:w-auto"
            onClick={onSwitchToUpload}
            data-testid="aivid-yt-fallback-cta"
          >
            <UploadIcon className="h-4 w-4" />
            {t('video_detection.yt_fallback_cta', { defaultValue: 'Upload the file instead' })}
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  // ── Plan-economics rejections → upsell ──
  if (PLAN_LIMIT_CODES.has(code)) {
    const isRateLimit = code === 'RATE_LIMIT_EXCEEDED';
    const title =
      code === 'PAYLOAD_TOO_LARGE'
        ? t('video_detection.limit_payload_title', {
            defaultValue: 'That video is a bit too large for your plan',
          })
        : code === 'QUOTA_EXCEEDED'
          ? t('shell.limit_quota_title', {
              plan: planName,
              defaultValue: "You've used up your {plan} plan AI runs",
            })
          : t('shell.limit_rate_title', { defaultValue: "You're going a little fast" });
    const body = isRateLimit
      ? t('shell.limit_body_rate', {
          plan: planName,
          defaultValue:
            "You're sending requests very quickly. Wait a few seconds and try again — or upgrade for higher limits.",
        })
      : t('shell.limit_body', {
          plan: planName,
          defaultValue:
            'The {plan} plan has a smaller limit. Upgrade to Pro for longer inputs, more daily AI runs, and priority models.',
        });
    return (
      <Alert
        data-testid="aivid-limit"
        className="border-primary/40 bg-primary/5 text-foreground [&>svg]:text-primary"
      >
        <AlertTitle>{title}</AlertTitle>
        <AlertDescription className="space-y-3">
          <p className="text-muted-foreground">{body}</p>
          <QuotaUpsellActions errorCode={code} />
        </AlertDescription>
      </Alert>
    );
  }

  // ── Generic — render the canonical backend message via t('errors.<CODE>'). ──
  return (
    <Alert variant="destructive" data-testid="aivid-error">
      <AlertTitle>{t('video_detection.failed_title', { defaultValue: 'Analysis failed' })}</AlertTitle>
      <AlertDescription>
        <ErrorCopy code={code} fallback={state.errorMessage} />
      </AlertDescription>
    </Alert>
  );
}

/** Renders backend-driven error copy from the shared `errors` namespace. */
function ErrorCopy({ code, fallback }: { code: string; fallback?: string }) {
  const { t } = useTranslation('errors');
  return <span>{t(code, { defaultValue: fallback ?? code })}</span>;
}

// ── Busy / status panel (aria-live) ──────────────────────────────────────────

interface StatusPanelProps {
  state: DetectState;
}

function StatusPanel({ state }: StatusPanelProps) {
  const { t } = useTranslation('tools');
  const label =
    state.phase === 'submitting'
      ? t('video_detection.status_submitting', { defaultValue: 'Preparing…' })
      : state.phase === 'uploading'
        ? t('video_detection.status_uploading', { defaultValue: 'Uploading video…' })
        : state.phase === 'queued'
          ? t('video_detection.status_queued', { defaultValue: 'Queued for analysis…' })
          : t('video_detection.status_processing', { defaultValue: 'Analyzing frames…' });

  const showBar = state.phase === 'uploading';

  return (
    <Card>
      <CardContent
        className="space-y-2 pt-6"
        data-testid="aivid-progress"
        role="status"
        aria-live="polite"
      >
        <div className="flex items-center justify-between text-sm">
          <span className="inline-flex items-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden="true" />
            {label}
          </span>
          {showBar ? (
            <span className="tabular-nums text-muted-foreground">{state.uploadProgress}%</span>
          ) : null}
        </div>
        {showBar ? <Progress value={state.uploadProgress} /> : null}
      </CardContent>
    </Card>
  );
}

// ── Upload dropzone (drag-drop + picker) ─────────────────────────────────────

interface VideoDropzoneProps {
  file: File | null;
  onFile: (file: File | null) => void;
  disabled: boolean;
}

function VideoDropzone({ file, onFile, disabled }: VideoDropzoneProps) {
  const { t } = useTranslation('tools');
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragActive(false);
      if (disabled) return;
      const dropped = e.dataTransfer.files?.[0];
      if (dropped) onFile(dropped);
    },
    [disabled, onFile],
  );

  return (
    <div className="space-y-2">
      <Label htmlFor="aivid-file">
        {t('video_detection.video_upload_label', { defaultValue: 'Upload a video' })}
      </Label>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={onDrop}
        className={cn(
          'flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-6 py-10 text-center transition-colors',
          dragActive ? 'border-primary bg-primary/5' : 'border-border bg-muted/30',
          disabled && 'pointer-events-none opacity-60',
        )}
      >
        <UploadIcon className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
        <p className="text-sm text-muted-foreground">
          {t('video_detection.dropzone_hint', {
            defaultValue: 'Drag and drop a video here, or',
          })}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
          data-testid="aivid-pick"
        >
          {t('video_detection.choose_file', { defaultValue: 'Choose file' })}
        </Button>
        <input
          ref={inputRef}
          id="aivid-file"
          data-testid="aivid-file"
          type="file"
          accept={VIDEO_ACCEPT}
          className="sr-only"
          disabled={disabled}
          onChange={(e) => onFile(e.target.files?.[0] ?? null)}
        />
      </div>
      {file ? (
        <p className="text-xs text-muted-foreground" data-testid="aivid-file-meta">
          {t('video_detection.file_meta', {
            name: file.name,
            size: (file.size / 1024 / 1024).toFixed(1),
            defaultValue: '{name} · {size} MB',
          })}
        </p>
      ) : null}
      <p className="text-xs text-muted-foreground">
        {t('video_detection.video_upload_help', {
          defaultValue:
            'Most video formats are accepted (MP4, MOV, WebM, MKV, AVI). Analysis runs server-side — longer videos take longer.',
        })}
      </p>
    </div>
  );
}

// ── Detector shell (modes + run + result) ────────────────────────────────────

interface DetectorShellProps {
  toolFullSlug: string;
}

function DetectorShell({ toolFullSlug }: DetectorShellProps) {
  const { t } = useTranslation('tools');
  const { name: planName, planKey, isLoaded: planLoaded } = usePlan();
  const { state, runYoutube, runUpload, reset } = useAsyncVideoDetection();

  // Upload is the first-class, default path: server-side YouTube downloads are
  // unreliable from datacenter IPs, but a direct upload works for every user and
  // every source (YouTube, Instagram, TikTok, a screen recording, a phone clip).
  const [mode, setMode] = useState<Mode>('upload');
  const [url, setUrl] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const recordedJobRef = useRef<string | null>(null);

  const gated = planLoaded && !PRO_SATISFYING_PLANS.has(planKey);
  const busy = BUSY_PHASES.includes(state.phase);

  // Record a compact history entry once per completed job.
  useEffect(() => {
    if (state.phase === 'done' && state.result && state.jobId && recordedJobRef.current !== state.jobId) {
      recordedJobRef.current = state.jobId;
      recordToolRun(toolFullSlug, {
        inputSnapshot: {
          source: state.source ?? mode,
          ...(state.source === 'upload' ? { filename: file?.name ?? 'video' } : { url }),
        },
        outputSnapshot: {
          data: {
            aiProbability: state.result.aiProbability,
            anomalyCount: state.result.anomalies.length,
          },
        },
      });
    }
  }, [state.phase, state.result, state.jobId, state.source, toolFullSlug, file, url, mode]);

  const submitYoutube = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const trimmed = url.trim();
      if (!trimmed || gated || busy) return;
      void runYoutube(trimmed);
    },
    [url, gated, busy, runYoutube],
  );

  const submitUpload = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      if (!file || gated || busy) return;
      void runUpload(file);
    },
    [file, gated, busy, runUpload],
  );

  const switchToUpload = useCallback(() => {
    reset();
    setMode('upload');
  }, [reset]);

  const onModeChange = useCallback(
    (next: string) => {
      if (busy) return; // don't let a tab switch orphan an in-flight job
      setMode(next as Mode);
    },
    [busy],
  );

  const canReset = state.phase !== 'idle';

  return (
    <div className="space-y-6">
      {gated ? <ProGatePanel /> : null}

      <Card>
        <CardHeader className="space-y-1.5">
          <CardTitle className="text-lg">
            {t('video_detection.input_heading', { defaultValue: 'Check a video for AI' })}
          </CardTitle>
          <CardDescription>
            {t('video_detection.input_intro', {
              defaultValue:
                "Upload a video to check whether it's AI-generated — or paste a YouTube link. Uploading works for any video from any source: an Instagram or TikTok clip, a screen recording, or a video straight off your phone.",
            })}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Tabs value={mode} onValueChange={onModeChange}>
            {/* Upload is deliberately first + default-selected — it's the reliable,
                primary way in. YouTube is the convenience shortcut. */}
            <TabsList className="grid w-full grid-cols-2 sm:w-auto sm:inline-flex">
              <TabsTrigger value="upload" disabled={busy} data-testid="aivid-tab-upload" className="gap-1.5">
                <UploadIcon className="h-4 w-4" aria-hidden="true" />
                {t('video_detection.mode_upload', { defaultValue: 'Upload a video' })}
              </TabsTrigger>
              <TabsTrigger value="youtube" disabled={busy} data-testid="aivid-tab-youtube" className="gap-1.5">
                <Youtube className="h-4 w-4" aria-hidden="true" />
                {t('video_detection.mode_youtube', { defaultValue: 'YouTube link' })}
              </TabsTrigger>
            </TabsList>

            {/* MODE B — Upload (primary path, default tab) */}
            <TabsContent value="upload">
              <form onSubmit={submitUpload} className="space-y-4">
                <VideoDropzone file={file} onFile={setFile} disabled={busy || gated} />
                <Button
                  type="submit"
                  size="lg"
                  className="gap-2"
                  disabled={!file || busy || gated}
                  data-testid="aivid-run-upload"
                >
                  <ScanSearch className="h-4 w-4" />
                  {busy
                    ? t('video_detection.analyzing', { defaultValue: 'Analyzing frames…' })
                    : t('video_detection.analyze', { defaultValue: 'Analyze video' })}
                </Button>
              </form>
            </TabsContent>

            {/* MODE A — YouTube (convenience shortcut) */}
            <TabsContent value="youtube">
              <form onSubmit={submitYoutube} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="aivid-url">
                    {t('video_detection.youtube_label', { defaultValue: 'YouTube video URL' })}
                  </Label>
                  <Input
                    id="aivid-url"
                    data-testid="aivid-url"
                    type="url"
                    inputMode="url"
                    placeholder={t('video_detection.youtube_placeholder', {
                      defaultValue: 'https://www.youtube.com/watch?v=…',
                    })}
                    value={url}
                    disabled={busy || gated}
                    onChange={(e) => setUrl(e.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">
                    {t('video_detection.youtube_help', {
                      defaultValue:
                        "Paste a public YouTube link and we'll fetch it server-side. Some links (private, age-restricted, or blocked) can't be fetched — just upload those directly.",
                    })}
                  </p>
                </div>
                <Button
                  type="submit"
                  size="lg"
                  className="gap-2"
                  disabled={!url.trim() || busy || gated}
                  data-testid="aivid-run-youtube"
                >
                  <ScanSearch className="h-4 w-4" />
                  {busy
                    ? t('video_detection.analyzing', { defaultValue: 'Analyzing frames…' })
                    : t('video_detection.analyze', { defaultValue: 'Analyze video' })}
                </Button>
              </form>
            </TabsContent>
          </Tabs>

          {canReset ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={reset}
              disabled={state.phase === 'uploading'}
              data-testid="aivid-reset"
            >
              {t('video_detection.reset_cta', { defaultValue: 'Start over' })}
            </Button>
          ) : null}
        </CardContent>
      </Card>

      {busy ? <StatusPanel state={state} /> : null}

      {state.phase === 'error' ? (
        <ErrorPanel state={state} planName={planName} onSwitchToUpload={switchToUpload} />
      ) : null}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-lg">
            {t('video_detection.results_heading', { defaultValue: 'Detection result' })}
          </CardTitle>
          {state.phase === 'done' ? (
            <Button
              variant="outline"
              size="sm"
              className="gap-2"
              disabled={busy || gated}
              data-testid="aivid-rerun"
              onClick={() => {
                if (state.source === 'upload' && file) void runUpload(file);
                else if (state.source === 'youtube' && url.trim()) void runYoutube(url.trim());
              }}
            >
              <RefreshCw className="h-4 w-4" />
              {t('shell.regenerate', { defaultValue: 'Re-analyse' })}
            </Button>
          ) : null}
        </CardHeader>
        <CardContent>
          {state.phase === 'done' && state.result ? (
            <div data-testid="aivid-output">
              <ResultDashboard result={state.result} />
            </div>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="aivid-placeholder">
              {t('shell.output_placeholder', { defaultValue: 'Your result will appear here.' })}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// ── Page export ───────────────────────────────────────────────────────────────

export interface AiVideoDetectorPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function AiVideoDetectorPage({ category, tool }: AiVideoDetectorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <DetectorShell toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}
