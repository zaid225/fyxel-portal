// DetectionResult — the single entry component a page renders for detector-v2.
//
// It owns the DetectionProvider and is the ONLY context consumer among the
// visual pieces: it fans stable/primitive props out to `React.memo` children so
// a category toggle re-renders the heatmap but NOT the donut/badge/signals (see
// the edge-case notes in DetectionContext.tsx, case (e)).

import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/lib/utils';
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { DetectionProvider, useDetection } from './DetectionContext';
import { BUCKET_ORDER, BUCKET_PRESENTATION } from './bucketStyles';
import { BandBadge } from './BandBadge';
import { ScoreDonut } from './ScoreDonut';
import { SentenceHeatmap } from './SentenceHeatmap';
import { SignalBars } from './SignalBars';
import { CaveatsPanel } from './CaveatsPanel';
import type { DetectorV2Result, SentenceBucket } from './types';

export interface DetectionResultProps {
  /** The detector-v2 payload, or null for the empty state. */
  result: DetectorV2Result | null;
  /** The analysed source text (feeds the too-short guard). */
  inputText?: string;
}

/** Public entry: wraps the body in its own provider. */
export function DetectionResult({ result, inputText = '' }: DetectionResultProps) {
  return (
    <DetectionProvider result={result} inputText={inputText}>
      <DetectionResultBody />
    </DetectionProvider>
  );
}

function DetectionResultBody() {
  const { t } = useTranslation('tools');
  const reducedMotion = usePrefersReducedMotion();
  const { result, derived, activeCategories, setActiveCategories } = useDetection();

  const { aggregate, bucketCounts } = derived;

  // Stable array form of the active set for the multi-toggle group.
  const activeValues = useMemo(
    () => BUCKET_ORDER.filter((b) => activeCategories.has(b)),
    [activeCategories],
  );

  // ── Empty state ───────────────────────────────────────────────────────────
  if (!result || derived.sentenceCount === 0) {
    return (
      <div
        className="flex min-h-40 flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border p-8 text-center"
        data-testid="detector-empty"
      >
        <p className="text-sm font-medium text-foreground">
          {t('detector_v2.empty_title', { defaultValue: 'No analysis yet' })}
        </p>
        <p className="max-w-sm text-sm text-muted-foreground">
          {t('detector_v2.empty_body', {
            defaultValue: 'Paste text and run the detector to see a sentence-level breakdown here.',
          })}
        </p>
      </div>
    );
  }

  const bandLabel = t(`detector_v2.band_${result.band}`, { defaultValue: result.band });
  const donutAria = t('detector_v2.donut_aria', {
    ai: aggregate.aiPercent,
    human: aggregate.humanPercent,
    defaultValue:
      'Estimated AI-likelihood {ai} percent, human-likelihood {human} percent. This is a probabilistic proxy, not a verdict.',
  });

  return (
    <div className="space-y-8" data-testid="detector-result">
      {/* Summary: band + classification on the left, donut on the right. */}
      <div className="flex flex-col-reverse items-start gap-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <BandBadge band={result.band} classification={result.classification} />
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span>
              {t('detector_v2.meta_sentences', {
                count: derived.sentenceCount,
                defaultValue: '{count, plural, one {# sentence} other {# sentences}}',
              })}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {t('detector_v2.meta_words', {
                count: derived.wordCount,
                defaultValue: '{count, plural, one {# word} other {# words}}',
              })}
            </span>
            <span aria-hidden="true">·</span>
            <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.7rem] text-muted-foreground">
              {result.version}
            </span>
          </div>
          {derived.isTooShort ? (
            <p
              role="note"
              className="max-w-md rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-foreground dark:border-amber-400/40 dark:bg-amber-400/10"
            >
              {t('detector_v2.too_short', {
                defaultValue:
                  'This sample is short, so the estimate is less reliable. Longer passages give steadier results.',
              })}
            </p>
          ) : null}
        </div>

        <ScoreDonut
          aiPercent={aggregate.aiPercent}
          humanPercent={aggregate.humanPercent}
          dominant={aggregate.dominant}
          bandLabel={bandLabel}
          ariaLabel={donutAria}
          reducedMotion={reducedMotion}
          inconclusive={derived.isInconclusive}
        />
      </div>

      {/* Category filter — toggles which highlight buckets are visible. */}
      <div className="space-y-2">
        <p className="text-sm font-medium text-muted-foreground" id="detector-filter-label">
          {t('detector_v2.filter_label', { defaultValue: 'Show highlights' })}
        </p>
        <ToggleGroup
          type="multiple"
          variant="outline"
          size="sm"
          value={activeValues}
          onValueChange={(vals) => setActiveCategories(new Set(vals as SentenceBucket[]))}
          aria-labelledby="detector-filter-label"
        >
          {BUCKET_ORDER.map((b) => (
            <ToggleGroupItem key={b} value={b} className="gap-2">
              <span className={cn('inline-block h-2.5 w-2.5 rounded-[2px]', BUCKET_PRESENTATION[b].swatch)} aria-hidden="true" />
              <span>{t(BUCKET_PRESENTATION[b].labelKey, { defaultValue: b })}</span>
              <span className="tabular-nums text-muted-foreground">{bucketCounts[b]}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      <SentenceHeatmap
        sentences={result.sentences}
        buckets={derived.buckets}
        offsets={derived.offsets}
        activeCategories={activeCategories}
      />

      {Object.keys(result.signals).length > 0 ? <SignalBars signals={result.signals} /> : null}

      <CaveatsPanel caveat={result.caveat} />
    </div>
  );
}
