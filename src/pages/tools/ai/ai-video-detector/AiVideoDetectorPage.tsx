// AI Video Detector (ai.video_detection) — upload-only async detection.
//
// ONE ingest path: direct upload (presigned upload-url → PUT bytes to R2 with
// progress → upload-complete → poll GET /api/detect/video/:jobId via
// hooks/useAsyncVideoDetection + lib/videoDetectApi). Results render the clip
// AI-probability on a ScoreDonut plus an anomaly timeline of flagged
// timestamps, always beside a visible caveat.
//
// WHY NO YOUTUBE-URL FIELD (2026-07-22 product decision): server-side YouTube
// fetches from datacenter IPs are bot-gated and fail for most links, so the URL
// box mostly produced failures. Upload works for 100% of users and sources.
// The FULL URL pipeline stays built + dark — backend routes
// (POST /api/detect/youtube), the hook's runYoutube, the yt_* locale keys, and
// the processor's yt-dlp path all remain — re-enabling is a UI-only change once
// a residential proxy (YT_DLP_PROXY) makes URL fetches reliable.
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
import { Switch } from '@/components/ui/switch';
import { ScoreDonut } from '@/components/tools/detection/ScoreDonut';
import { usePlan } from '@/hooks/usePlan';
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion';
import {
  useAsyncVideoDetection,
  type DetectPhase,
  type DetectState,
} from '@/hooks/useAsyncVideoDetection';
import {
  checkYoutubeThumbnail,
  VideoDetectError,
  type VideoAnomaly,
  type VideoDetectDetail,
  type ThumbnailCheckResult,
} from '@/lib/videoDetectApi';
import { recordToolRun } from '@/lib/sharing/share-snapshot';
import { downloadBlob } from '@/lib/tools/export-text';
import {
  downloadDocReport,
  downloadMarkdownReport,
  downloadPdfReport,
  reportBasename,
  type ReportLabels,
} from './exportReport';
import { cn } from '@/lib/utils';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

// ── Constants ────────────────────────────────────────────────────────────────

// Plans that satisfy plan_gate:'pro' (slug-keyed, per usePlan's "prefer planKey").
const PRO_SATISFYING_PLANS = new Set(['pro', 'pro_plus', 'team']);

// Permissive client-side accept list — the backend is the source of truth for
// UNSUPPORTED_VIDEO_TYPE, so we never hard-block here, only hint the picker.
const VIDEO_ACCEPT = 'video/*,.mkv,.avi,.mov,.webm,.mp4';

// Backend plan-economics rejections → plan-aware upsell instead of a scary error.
const PLAN_LIMIT_CODES = new Set(['PAYLOAD_TOO_LARGE', 'QUOTA_EXCEEDED', 'RATE_LIMIT_EXCEEDED']);

const BUSY_PHASES: DetectPhase[] = ['submitting', 'uploading', 'queued', 'processing'];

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

// ── Per-frame AI-likelihood timeline (the temporal signal, made visible) ──────

interface FrameTimelineProps {
  frames: { t: number; score: number; llm: boolean }[];
}

function FrameTimeline({ frames }: FrameTimelineProps) {
  const { t } = useTranslation('tools');
  const ordered = useMemo(() => [...frames].sort((a, b) => a.t - b.t), [frames]);
  const maxT = useMemo(() => Math.max(1, ...ordered.map((f) => f.t)), [ordered]);

  if (ordered.length === 0) return null;

  // Build an SVG polyline over a 0..1 score band (y inverted: 1 = top).
  const W = 100;
  const H = 32;
  const points = ordered
    .map((f) => {
      const x = (Math.min(f.t, maxT) / maxT) * W;
      const y = H - toFraction(f.score) * H;
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(' ');

  const ariaLabel = t('video_detection.timeline_aria', {
    frames: ordered.length,
    defaultValue:
      'Per-frame AI-likelihood across {frames} sampled frames. Higher points are more machine-like. A probabilistic signal, not a verdict.',
  });

  return (
    <section className="space-y-2" aria-labelledby="aivid-timeline-heading">
      <h3 id="aivid-timeline-heading" className="text-sm font-medium text-muted-foreground">
        {t('video_detection.timeline_heading', { defaultValue: 'Per-frame timeline' })}
      </h3>
      <div className="rounded-md border border-border bg-muted/30 p-3" data-testid="aivid-timeline">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={ariaLabel}
          className="h-16 w-full"
        >
          {/* 0.5 midline (the "uncertain" axis). */}
          <line
            x1="0"
            y1={H / 2}
            x2={W}
            y2={H / 2}
            stroke="currentColor"
            strokeWidth="0.3"
            className="text-border"
            strokeDasharray="2 2"
          />
          <polyline
            points={points}
            fill="none"
            stroke="currentColor"
            strokeWidth="0.8"
            className="text-primary"
            vectorEffect="non-scaling-stroke"
          />
          {/* Mark frames the vision model re-checked. */}
          {ordered.map((f, i) =>
            f.llm ? (
              <circle
                key={`llm-${f.t}-${i}`}
                cx={(Math.min(f.t, maxT) / maxT) * W}
                cy={H - toFraction(f.score) * H}
                r="0.9"
                className="fill-amber-500 dark:fill-amber-400"
                vectorEffect="non-scaling-stroke"
              />
            ) : null,
          )}
        </svg>
        <div className="mt-1 flex justify-between text-[0.7rem] tabular-nums text-muted-foreground">
          <span>0:00</span>
          <span>{formatClock(maxT)}</span>
        </div>
      </div>
    </section>
  );
}

// ── Analysis method breakdown (which tiers actually contributed) ──────────────

const TIER_LABEL_KEYS: Record<string, { key: string; def: string }> = {
  provenance: { key: 'tier_provenance', def: 'Provenance (C2PA metadata)' },
  onnx_clip: { key: 'tier_onnx', def: 'On-device frame model' },
  vision_llm: { key: 'tier_vision', def: 'Vision-model review' },
  audio_llm: { key: 'tier_audio', def: 'Audio-track review' },
};

interface TierBreakdownProps {
  detail: VideoDetectDetail;
}

function TierBreakdown({ detail }: TierBreakdownProps) {
  const { t } = useTranslation('tools');
  return (
    <section className="space-y-2" aria-labelledby="aivid-tiers-heading">
      <h3 id="aivid-tiers-heading" className="text-sm font-medium text-muted-foreground">
        {t('video_detection.tiers_heading', { defaultValue: 'How this was analyzed' })}
      </h3>
      <ul className="space-y-1.5" data-testid="aivid-tiers">
        {detail.tiers.map((tier) => {
          const label = TIER_LABEL_KEYS[tier.engine] ?? { key: tier.engine, def: tier.engine };
          const ran = tier.status === 'ran';
          // Skip reasons get honest, specific labels — "Not needed" for a clip
          // with no audio track was misleading.
          const statusLabel = ran
            ? t('video_detection.tier_ran', { defaultValue: 'Ran' })
            : tier.status === 'unavailable'
              ? t('video_detection.tier_unavailable', { defaultValue: 'Unavailable' })
              : tier.note === 'no_audio_stream'
                ? t('video_detection.tier_no_audio', { defaultValue: 'No audio track' })
                : tier.note === 'user_disabled'
                  ? t('video_detection.tier_user_off', { defaultValue: 'Turned off' })
                  : t('video_detection.tier_skipped', { defaultValue: 'Not needed' });
          return (
            <li
              key={tier.engine}
              className="flex items-center justify-between gap-3 rounded-md border border-border bg-muted/20 px-3 py-1.5 text-sm"
            >
              <span className="font-medium">{t(`video_detection.${label.key}`, { defaultValue: label.def })}</span>
              <span className="flex items-center gap-2">
                {ran && typeof tier.p_ai === 'number' ? (
                  <span className="tabular-nums text-xs text-muted-foreground">
                    {t('video_detection.tier_score', {
                      ai: toPercent(tier.p_ai),
                      defaultValue: '{ai}% AI',
                    })}
                  </span>
                ) : null}
                <Badge
                  variant="outline"
                  className={cn(
                    'text-[0.7rem]',
                    ran
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : 'border-border bg-muted text-muted-foreground',
                  )}
                >
                  {statusLabel}
                </Badge>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// ── Vision-model evidence (concrete observations behind the score) ────────────

interface EvidencePanelProps {
  evidence: string[];
}

function EvidencePanel({ evidence }: EvidencePanelProps) {
  const { t } = useTranslation('tools');
  if (evidence.length === 0) return null;
  return (
    <section className="space-y-2" aria-labelledby="aivid-evidence-heading">
      <h3 id="aivid-evidence-heading" className="text-sm font-medium text-muted-foreground">
        {t('video_detection.evidence_heading', { defaultValue: 'What the vision model noticed' })}
      </h3>
      <ul className="space-y-1.5" data-testid="aivid-evidence">
        {evidence.map((item, i) => (
          <li
            key={`ev-${i}`}
            className="flex gap-2 rounded-md border border-border bg-muted/20 px-3 py-1.5 text-sm text-muted-foreground"
          >
            <ScanSearch className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </section>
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
  /** Name of the analysed file — drives unique, descriptive report filenames. */
  sourceName?: string;
}

function ResultDashboard({ result, sourceName }: ResultDashboardProps) {
  const { t } = useTranslation('tools');
  const reducedMotion = usePrefersReducedMotion();
  // One orchestrated entrance: sections fade/rise in sequence (skipped under
  // prefers-reduced-motion — the donut sweep is also disabled there).
  const [revealed, setRevealed] = useState(reducedMotion);
  useEffect(() => {
    if (reducedMotion) return;
    const id = requestAnimationFrame(() => setRevealed(true));
    return () => cancelAnimationFrame(id);
  }, [reducedMotion]);
  const reveal = (order: number): { className: string; style: React.CSSProperties } => ({
    className: cn(
      'transition-all duration-500 ease-out',
      revealed ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0',
    ),
    style: reducedMotion ? {} : { transitionDelay: `${order * 90}ms` },
  });

  const aiPercent = toPercent(result.aiProbability);
  const humanPercent = 100 - aiPercent;
  // Prefer the server's fused verdict (visual+audio, calibrated thresholds);
  // fall back to the client band for older jobs without detail.
  const band: Band = result.detail?.verdict ?? bandForPercent(aiPercent);
  const dominant: 'ai' | 'human' | null =
    band === 'likely-ai' ? 'ai' : band === 'likely-real' ? 'human' : null;
  const bandLabel =
    band === 'likely-ai'
      ? t('video_detection.verdict_likely_ai', { defaultValue: 'Likely AI-generated' })
      : band === 'likely-real'
        ? t('video_detection.verdict_likely_real', { defaultValue: 'Likely real' })
        : t('video_detection.verdict_uncertain', { defaultValue: 'Uncertain' });

  const detail = result.detail;
  const visionFrames = detail?.llm.frames_used ?? 0;
  const audioRan = detail?.tiers.some((x) => x.engine === 'audio_llm' && x.status === 'ran') === true;
  const manifestHit = detail?.provenance.c2pa_manifest === true && !!detail?.provenance.generator;

  const reportLabels = useMemo(
    () => buildReportLabels(t),
    [t],
  );
  const reportInput = useMemo(
    () => ({
      aiPercent,
      bandLabel,
      band,
      framesAnalyzed: result.framesAnalyzed,
      onnxScored: result.onnxScored,
      detail,
      sourceName,
      raw: result,
    }),
    [aiPercent, bandLabel, band, result, detail, sourceName],
  );
  const exportJson = useCallback(() => {
    downloadBlob(`${reportBasename(reportInput)}.json`, JSON.stringify(result, null, 2), 'application/json');
  }, [result, reportInput]);
  const exportPdf = useCallback(() => {
    void downloadPdfReport(reportInput, reportLabels);
  }, [reportInput, reportLabels]);
  const exportMd = useCallback(() => {
    downloadMarkdownReport(reportInput, reportLabels);
  }, [reportInput, reportLabels]);
  const exportDoc = useCallback(() => {
    downloadDocReport(reportInput, reportLabels);
  }, [reportInput, reportLabels]);

  // Honesty banner ONLY when NOTHING pixel- or signature-informed ran: no
  // frame model, no vision review, no audio review, no signed manifest. A 98%
  // C2PA short-circuit (or a vision-reviewed run) must NOT carry a
  // "weak signals" warning — that would contradict the verdict.
  const limitedAnalysis =
    result.onnxScored === 0 && visionFrames === 0 && !audioRan && !manifestHit;

  return (
    <div className="space-y-8" data-testid="aivid-result">
      {limitedAnalysis ? (
        <Alert
          data-testid="aivid-limited"
          className="border-amber-500/40 bg-amber-500/5 text-foreground [&>svg]:text-amber-600 dark:[&>svg]:text-amber-400"
        >
          <Info className="h-4 w-4" aria-hidden="true" />
          <AlertTitle>
            {t('video_detection.limited_analysis_title', {
              defaultValue: 'Limited analysis for this video',
            })}
          </AlertTitle>
          <AlertDescription>
            <p className="text-muted-foreground">
              {t('video_detection.limited_analysis_body', {
                defaultValue:
                  'The frame-analysis model was not available for this run, so this estimate comes from weaker file-level signals only. Treat it as a rough hint, not a reliable measurement.',
              })}
            </p>
          </AlertDescription>
        </Alert>
      ) : null}

      <div
        {...reveal(0)}
        className={cn(
          'flex flex-col-reverse items-start gap-6 sm:flex-row sm:items-center sm:justify-between',
          reveal(0).className,
        )}
      >
        <div className="space-y-3">
          <Badge
            variant="outline"
            data-testid="aivid-band"
            className={cn(
              'px-2.5 py-0.5 text-[0.8rem]',
              band === 'likely-ai' &&
                'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300',
              band === 'likely-real' &&
                'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
              band === 'uncertain' && 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300',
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
          {/* Analysis-depth chips: what actually examined this clip. */}
          <div className="flex flex-wrap gap-1.5" data-testid="aivid-depth-chips">
            {typeof result.framesAnalyzed === 'number' && result.framesAnalyzed > 0 ? (
              <span className="rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[0.7rem] text-muted-foreground">
                {t('video_detection.meta_frames', {
                  count: result.framesAnalyzed,
                  defaultValue:
                    '{count, plural, one {# frame analysed} other {# frames analysed}}',
                })}
              </span>
            ) : null}
            {visionFrames > 0 ? (
              <span className="rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[0.7rem] text-muted-foreground">
                {t('video_detection.meta_llm_frames', {
                  count: visionFrames,
                  defaultValue:
                    '{count, plural, =0 {no vision-model review} one {# frame vision-reviewed} other {# frames vision-reviewed}}',
                })}
              </span>
            ) : null}
            {audioRan ? (
              <span className="rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[0.7rem] text-muted-foreground">
                {t('video_detection.meta_audio_checked', { defaultValue: 'audio track reviewed' })}
              </span>
            ) : null}
            {typeof result.onnxScored === 'number' &&
            result.onnxScored > 0 &&
            typeof result.framesAnalyzed === 'number' ? (
              <span
                className="rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[0.7rem] text-muted-foreground"
                data-testid="aivid-model-coverage"
              >
                {t('video_detection.model_coverage', {
                  scored: result.onnxScored,
                  frames: result.framesAnalyzed,
                  defaultValue: '{scored} of {frames} sampled frames scored by the detection model',
                })}
              </span>
            ) : null}
          </div>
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

      {result.detail && result.detail.frames.length > 0 ? (
        <div {...reveal(1)}>
          <FrameTimeline frames={result.detail.frames} />
        </div>
      ) : null}

      {/* With no sampled frames (C2PA short-circuit) an empty "flagged moments"
          section is noise — the provenance banner tells the whole story. */}
      {result.detail && result.detail.frames.length === 0 ? null : (
        <section
          aria-labelledby="aivid-anomalies-heading"
          style={reveal(2).style}
          className={cn('space-y-3', reveal(2).className)}
        >
          <h3 id="aivid-anomalies-heading" className="text-sm font-medium text-muted-foreground">
            {t('video_detection.anomalies_heading', { defaultValue: 'Flagged moments' })}
          </h3>
          <AnomalyTimeline anomalies={result.anomalies} />
        </section>
      )}

      {result.detail ? (
        <div {...reveal(3)}>
          <TierBreakdown detail={result.detail} />
        </div>
      ) : null}

      {result.detail && result.detail.provenance.c2pa_manifest && result.detail.provenance.generator ? (
        <Alert
          data-testid="aivid-provenance"
          className="border-amber-500/40 bg-amber-500/5 text-foreground [&>svg]:text-amber-600 dark:[&>svg]:text-amber-400"
        >
          <Info className="h-4 w-4" aria-hidden="true" />
          <AlertTitle>
            {t('video_detection.provenance_title', { defaultValue: 'AI-generation signature found' })}
          </AlertTitle>
          <AlertDescription className="text-muted-foreground">
            {t('video_detection.provenance_body', {
              generator: result.detail.provenance.generator,
              defaultValue:
                'This file carries a C2PA content-credentials manifest signed by {generator}, a known AI generator. This is the strongest available signal — though manifests can be edited or stripped.',
            })}
          </AlertDescription>
        </Alert>
      ) : null}

      {result.detail ? (
        <div {...reveal(4)}>
          <EvidencePanel evidence={result.detail.llm.evidence} />
        </div>
      ) : null}

      <div {...reveal(5)}>
        <CaveatPanel />
      </div>

      {/* Export bar — one report, four formats. */}
      <div
        style={reveal(6).style}
        className={cn('flex flex-wrap items-center gap-2', reveal(6).className)}
      >
        <span className="text-xs font-medium text-muted-foreground">
          {t('video_detection.export_group', { defaultValue: 'Download report:' })}
        </span>
        <Button variant="outline" size="sm" className="gap-1.5" onClick={exportPdf} data-testid="aivid-export-pdf">
          <Download className="h-3.5 w-3.5" />
          {t('video_detection.export_pdf', { defaultValue: 'PDF' })}
        </Button>
        <Button variant="outline" size="sm" className="gap-1.5" onClick={exportDoc} data-testid="aivid-export-doc">
          <Download className="h-3.5 w-3.5" />
          {t('video_detection.export_word', { defaultValue: 'Word' })}
        </Button>
        <Button variant="outline" size="sm" className="gap-1.5" onClick={exportMd} data-testid="aivid-export-md">
          <Download className="h-3.5 w-3.5" />
          {t('video_detection.export_markdown', { defaultValue: 'Markdown' })}
        </Button>
        <Button variant="outline" size="sm" className="gap-1.5" onClick={exportJson} data-testid="aivid-export">
          <Download className="h-3.5 w-3.5" />
          {t('video_detection.export_json', { defaultValue: 'JSON' })}
        </Button>
      </div>
    </div>
  );
}

/** Localized labels handed to the report builders (exports follow UI locale). */
function buildReportLabels(t: ReturnType<typeof useTranslation>['t']): ReportLabels {
  return {
    title: t('video_detection.title', { defaultValue: 'AI Video Detection Report' }),
    generated: t('video_detection.report_generated', { defaultValue: 'Generated' }),
    verdict: t('video_detection.report_verdict', { defaultValue: 'Verdict' }),
    score: t('video_detection.report_score', { defaultValue: 'Estimated AI-likelihood' }),
    framesAnalyzed: t('video_detection.report_frames', { defaultValue: 'Frames analysed' }),
    tiersHeading: t('video_detection.tiers_heading', { defaultValue: 'How this was analyzed' }),
    tierNames: {
      provenance: t('video_detection.tier_provenance', { defaultValue: 'Provenance (C2PA metadata)' }),
      onnx_clip: t('video_detection.tier_onnx', { defaultValue: 'On-device frame model' }),
      vision_llm: t('video_detection.tier_vision', { defaultValue: 'Vision-model review' }),
      audio_llm: t('video_detection.tier_audio', { defaultValue: 'Audio-track review' }),
    },
    tierStatus: {
      ran: t('video_detection.tier_ran', { defaultValue: 'Ran' }),
      skipped: t('video_detection.tier_skipped', { defaultValue: 'Not needed' }),
      unavailable: t('video_detection.tier_unavailable', { defaultValue: 'Unavailable' }),
    },
    tierNotes: {
      no_audio_stream: t('video_detection.tier_no_audio', { defaultValue: 'No audio track' }),
      user_disabled: t('video_detection.tier_user_off', { defaultValue: 'Turned off' }),
    },
    segmentsHeading: t('video_detection.segments_heading', { defaultValue: 'Flagged segments' }),
    noSegments: t('video_detection.no_segments', {
      defaultValue: 'No sustained machine-like segments were flagged in the sampled frames.',
    }),
    evidenceHeading: t('video_detection.evidence_heading', { defaultValue: 'What the vision model noticed' }),
    provenanceLine: t('video_detection.provenance_body', {
      generator: '{generator}',
      defaultValue:
        'This file carries a C2PA content-credentials manifest signed by {generator}, a known AI generator. This is the strongest available signal — though manifests can be edited or stripped.',
    }),
    caveatHeading: t('video_detection.caveats_heading', { defaultValue: 'How to read this result' }),
    caveat: t('video_detection.what_this_means', {
      defaultValue:
        'This is a probabilistic signal, not a verdict. Frame sampling can miss short or partially generated segments — never treat this as proof that a video is or is not AI-generated.',
    }),
  };
}

// ── Error panel ───────────────────────────────────────────────────────────────

interface ErrorPanelProps {
  state: DetectState;
  planName: string;
}

function ErrorPanel({ state, planName }: ErrorPanelProps) {
  const { t } = useTranslation('tools');
  const code = state.errorCode ?? 'UNKNOWN';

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

// ── YouTube thumbnail quick-check (proxy-free preview) ────────────────────────

type ThumbPhase = 'idle' | 'checking' | 'done' | 'error';

function ThumbnailQuickCheck() {
  const { t } = useTranslation('tools');
  const [url, setUrl] = useState('');
  const [phase, setPhase] = useState<ThumbPhase>('idle');
  const [result, setResult] = useState<ThumbnailCheckResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const submit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const trimmed = url.trim();
      if (!trimmed || phase === 'checking') return;
      setPhase('checking');
      setResult(null);
      setErrorMsg(null);
      try {
        const r = await checkYoutubeThumbnail(trimmed);
        setResult(r);
        setPhase('done');
      } catch (err) {
        const code = err instanceof VideoDetectError ? err.code : 'UNKNOWN';
        setErrorMsg(
          t(`errors.${code}`, {
            defaultValue: err instanceof Error ? err.message : 'Could not check that link.',
          }),
        );
        setPhase('error');
      }
    },
    [url, phase, t],
  );

  const aiPercent = result ? toPercent(result.pAi) : 0;
  const band = result ? result.verdict : 'uncertain';
  const bandLabel =
    band === 'likely-ai'
      ? t('video_detection.verdict_likely_ai', { defaultValue: 'Likely AI-generated' })
      : band === 'likely-real'
        ? t('video_detection.verdict_likely_real', { defaultValue: 'Likely real' })
        : t('video_detection.verdict_uncertain', { defaultValue: 'Uncertain' });

  return (
    <Card data-testid="aivid-thumbcheck">
      <CardHeader className="space-y-1.5">
        <CardTitle className="flex items-center gap-2 text-base">
          <Youtube className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          {t('video_detection.thumb_heading', { defaultValue: 'Quick thumbnail check' })}
        </CardTitle>
        <CardDescription>
          {t('video_detection.thumb_intro', {
            defaultValue:
              "Paste a YouTube or TikTok link for an instant read on its thumbnail — no download needed. This checks the thumbnail image only, not the full video; upload the file above for a full frame-by-frame analysis.",
          })}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form onSubmit={submit} className="flex flex-col gap-2 sm:flex-row">
          <Input
            type="url"
            inputMode="url"
            data-testid="aivid-thumb-url"
            placeholder={t('video_detection.thumb_placeholder', {
              defaultValue: 'YouTube, Shorts, or TikTok link…',
            })}
            value={url}
            disabled={phase === 'checking'}
            onChange={(ev) => setUrl(ev.target.value)}
            className="flex-1"
          />
          <Button
            type="submit"
            className="gap-1.5"
            disabled={!url.trim() || phase === 'checking'}
            data-testid="aivid-thumb-run"
          >
            {phase === 'checking' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ScanSearch className="h-4 w-4" />
            )}
            {phase === 'checking'
              ? t('video_detection.thumb_checking', { defaultValue: 'Checking…' })
              : t('video_detection.thumb_cta', { defaultValue: 'Check thumbnail' })}
          </Button>
        </form>

        {phase === 'error' && errorMsg ? (
          <Alert variant="destructive" data-testid="aivid-thumb-error">
            <AlertDescription>{errorMsg}</AlertDescription>
          </Alert>
        ) : null}

        {phase === 'done' && result ? (
          <div className="space-y-3" data-testid="aivid-thumb-result">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <img
                src={result.thumbnailUrl}
                alt={t('video_detection.thumb_alt', { defaultValue: 'Video thumbnail' })}
                className="w-full max-w-[240px] rounded-md border border-border"
                loading="lazy"
              />
              <div className="space-y-2">
                <Badge
                  variant="outline"
                  className={cn(
                    'px-2.5 py-0.5 text-[0.8rem]',
                    band === 'likely-ai' && 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300',
                    band === 'likely-real' &&
                      'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
                    band === 'uncertain' &&
                      'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300',
                  )}
                >
                  {bandLabel}
                </Badge>
                <p className="text-sm text-muted-foreground">
                  {t('video_detection.thumb_readout', {
                    ai: aiPercent,
                    defaultValue: 'Thumbnail AI-likelihood: {ai}%',
                  })}
                </p>
              </div>
            </div>
            <Alert className="border-primary/30 bg-primary/5 [&>svg]:text-primary">
              <Info className="h-4 w-4" aria-hidden="true" />
              <AlertDescription className="text-muted-foreground">
                {t('video_detection.thumb_caveat', {
                  defaultValue:
                    'This is the thumbnail only — often a custom image, not a real frame. For a real verdict on the video itself, upload the file above.',
                })}
              </AlertDescription>
            </Alert>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

// ── Detector shell (modes + run + result) ────────────────────────────────────

interface DetectorShellProps {
  toolFullSlug: string;
}

function DetectorShell({ toolFullSlug }: DetectorShellProps) {
  const { t } = useTranslation('tools');
  const { name: planName, planKey, isLoaded: planLoaded } = usePlan();
  const { state, runUpload, runYoutube, reset } = useAsyncVideoDetection();

  const [file, setFile] = useState<File | null>(null);
  const [youtubeUrl, setYoutubeUrl] = useState('');
  // Analysis options: video-frame + vision review are the always-on core;
  // the audio-track tier is the user's choice (default ON — fusion wins).
  const [analyzeAudio, setAnalyzeAudio] = useState(true);
  const recordedJobRef = useRef<string | null>(null);

  const gated = planLoaded && !PRO_SATISFYING_PLANS.has(planKey);
  const busy = BUSY_PHASES.includes(state.phase);

  // Record a compact history entry once per completed job.
  useEffect(() => {
    if (state.phase === 'done' && state.result && state.jobId && recordedJobRef.current !== state.jobId) {
      recordedJobRef.current = state.jobId;
      recordToolRun(toolFullSlug, {
        inputSnapshot: {
          source: 'upload',
          filename: file?.name ?? 'video',
        },
        outputSnapshot: {
          data: {
            aiProbability: state.result.aiProbability,
            anomalyCount: state.result.anomalies.length,
          },
        },
      });
    }
  }, [state.phase, state.result, state.jobId, toolFullSlug, file]);

  const submitUpload = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      if (!file || gated || busy) return;
      void runUpload(file, { analyzeAudio });
    },
    [file, gated, busy, runUpload, analyzeAudio],
  );

  const submitYoutube = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const trimmed = youtubeUrl.trim();
      if (!trimmed || gated || busy) return;
      void runYoutube(trimmed);
    },
    [youtubeUrl, gated, busy, runYoutube],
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
                "Upload a video to check whether it's AI-generated. Works for any video from any source — a YouTube download, an Instagram or TikTok clip, a screen recording, or a video straight off your phone.",
            })}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={submitUpload} className="space-y-4">
            <VideoDropzone file={file} onFile={setFile} disabled={busy || gated} />

            {/* Analysis options — what this run will examine. */}
            <fieldset
              className="space-y-2 rounded-md border border-border bg-muted/20 p-3"
              data-testid="aivid-options"
            >
              <legend className="px-1 text-xs font-medium text-muted-foreground">
                {t('video_detection.analysis_options', { defaultValue: 'Analysis options' })}
              </legend>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium">
                    {t('video_detection.option_video_label', { defaultValue: 'Video frame analysis' })}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {t('video_detection.option_video_help', {
                      defaultValue: 'Frame sampling, provenance scan, and vision-model review — always on.',
                    })}
                  </p>
                </div>
                <Switch checked disabled aria-label={t('video_detection.option_video_label', { defaultValue: 'Video frame analysis' })} />
              </div>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium">
                    {t('video_detection.option_audio_label', { defaultValue: 'Audio-track analysis' })}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {t('video_detection.option_audio_help', {
                      defaultValue: 'Checks the soundtrack for voice-clone and synthetic-audio tells, fused into the verdict.',
                    })}
                  </p>
                </div>
                <Switch
                  checked={analyzeAudio}
                  onCheckedChange={setAnalyzeAudio}
                  disabled={busy || gated}
                  data-testid="aivid-option-audio"
                  aria-label={t('video_detection.option_audio_label', { defaultValue: 'Audio-track analysis' })}
                />
              </div>
            </fieldset>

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

          {/* Full YouTube analysis via the residential home-worker (downloads on
              a residential IP, then runs the same frame+audio pipeline). */}
          <div className="space-y-2 rounded-md border border-dashed border-border bg-muted/10 p-3">
            <Label htmlFor="aivid-yt-url" className="flex items-center gap-1.5">
              <Youtube className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              {t('video_detection.youtube_full_label', { defaultValue: 'Or analyze a YouTube link' })}
            </Label>
            <p className="text-xs text-muted-foreground">
              {t('video_detection.youtube_full_help', {
                defaultValue:
                  'Paste a YouTube URL — it downloads through the residential worker and gets the same full frame + audio analysis. (For an instant, no-download peek, use the thumbnail check below.)',
              })}
            </p>
            <form onSubmit={submitYoutube} className="flex flex-col gap-2 sm:flex-row">
              <Input
                id="aivid-yt-url"
                data-testid="aivid-yt-url"
                type="url"
                inputMode="url"
                placeholder={t('video_detection.youtube_placeholder', {
                  defaultValue: 'https://www.youtube.com/watch?v=…',
                })}
                value={youtubeUrl}
                disabled={busy || gated}
                onChange={(e) => setYoutubeUrl(e.target.value)}
                className="flex-1"
              />
              <Button
                type="submit"
                variant="secondary"
                className="gap-1.5"
                disabled={!youtubeUrl.trim() || busy || gated}
                data-testid="aivid-run-youtube"
              >
                <ScanSearch className="h-4 w-4" />
                {t('video_detection.youtube_full_cta', { defaultValue: 'Analyze link' })}
              </Button>
            </form>
          </div>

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

      {/* Proxy-free convenience: an instant thumbnail read for a YouTube link.
          Not plan-gated (it's a free image-detector check) — a nudge toward the
          full upload analysis above. */}
      <ThumbnailQuickCheck />

      {busy ? <StatusPanel state={state} /> : null}

      {state.phase === 'error' ? (
        <ErrorPanel state={state} planName={planName} />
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
                if (file) void runUpload(file, { analyzeAudio });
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
              <ResultDashboard result={state.result} sourceName={file?.name} />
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
