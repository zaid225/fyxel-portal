// TierTimeline — the "Engines consulted" list for the image detector. One row
// per detection tier (provenance → onnx-clip → vision-llm) showing which
// engines actually ran, what each scored, and why the skipped ones skipped.
// Statuses are NEUTRAL (a skipped tier is normal operation — the vision model
// only runs in the uncertain band), so no alarm colors: status is conveyed by
// an icon + localized word, never red/green judgment.
//
// All display strings via t() (single-brace ICU). Module-level sub-components
// only. This file is NEW for the image detector — existing detection/
// components are reused elsewhere and stay untouched.

import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, CircleOff, AlertTriangle, CircleDashed } from 'lucide-react';

import type { ImageTierBreakdownEntry } from './image-types';

const STATUS_ICON: Record<ImageTierBreakdownEntry['status'], typeof CheckCircle2> = {
  ran: CheckCircle2,
  skipped: CircleDashed,
  unavailable: CircleOff,
  error: AlertTriangle,
};

interface TierRowProps {
  entry: ImageTierBreakdownEntry;
}

function TierRowImpl({ entry }: TierRowProps) {
  const { t } = useTranslation('tools');
  // Engine ids contain '-', which i18n keys avoid — normalise to '_'.
  const engineKey = entry.engine.replace(/-/g, '_');
  const engineLabel = t(`image_detection.engine_${engineKey}`, { defaultValue: entry.engine });
  const statusLabel = t(`image_detection.tier_status_${entry.status}`, {
    defaultValue: entry.status,
  });
  const StatusIcon = STATUS_ICON[entry.status];

  const scoreText =
    entry.pAi === null
      ? '—'
      : t('image_detection.tier_score', {
          value: Math.round(entry.pAi * 100),
          defaultValue: '{value}% AI-likelihood',
        });

  return (
    <li className="flex flex-col gap-1 rounded-md border border-border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <StatusIcon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="text-sm font-medium text-foreground">{engineLabel}</span>
          <span className="rounded bg-muted px-1.5 py-0.5 text-[0.7rem] font-medium text-muted-foreground">
            {statusLabel}
          </span>
        </div>
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="tabular-nums">{scoreText}</span>
          <span className="tabular-nums">
            {t('image_detection.tier_latency', {
              ms: entry.latencyMs,
              defaultValue: '{ms} ms',
            })}
          </span>
        </div>
      </div>
      {entry.notes.length > 0 ? (
        <p className="break-words font-mono text-[0.7rem] leading-relaxed text-muted-foreground">
          {entry.notes.join(' · ')}
        </p>
      ) : null}
    </li>
  );
}

const TierRow = memo(TierRowImpl);

export interface TierTimelineProps {
  entries: ImageTierBreakdownEntry[];
}

function TierTimelineImpl({ entries }: TierTimelineProps) {
  const { t } = useTranslation('tools');
  if (entries.length === 0) return null;

  return (
    <section className="space-y-3" aria-labelledby="image-detection-tiers-heading">
      <h3 id="image-detection-tiers-heading" className="text-sm font-medium text-muted-foreground">
        {t('image_detection.tiers_heading', { defaultValue: 'Engines consulted' })}
      </h3>
      <ul className="space-y-2">
        {entries.map((entry, i) => (
          <TierRow key={`${entry.engine}-${i}`} entry={entry} />
        ))}
      </ul>
    </section>
  );
}

export const TierTimeline = memo(TierTimelineImpl);
