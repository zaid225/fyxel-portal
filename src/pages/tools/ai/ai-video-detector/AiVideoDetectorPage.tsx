// AI Video Detector (ai.video_detection) — LIVE Batch V path.
//
// Flow: pick a video → presigned upload to the node media platform
// (initUpload → uploadBytesToR2 → completeUpload) → createJob 'video_detect' →
// poll getJob until terminal (all via useVideoDetection) → render the
// VideoDetectorResult from JobView.result: ternary verdict + pAi donut +
// per-frame FrameTimeline with flagged segments + signals + an ALWAYS-visible
// caveat panel + a report-JSON export.
//
// HARD RULES:
//   • NO binary "AI / real" verdict anywhere — ternary verdict + always-visible
//     caveat (product invariant).
//   • Plan-gated (tool row plan_gate=pro): free/starter users see an upgrade
//     panel; the node API enforces the real gate at job-create time regardless.
//   • All display strings via t() (single-brace ICU). Module-level
//     sub-components only (no inline components inside render).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Download, RefreshCw, Rocket, ScanSearch, Info } from 'lucide-react';

import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { ScoreDonut } from '@/components/tools/detection/ScoreDonut';
import { SignalBars } from '@/components/tools/detection/SignalBars';
import { FrameTimeline } from '@/components/tools/detection/FrameTimeline';
import {
  type VideoDetectorResult,
  type VideoVerdict,
} from '@/components/tools/detection/video-types';
import {
  DEFAULT_VIDEO_DETECT_PARAMS,
  useVideoDetection,
  type VideoDetectionState,
} from '@/hooks/useVideoDetection';
import { usePlan } from '@/hooks/usePlan';
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion';
import { recordToolRun } from '@/lib/sharing/share-snapshot';
import { downloadBlob } from '@/lib/tools/export-text';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

// Plans that satisfy the tool's `plan_gate: 'pro'` (slug-keyed, per usePlan's
// "prefer planKey over name" contract).
const PRO_SATISFYING_PLANS = new Set(['pro', 'pro_plus', 'team']);

const REPORT_FILENAME = 'ai-video-detection-report.json';

// ── Verdict badge (ternary; never binary) ────────────────────────────────────

const VERDICT_STYLES: Record<VideoVerdict, string> = {
  'likely-ai': 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  uncertain: 'border-border bg-muted text-muted-foreground',
  'likely-real': 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
};

interface VerdictBadgeProps {
  verdict: VideoVerdict;
}

function VerdictBadge({ verdict }: VerdictBadgeProps) {
  const { t } = useTranslation('tools');
  const label =
    verdict === 'likely-ai'
      ? t('video_detection.verdict_likely_ai', { defaultValue: 'Likely AI-generated' })
      : verdict === 'likely-real'
        ? t('video_detection.verdict_likely_real', { defaultValue: 'Likely real' })
        : t('video_detection.verdict_uncertain', { defaultValue: 'Uncertain' });
  return (
    <Badge variant="outline" className={VERDICT_STYLES[verdict]} data-testid="aivid-verdict">
      {label}
    </Badge>
  );
}

// ── Always-visible caveat panel (video-specific wording) ─────────────────────

interface VideoCaveatsPanelProps {
  caveat: string;
}

function VideoCaveatsPanel({ caveat }: VideoCaveatsPanelProps) {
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
      {caveat ? <p className="text-sm text-muted-foreground">{caveat}</p> : null}
    </section>
  );
}

// ── Plan gate (plan_gate=pro; node API enforces the real gate server-side) ──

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

// ── Flagged segments list ────────────────────────────────────────────────────

function formatClock(s: number): string {
  const total = Math.max(0, Math.round(s));
  const m = Math.floor(total / 60);
  const sec = total % 60;
  return `${m}:${String(sec).padStart(2, '0')}`;
}

interface FlaggedSegmentListProps {
  result: VideoDetectorResult;
}

function FlaggedSegmentList({ result }: FlaggedSegmentListProps) {
  const { t } = useTranslation('tools');
  if (result.flaggedSegments.length === 0) {
    return (
      <p className="text-sm text-muted-foreground" data-testid="aivid-no-segments">
        {t('video_detection.no_segments', {
          defaultValue: 'No sustained machine-like segments were flagged in the sampled frames.',
        })}
      </p>
    );
  }
  return (
    <ul className="space-y-2" data-testid="aivid-segments">
      {result.flaggedSegments.map((seg, i) => (
        <li
          key={`${seg.startS}-${i}`}
          className="flex flex-wrap items-baseline justify-between gap-2 rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-sm"
        >
          <span className="font-medium tabular-nums">
            {formatClock(seg.startS)} – {formatClock(seg.endS)}
          </span>
          <span className="text-xs text-muted-foreground">
            {t('video_detection.segment_meta', {
              frames: seg.frameCount,
              pai: Math.round(seg.meanPAi * 100),
              defaultValue: '{frames} frames · mean AI-likelihood {pai}%',
            })}
          </span>
        </li>
      ))}
    </ul>
  );
}

// ── Result dashboard ─────────────────────────────────────────────────────────

interface VideoDetectionDashboardProps {
  result: VideoDetectorResult;
  downloadUrl?: string;
  downloadName?: string;
}

function VideoDetectionDashboard({
  result,
  downloadUrl,
  downloadName,
}: VideoDetectionDashboardProps) {
  const { t } = useTranslation('tools');
  const reducedMotion = usePrefersReducedMotion();

  const aiPercent = Math.round(result.pAi * 100);
  const humanPercent = 100 - aiPercent;
  const dominant: 'ai' | 'human' | null =
    result.verdict === 'likely-ai' ? 'ai' : result.verdict === 'likely-real' ? 'human' : null;
  const verdictLabel =
    result.verdict === 'likely-ai'
      ? t('video_detection.verdict_likely_ai', { defaultValue: 'Likely AI-generated' })
      : result.verdict === 'likely-real'
        ? t('video_detection.verdict_likely_real', { defaultValue: 'Likely real' })
        : t('video_detection.verdict_uncertain', { defaultValue: 'Uncertain' });

  // Only [0,1]-scale diagnostics feed SignalBars (its unknown-key fallback
  // assumes a ratio); the counts are rendered as plain meta text instead.
  const ratioSignals = useMemo(() => {
    const out: Record<string, number> = {
      trimmed_mean: result.aggregation.trimmedMean,
      p80: result.aggregation.p80,
    };
    for (const [k, v] of Object.entries(result.signals)) {
      if (v >= 0 && v <= 1 && !(k in out)) out[k] = v;
    }
    return out;
  }, [result]);

  const exportReport = useCallback(() => {
    downloadBlob(
      downloadName ?? REPORT_FILENAME,
      JSON.stringify(result, null, 2),
      'application/json',
    );
  }, [result, downloadName]);

  return (
    <div className="space-y-8" data-testid="aivid-result">
      <div className="flex flex-col-reverse items-start gap-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-3">
          <VerdictBadge verdict={result.verdict} />
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span>
              {t('video_detection.meta_frames', {
                count: result.aggregation.framesAnalyzed,
                defaultValue: '{count, plural, one {# frame analysed} other {# frames analysed}}',
              })}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {t('video_detection.meta_llm_frames', {
                count: result.aggregation.llmFramesUsed,
                defaultValue:
                  '{count, plural, =0 {no vision-model review} one {# frame vision-reviewed} other {# frames vision-reviewed}}',
              })}
            </span>
            <span aria-hidden="true">·</span>
            <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.7rem] text-muted-foreground">
              {result.version}
            </span>
          </div>
        </div>

        <ScoreDonut
          aiPercent={aiPercent}
          humanPercent={humanPercent}
          dominant={dominant}
          bandLabel={verdictLabel}
          ariaLabel={t('video_detection.donut_aria', {
            ai: aiPercent,
            human: humanPercent,
            defaultValue:
              'Estimated AI-likelihood {ai} percent, human-likelihood {human} percent for this video. This is a probabilistic proxy, not a verdict.',
          })}
          reducedMotion={reducedMotion}
          inconclusive={result.verdict === 'uncertain'}
        />
      </div>

      <section className="space-y-3" aria-labelledby="aivid-frames-heading">
        <h3 id="aivid-frames-heading" className="text-sm font-medium text-muted-foreground">
          {t('video_detection.frames_heading', { defaultValue: 'Frame timeline' })}
        </h3>
        <FrameTimeline frames={result.frames} segments={result.flaggedSegments} />
      </section>

      <section className="space-y-3" aria-labelledby="aivid-segments-heading">
        <h3 id="aivid-segments-heading" className="text-sm font-medium text-muted-foreground">
          {t('video_detection.segments_heading', { defaultValue: 'Flagged segments' })}
        </h3>
        <FlaggedSegmentList result={result} />
      </section>

      {Object.keys(ratioSignals).length > 0 ? <SignalBars signals={ratioSignals} /> : null}

      <VideoCaveatsPanel caveat={result.caveat} />

      <div className="flex flex-wrap items-center gap-2">
        {downloadUrl ? (
          <Button asChild variant="outline" size="sm" className="gap-1.5">
            <a href={downloadUrl} download={downloadName ?? REPORT_FILENAME}>
              <Download className="h-3.5 w-3.5" />
              {t('video_detection.export_cta', { defaultValue: 'Download report (JSON)' })}
            </a>
          </Button>
        ) : (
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
        )}
      </div>
    </div>
  );
}

// ── Compact history snapshot (no frame arrays — 4KB heavy-string guard) ─────

function compactSnapshot(result: VideoDetectorResult): Record<string, unknown> {
  return {
    version: result.version,
    verdict: result.verdict,
    pAi: result.pAi,
    confidence: result.confidence,
    framesAnalyzed: result.aggregation.framesAnalyzed,
    llmFramesUsed: result.aggregation.llmFramesUsed,
    flaggedSegmentCount: result.flaggedSegments.length,
    flaggedSegments: result.flaggedSegments.slice(0, 5).map((s) => ({
      startS: s.startS,
      endS: s.endS,
      meanPAi: s.meanPAi,
    })),
    caveat: result.caveat,
    ...(result.cost_usd !== undefined ? { cost_usd: result.cost_usd } : {}),
  };
}

// ── Detector shell (upload + progress + result) ──────────────────────────────

interface VideoDetectorShellProps {
  toolFullSlug: string;
}

const BUSY_PHASES: VideoDetectionState['phase'][] = ['uploading', 'queued', 'processing'];

function VideoDetectorShell({ toolFullSlug }: VideoDetectorShellProps) {
  const { t } = useTranslation('tools');
  const { planKey, isLoaded: planLoaded } = usePlan();
  const { state, run, reset } = useVideoDetection();
  const [file, setFile] = useState<File | null>(null);
  const recordedJobRef = useRef<string | null>(null);

  const gated = planLoaded && !PRO_SATISFYING_PLANS.has(planKey);
  const busy = BUSY_PHASES.includes(state.phase);

  // History entry on completion (once per job) — compact snapshot only.
  useEffect(() => {
    if (
      state.phase === 'completed' &&
      state.result &&
      state.jobId &&
      recordedJobRef.current !== state.jobId
    ) {
      recordedJobRef.current = state.jobId;
      recordToolRun(toolFullSlug, {
        inputSnapshot: {
          filename: file?.name ?? 'video',
          sizeBytes: file?.size ?? 0,
          params: { ...DEFAULT_VIDEO_DETECT_PARAMS },
        },
        outputSnapshot: { data: compactSnapshot(state.result) },
      });
    }
  }, [state.phase, state.result, state.jobId, toolFullSlug, file]);

  const onSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      if (!file || gated) return;
      void run(file, DEFAULT_VIDEO_DETECT_PARAMS);
    },
    [file, gated, run],
  );

  const onReset = useCallback(() => {
    setFile(null);
    reset();
  }, [reset]);

  const stageLabel =
    state.phase === 'uploading'
      ? t('video_detection.status_uploading', { defaultValue: 'Uploading video…' })
      : state.phase === 'queued'
        ? t('video_detection.status_queued', { defaultValue: 'Queued for analysis…' })
        : t('video_detection.status_processing', { defaultValue: 'Analyzing frames…' });

  return (
    <div className="space-y-6">
      {gated ? <ProGatePanel /> : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">
            {t('shell.input_heading', { defaultValue: 'Input' })}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="aivid-file">
                {t('video_detection.video_upload_label', { defaultValue: 'Upload a video' })}
              </Label>
              <Input
                id="aivid-file"
                data-testid="aivid-file"
                type="file"
                accept="video/*"
                disabled={busy || gated}
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
              {file ? (
                <p className="text-xs text-muted-foreground">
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
                    'MP4, WebM, or MOV. Analysis runs server-side — longer videos take longer.',
                })}
              </p>
            </div>

            <div className="flex items-center gap-3">
              <Button
                type="submit"
                size="lg"
                className="gap-2"
                disabled={!file || busy || gated}
                data-testid="aivid-run"
              >
                <ScanSearch className="h-4 w-4" />
                {busy
                  ? t('video_detection.analyzing', { defaultValue: 'Analyzing frames…' })
                  : t('video_detection.analyze', { defaultValue: 'Analyze video' })}
              </Button>
              {state.phase !== 'idle' ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={onReset}
                  disabled={state.phase === 'uploading'}
                >
                  {t('video_detection.reset_cta', { defaultValue: 'Start over' })}
                </Button>
              ) : null}
            </div>
          </form>
        </CardContent>
      </Card>

      {busy ? (
        <Card>
          <CardContent className="space-y-2 pt-6" data-testid="aivid-progress">
            <div className="flex justify-between text-sm">
              <span>{stageLabel}</span>
              <span className="tabular-nums text-muted-foreground">{state.progress}%</span>
            </div>
            <Progress value={state.progress} />
          </CardContent>
        </Card>
      ) : null}

      {state.phase === 'failed' ? (
        <Alert variant="destructive" data-testid="aivid-error">
          <AlertTitle>
            {t('video_detection.failed_title', { defaultValue: 'Analysis failed' })}
          </AlertTitle>
          {state.error ? (
            <AlertDescription className="break-words font-mono text-xs">
              {state.error}
            </AlertDescription>
          ) : null}
        </Alert>
      ) : null}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-lg">
            {t('video_detection.results_heading', { defaultValue: 'Detection result' })}
          </CardTitle>
          {state.phase === 'completed' && file ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => void run(file, DEFAULT_VIDEO_DETECT_PARAMS)}
              disabled={busy || gated}
              className="gap-2"
              data-testid="aivid-rerun"
            >
              <RefreshCw className="h-4 w-4" />
              {t('shell.regenerate', { defaultValue: 'Re-analyse' })}
            </Button>
          ) : null}
        </CardHeader>
        <CardContent>
          {state.phase === 'completed' && state.result ? (
            <VideoDetectionDashboard
              result={state.result}
              downloadUrl={state.downloadUrl}
              downloadName={state.downloadName}
            />
          ) : state.phase === 'completed' ? (
            <Alert data-testid="aivid-no-result">
              <AlertTitle>
                {t('video_detection.no_result_title', { defaultValue: 'No analysis payload' })}
              </AlertTitle>
              <AlertDescription>
                {t('video_detection.no_result_body', {
                  defaultValue:
                    'The job completed but returned no detection payload. Please try again.',
                })}
              </AlertDescription>
            </Alert>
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
      <VideoDetectorShell toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}
