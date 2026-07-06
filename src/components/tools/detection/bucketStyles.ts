// Shared presentation contract for the three sentence buckets so the donut,
// heatmap, and legend read as one system and never drift apart.
//
// COLOR CHOICE: the theme tokens (index.css) have no *semantic* AI/human/mixed
// colors, so we use Tailwind's named palette (emerald / amber / red) rather than
// raw hex. Text stays `text-foreground` on a FAINT tint, so contrast is always
// AA (we never put text on a saturated fill). The distinct underline STYLE
// (solid / dashed / dotted) is the non-color marker — buckets stay
// distinguishable without relying on hue (WCAG 1.4.1). Both light + dark are
// handled with explicit `dark:` variants.

import type { SentenceBucket } from './types';

/** Display order: most machine-like first. */
export const BUCKET_ORDER: readonly SentenceBucket[] = ['ai', 'mixed', 'human'];

export interface BucketPresentation {
  /** i18n key (tools ns) for the bucket name. */
  labelKey: string;
  /** i18n key for the one-line meaning. */
  hintKey: string;
  /** i18n key describing the non-color underline marker (for the legend/SR text). */
  markerKey: string;
  /** Solid legend swatch. */
  swatch: string;
  /** Active sentence span: faint tint + distinct underline style + offset. */
  active: string;
}

export const BUCKET_PRESENTATION: Record<SentenceBucket, BucketPresentation> = {
  ai: {
    labelKey: 'detector_v2.bucket_ai',
    hintKey: 'detector_v2.bucket_ai_hint',
    markerKey: 'detector_v2.marker_solid',
    swatch: 'bg-red-500 dark:bg-red-400',
    active:
      'rounded-[3px] bg-red-500/10 dark:bg-red-400/15 underline decoration-2 decoration-solid decoration-red-600 dark:decoration-red-400 underline-offset-[3px]',
  },
  mixed: {
    labelKey: 'detector_v2.bucket_mixed',
    hintKey: 'detector_v2.bucket_mixed_hint',
    markerKey: 'detector_v2.marker_dashed',
    swatch: 'bg-amber-500 dark:bg-amber-400',
    active:
      'rounded-[3px] bg-amber-500/10 dark:bg-amber-400/15 underline decoration-2 decoration-dashed decoration-amber-600 dark:decoration-amber-400 underline-offset-[3px]',
  },
  human: {
    labelKey: 'detector_v2.bucket_human',
    hintKey: 'detector_v2.bucket_human_hint',
    markerKey: 'detector_v2.marker_dotted',
    swatch: 'bg-emerald-500 dark:bg-emerald-400',
    active:
      'rounded-[3px] bg-emerald-500/10 dark:bg-emerald-400/15 underline decoration-2 decoration-dotted decoration-emerald-600 dark:decoration-emerald-400 underline-offset-[3px]',
  },
};

/** Donut arc stroke colors (AI vs Human halves). */
export const DONUT_STROKE = {
  ai: 'stroke-red-500 dark:stroke-red-400',
  human: 'stroke-emerald-500 dark:stroke-emerald-400',
  neutral: 'stroke-muted-foreground/40',
} as const;
