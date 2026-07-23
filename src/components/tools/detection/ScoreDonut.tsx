// ScoreDonut — pure inline-SVG donut (NO chart library) for the document-level
// AI/Human split. Two arcs derived from `aiPercent`; the center shows the
// dominant estimate + the neutral band word. Inconclusive renders a neutral
// ring with no confident read (product rule: never a binary verdict).
//
// A11y: the wrapper is role="img" with an aria-label stating BOTH percentages
// and that this is a proxy estimate; inner text is aria-hidden to avoid a
// double read. Animation is skipped entirely under prefers-reduced-motion.

import { memo, useEffect, useState } from 'react';

import { cn } from '@/lib/utils';
import { DONUT_STROKE } from './bucketStyles';

export interface ScoreDonutProps {
  /** Document AI-likelihood [0,100]. */
  aiPercent: number;
  /** Complement of aiPercent [0,100]. */
  humanPercent: number;
  /** Which side to center on; null → inconclusive (neutral render). */
  dominant: 'ai' | 'human' | null;
  /** Neutral band word shown under the number. */
  bandLabel: string;
  /** Accessible full-sentence description (already localised by the caller). */
  ariaLabel: string;
  /** True → no entrance animation. */
  reducedMotion?: boolean;
  /** Whether the result is inconclusive (drives the neutral center glyph). */
  inconclusive?: boolean;
  /** Pixel size of the square donut. */
  size?: number;
}

// Fixed 100-unit geometry; the SVG scales to `size` px via width/height.
const R = 42;
const STROKE = 10;
const C = 2 * Math.PI * R; // circumference

function ScoreDonutImpl({
  aiPercent,
  humanPercent,
  dominant,
  bandLabel,
  ariaLabel,
  reducedMotion = false,
  inconclusive = false,
  size = 176,
}: ScoreDonutProps) {
  // progress 0→1 drives the entrance sweep. Start at 1 when reduced-motion so we
  // render at the target with no transition.
  const [progress, setProgress] = useState(reducedMotion ? 1 : 0);
  useEffect(() => {
    if (reducedMotion) {
      setProgress(1);
      return;
    }
    const id = requestAnimationFrame(() => setProgress(1));
    return () => cancelAnimationFrame(id);
  }, [reducedMotion, aiPercent, humanPercent]);

  const aiLen = (C * aiPercent) / 100;
  const humanLen = (C * humanPercent) / 100;
  const arcTransition = reducedMotion ? undefined : 'stroke-dasharray 700ms ease-out';

  // Always show a number — an uncertain result still has a measured
  // AI-likelihood, and a bare "—" reads as "no result" (users asked to see the
  // percentage). Uncertain keeps the muted color + neutral ring so the number
  // never reads as a confident verdict; a confident band shows the dominant side.
  const centerNumber =
    inconclusive || dominant === null
      ? `${aiPercent}%`
      : `${dominant === 'ai' ? aiPercent : humanPercent}%`;

  return (
    <div
      role="img"
      aria-label={ariaLabel}
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 100 100" width={size} height={size} className="-rotate-90" aria-hidden="true">
        {/* Track */}
        <circle
          cx="50"
          cy="50"
          r={R}
          fill="none"
          strokeWidth={STROKE}
          className="stroke-muted"
        />
        {inconclusive || dominant === null ? (
          // Neutral partial ring — signals "no confident read" without a verdict.
          <circle
            cx="50"
            cy="50"
            r={R}
            fill="none"
            strokeWidth={STROKE}
            strokeLinecap="round"
            className={DONUT_STROKE.neutral}
            style={{ strokeDasharray: `${C * 0.25 * progress} ${C}`, transition: arcTransition }}
          />
        ) : (
          <>
            {/* Human arc first, from top (12 o'clock) going clockwise. */}
            <circle
              cx="50"
              cy="50"
              r={R}
              fill="none"
              strokeWidth={STROKE}
              className={DONUT_STROKE.human}
              style={{ strokeDasharray: `${humanLen * progress} ${C}`, transition: arcTransition }}
            />
            {/* AI arc begins where the human arc ends (offset by -humanLen). */}
            <circle
              cx="50"
              cy="50"
              r={R}
              fill="none"
              strokeWidth={STROKE}
              className={DONUT_STROKE.ai}
              style={{
                strokeDasharray: `${aiLen * progress} ${C}`,
                strokeDashoffset: -humanLen * progress,
                transition: arcTransition,
              }}
            />
          </>
        )}
      </svg>

      {/* Center readout — decorative; the accessible text lives in aria-label. */}
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center" aria-hidden="true">
        <span
          className={cn(
            'font-semibold tabular-nums leading-none',
            inconclusive || dominant === null ? 'text-muted-foreground' : 'text-foreground',
          )}
          style={{ fontSize: size * 0.24 }}
        >
          {centerNumber}
        </span>
        {/* Label must fit INSIDE the ring's inner circle (~70% of the box) —
            wider text visually collides with the arc (long band labels clip). */}
        <span
          className="mt-1 max-w-[58%] break-words text-xs font-medium leading-tight text-muted-foreground"
          style={{ fontSize: Math.max(10, size * 0.07) }}
        >
          {bandLabel}
        </span>
      </div>
    </div>
  );
}

export const ScoreDonut = memo(ScoreDonutImpl);
