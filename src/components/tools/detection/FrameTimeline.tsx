// FrameTimeline — pure inline-SVG (NO chart library) timeline of per-frame
// AI-likelihood for the AI Video Detector. Renders `frames[].pAi` over time as
// a sparkline + soft area fill, shades the flagged segments (runs of
// machine-like frames), and marks LLM-adjudicated frames with a distinct
// dotted-ring dot.
//
// Product invariant: this is a probability surface, not a verdict — colors are
// deliberately muted (amber shading for flagged spans, neutral line) and every
// page that renders this also renders the always-visible caveat panel.
//
// A11y: the wrapper is role="img" with an aria-label summarizing the frame
// count, flagged spans, and the proxy nature; the SVG internals are
// aria-hidden. A small text legend below the plot is real text (screen-reader
// visible) rather than SVG.

import { memo, useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import type { VideoFlaggedSegment, VideoFrameScore } from './video-types';

export interface FrameTimelineProps {
  /** Per-frame scores, any order (sorted internally by t). */
  frames: VideoFrameScore[];
  /** Flagged (machine-like) segments to shade. */
  segments: VideoFlaggedSegment[];
  /** Clip duration in seconds; defaults to the last frame timestamp. */
  durationS?: number;
}

// Fixed internal geometry — the SVG scales responsively via width 100%.
const W = 640;
const H = 170;
const PAD_L = 34;
const PAD_R = 10;
const PAD_T = 10;
const PAD_B = 24;
const PLOT_W = W - PAD_L - PAD_R;
const PLOT_H = H - PAD_T - PAD_B;

/** Frame-level flag threshold used by the processor's segment finder. */
const FLAG_THRESHOLD = 0.65;

function formatTime(s: number): string {
  const total = Math.max(0, Math.round(s));
  const m = Math.floor(total / 60);
  const sec = total % 60;
  return `${m}:${String(sec).padStart(2, '0')}`;
}

function FrameTimelineImpl({ frames, segments, durationS }: FrameTimelineProps) {
  const { t } = useTranslation('tools');

  const ordered = useMemo(() => [...frames].sort((a, b) => a.t - b.t), [frames]);

  const maxT = Math.max(
    durationS ?? 0,
    ordered.length > 0 ? ordered[ordered.length - 1]!.t : 0,
    1,
  );

  const x = (time: number) => PAD_L + (Math.min(time, maxT) / maxT) * PLOT_W;
  const y = (pAi: number) => PAD_T + (1 - Math.min(1, Math.max(0, pAi))) * PLOT_H;

  const linePath = useMemo(() => {
    if (ordered.length === 0) return '';
    return ordered
      .map((f, i) => `${i === 0 ? 'M' : 'L'}${x(f.t).toFixed(1)},${y(f.pAi).toFixed(1)}`)
      .join(' ');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ordered, maxT]);

  const areaPath = useMemo(() => {
    if (ordered.length === 0) return '';
    const base = y(0).toFixed(1);
    const first = ordered[0]!;
    const last = ordered[ordered.length - 1]!;
    return (
      `M${x(first.t).toFixed(1)},${base} ` +
      ordered.map((f) => `L${x(f.t).toFixed(1)},${y(f.pAi).toFixed(1)}`).join(' ') +
      ` L${x(last.t).toFixed(1)},${base} Z`
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ordered, maxT]);

  const llmFrames = useMemo(() => ordered.filter((f) => f.llm), [ordered]);

  if (ordered.length === 0) return null;

  const ariaLabel = t('video_detection.timeline_aria', {
    frames: ordered.length,
    segments: segments.length,
    defaultValue:
      'Frame timeline: {frames} sampled frames, {segments} flagged segments. Per-frame AI-likelihood over time — a probabilistic signal, not a verdict.',
  });

  return (
    <figure role="img" aria-label={ariaLabel} className="space-y-2">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full"
        aria-hidden="true"
        focusable="false"
      >
        {/* Plot frame + gridlines at 0 / 0.5 / 1. */}
        {[0, 0.5, 1].map((v) => (
          <g key={v}>
            <line
              x1={PAD_L}
              x2={W - PAD_R}
              y1={y(v)}
              y2={y(v)}
              className="stroke-border"
              strokeWidth={v === 0.5 ? 0.5 : 1}
            />
            <text
              x={PAD_L - 6}
              y={y(v) + 3}
              textAnchor="end"
              className="fill-muted-foreground"
              fontSize={9}
            >
              {v}
            </text>
          </g>
        ))}

        {/* Flagged segments: muted amber shading across the plot height. */}
        {segments.map((s, i) => (
          <rect
            key={`${s.startS}-${i}`}
            x={x(s.startS)}
            y={PAD_T}
            width={Math.max(2, x(s.endS) - x(s.startS))}
            height={PLOT_H}
            className="fill-amber-500/20 dark:fill-amber-400/20"
          />
        ))}

        {/* Flag-threshold guide (the processor's per-frame flag line). */}
        <line
          x1={PAD_L}
          x2={W - PAD_R}
          y1={y(FLAG_THRESHOLD)}
          y2={y(FLAG_THRESHOLD)}
          strokeDasharray="4 3"
          className="stroke-amber-500/60 dark:stroke-amber-400/60"
          strokeWidth={1}
        />

        {/* Score area + line. */}
        <path d={areaPath} className="fill-foreground/10" />
        <path d={linePath} fill="none" className="stroke-foreground/70" strokeWidth={1.5} />

        {/* Per-frame dots; LLM-adjudicated frames get a dotted primary ring. */}
        {ordered.map((f, i) => (
          <circle
            key={`f-${i}`}
            cx={x(f.t)}
            cy={y(f.pAi)}
            r={1.7}
            className={f.source === 'scene' ? 'fill-foreground/80' : 'fill-foreground/50'}
          />
        ))}
        {llmFrames.map((f, i) => (
          <circle
            key={`llm-${i}`}
            cx={x(f.t)}
            cy={y(f.pAi)}
            r={4}
            fill="none"
            strokeDasharray="2 2"
            className="stroke-primary"
            strokeWidth={1.4}
          />
        ))}

        {/* X-axis time labels: start / middle / end. */}
        {[0, maxT / 2, maxT].map((time, i) => (
          <text
            key={`t-${i}`}
            x={x(time)}
            y={H - 8}
            textAnchor={i === 0 ? 'start' : i === 2 ? 'end' : 'middle'}
            className="fill-muted-foreground"
            fontSize={9}
          >
            {formatTime(time)}
          </text>
        ))}
      </svg>

      <figcaption className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-full bg-foreground/50" aria-hidden="true" />
          {t('video_detection.legend_frame', { defaultValue: 'Sampled frame' })}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="inline-block h-2.5 w-2.5 rounded-full border border-dashed border-primary"
            aria-hidden="true"
          />
          {t('video_detection.legend_llm', { defaultValue: 'Vision-model reviewed' })}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="inline-block h-2.5 w-2.5 rounded-[2px] bg-amber-500/30 dark:bg-amber-400/30"
            aria-hidden="true"
          />
          {t('video_detection.legend_flagged', { defaultValue: 'Flagged segment' })}
        </span>
      </figcaption>
    </figure>
  );
}

export const FrameTimeline = memo(FrameTimelineImpl);
