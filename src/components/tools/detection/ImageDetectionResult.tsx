// ImageDetectionResult — the single entry component the AI Image Detector page
// renders. Composes the SHARED detection primitives (ScoreDonut, SignalBars,
// CaveatsPanel — reused via import, never modified) with two image-specific
// pieces: a ternary VerdictBadge (local BandBadge variant — BandBadge's
// band/classification props don't fit the image verdict) and the TierTimeline.
//
// HARD RULES:
//   • NO binary "AI / Real" verdict anywhere — ternary verdict + neutral
//     styling + the always-visible CaveatsPanel.
//   • All display strings via t() (single-brace ICU). Module-level
//     sub-components only (no inline components inside render).
//   • Conditionals via ternary, not &&-with-number.

import { memo, useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { Info } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion';
import { ScoreDonut } from './ScoreDonut';
import { SignalBars } from './SignalBars';
import { TierTimeline } from './TierTimeline';
import type { ImageDetectionVerdict, ImageDetectorResult } from './image-types';

// Neutral variants — likely-ai uses `outline` (not `destructive`) so the UI
// never reads as an accusatory red "AI!" flag (mirrors BandBadge's mapping).
const VERDICT_VARIANT: Record<ImageDetectionVerdict, 'default' | 'secondary' | 'outline'> = {
  'likely-real': 'secondary',
  uncertain: 'default',
  'likely-ai': 'outline',
};

/** i18n suffix per verdict ('likely-ai' → 'likely_ai'). */
const VERDICT_KEY: Record<ImageDetectionVerdict, string> = {
  'likely-ai': 'likely_ai',
  uncertain: 'uncertain',
  'likely-real': 'likely_real',
};

// Known image-signal keys → i18n labels. SignalBars labels only ITS known
// stylometric keys, so we remap ours to already-localized display names before
// handing the record over (unknown keys render key-as-label, [0,1] ratio bar —
// exactly right for these flag/score values).
const SIGNAL_LABEL_KEYS: Record<string, string> = {
  provenance_ai_manifest: 'image_detection.signal_provenance_ai_manifest',
  exif_camera_prior: 'image_detection.signal_exif_camera_prior',
  onnx_clip: 'image_detection.signal_onnx_clip',
  vision_llm: 'image_detection.signal_vision_llm',
};

interface VerdictBadgeProps {
  verdict: ImageDetectionVerdict;
  confidence: number;
}

function VerdictBadgeImpl({ verdict, confidence }: VerdictBadgeProps) {
  const { t } = useTranslation('tools');
  const verdictLabel = t(`image_detection.verdict_${VERDICT_KEY[verdict]}`, {
    defaultValue: verdict,
  });
  return (
    <div className="flex flex-col gap-1.5">
      <Badge variant={VERDICT_VARIANT[verdict]} className="w-fit px-3 py-1 text-sm font-medium">
        {verdictLabel}
      </Badge>
      <p className="text-sm text-muted-foreground">
        {t('image_detection.confidence_label', {
          value: Math.round(confidence * 100),
          defaultValue: 'Confidence: {value}%',
        })}
      </p>
    </div>
  );
}

const VerdictBadge = memo(VerdictBadgeImpl);

interface ProvenanceFactsProps {
  provenance: ImageDetectorResult['provenance'];
}

function ProvenanceFactsImpl({ provenance }: ProvenanceFactsProps) {
  const { t } = useTranslation('tools');
  const present = t('image_detection.value_present', { defaultValue: 'Present' });
  const absent = t('image_detection.value_absent', { defaultValue: 'Not found' });

  const rows: Array<{ key: string; label: string; value: string }> = [
    {
      key: 'c2pa',
      label: t('image_detection.provenance_c2pa', { defaultValue: 'C2PA manifest' }),
      value: provenance.c2paManifestPresent ? present : absent,
    },
    {
      key: 'generator',
      label: t('image_detection.provenance_generator', { defaultValue: 'Claim generator' }),
      value: provenance.c2paGenerator ?? absent,
    },
    {
      key: 'camera',
      label: t('image_detection.provenance_camera', { defaultValue: 'Camera (EXIF)' }),
      value: provenance.exifCameraMakeModel ?? absent,
    },
    {
      key: 'software',
      label: t('image_detection.provenance_software', { defaultValue: 'Software (EXIF)' }),
      value: provenance.exifSoftware ?? absent,
    },
  ];

  return (
    <section className="space-y-3" aria-labelledby="image-detection-provenance-heading">
      <h3
        id="image-detection-provenance-heading"
        className="text-sm font-medium text-muted-foreground"
      >
        {t('image_detection.provenance_heading', { defaultValue: 'Provenance' })}
      </h3>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
        {rows.map((row) => (
          <div key={row.key} className="flex items-baseline justify-between gap-3 text-sm">
            <dt className="text-muted-foreground">{row.label}</dt>
            <dd className="break-all text-right font-medium text-foreground">{row.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

const ProvenanceFacts = memo(ProvenanceFactsImpl);

export interface ImageDetectionResultProps {
  result: ImageDetectorResult;
}

function ImageDetectionResultImpl({ result }: ImageDetectionResultProps) {
  const { t } = useTranslation('tools');
  const reducedMotion = usePrefersReducedMotion();

  const aiPercent = Math.round(Math.min(1, Math.max(0, result.pAi)) * 100);
  const humanPercent = 100 - aiPercent;
  const verdictLabel = t(`image_detection.verdict_${VERDICT_KEY[result.verdict]}`, {
    defaultValue: result.verdict,
  });
  const donutAria = t('image_detection.donut_aria', {
    ai: aiPercent,
    human: humanPercent,
    defaultValue:
      'Estimated AI-likelihood {ai} percent, real-photo likelihood {human} percent. This is a probabilistic signal, not a verdict.',
  });

  // Remap raw signal keys to localized display labels (see SIGNAL_LABEL_KEYS).
  const labelledSignals = useMemo(() => {
    const out: Record<string, number> = {};
    for (const [key, value] of Object.entries(result.signals)) {
      const labelKey = SIGNAL_LABEL_KEYS[key];
      out[labelKey ? t(labelKey, { defaultValue: key }) : key] = value;
    }
    return out;
  }, [result.signals, t]);

  return (
    <div className="space-y-8" data-testid="image-detector-result">
      {/* Summary: verdict + confidence on the left, donut on the right. */}
      <div className="flex flex-col-reverse items-start gap-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-3">
          <VerdictBadge verdict={result.verdict} confidence={result.confidence} />
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.7rem] text-muted-foreground">
              {result.version}
            </span>
          </div>
        </div>

        <ScoreDonut
          aiPercent={aiPercent}
          humanPercent={humanPercent}
          dominant={aiPercent >= 50 ? 'ai' : 'human'}
          bandLabel={verdictLabel}
          ariaLabel={donutAria}
          reducedMotion={reducedMotion}
        />
      </div>

      <ProvenanceFacts provenance={result.provenance} />

      {Object.keys(labelledSignals).length > 0 ? <SignalBars signals={labelledSignals} /> : null}

      <TierTimeline entries={result.tierBreakdown} />

      <ImageCaveatsPanel caveat={result.caveat} />
    </div>
  );
}

// ── Always-visible caveat panel (image-specific wording) ─────────────────────
// The shared CaveatsPanel's "what this means" copy is text-detector-flavored
// ("…did or did not write this text"), so the image result carries its own
// panel — same structure as the video page's VideoCaveatsPanel.

interface ImageCaveatsPanelProps {
  caveat: string;
}

function ImageCaveatsPanel({ caveat }: ImageCaveatsPanelProps) {
  const { t } = useTranslation('tools');
  return (
    <section
      className="space-y-2 rounded-md border border-border bg-muted/40 p-4"
      aria-labelledby="imgdet-caveats-heading"
      data-testid="imgdet-caveats"
    >
      <div className="flex items-center gap-2">
        <Info className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
        <h3 id="imgdet-caveats-heading" className="text-sm font-semibold text-foreground">
          {t('image_detection.caveats_heading', { defaultValue: 'How to read this result' })}
        </h3>
      </div>
      <p className="text-sm text-muted-foreground">
        {t('image_detection.what_this_means', {
          defaultValue:
            'This is a probabilistic signal, not a verdict. Accuracy drops on compressed, resized, or re-encoded images and on brand-new generators — never treat this as proof that an image is or is not AI-generated.',
        })}
      </p>
      {caveat ? <p className="text-sm text-muted-foreground">{caveat}</p> : null}
    </section>
  );
}

export const ImageDetectionResult = memo(ImageDetectionResultImpl);
