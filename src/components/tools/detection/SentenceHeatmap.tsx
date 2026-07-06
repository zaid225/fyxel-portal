// SentenceHeatmap — the full text with per-sentence bucket highlighting.
//
// PERF: each sentence is a module-level `React.memo` node keyed by a stable key.
// The per-sentence view-models (text/bucket/title) are memoised on
// sentences+buckets (NOT activeCategories), so toggling a category only flips
// each node's `active` boolean — nodes whose bucket didn't toggle skip
// re-render, and NO re-segmentation occurs. For a very large document this is
// where a windowing/virtualization layer (e.g. react-window) would slot in:
// render only the sentences in the viewport and keep the same node contract.
//
// DSA: text selection is mapped back to its sentence via an O(log n) binary
// search over the prefix-sum offsets (see bucketing.ts) — never an O(n) scan.
//
// A11y: buckets are distinguished by a non-color marker (distinct underline
// style: solid/dashed/dotted) as well as hue (WCAG 1.4.1). Each sentence carries
// a `title` with its exact AI-likelihood; the selection readout is an aria-live
// region so keyboard/AT users get the same per-sentence detail on demand.

import { memo, useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/lib/utils';
import { BUCKET_PRESENTATION } from './bucketStyles';
import { sentenceIndexAtOffset } from './bucketing';
import type { DetectorV2Sentence, SentenceBucket } from './types';

// ── Sentence node (memoised) ────────────────────────────────────────────────

interface HeatSentenceProps {
  text: string;
  bucket: SentenceBucket;
  /** Whether this bucket is currently shown (else dimmed to plain text). */
  active: boolean;
  /** Whether this sentence is the current selection target (outline). */
  focused: boolean;
  /** Pre-localised "AI-likelihood: N%" tooltip. */
  title: string;
  index: number;
}

function HeatSentenceImpl({ text, bucket, active, focused, title, index }: HeatSentenceProps) {
  return (
    <span
      data-sentence-index={index}
      data-bucket={bucket}
      title={title}
      className={cn(
        'px-0.5 transition-colors',
        active ? BUCKET_PRESENTATION[bucket].active : 'text-muted-foreground/70',
        focused && 'outline outline-2 outline-offset-1 outline-ring rounded-[3px]',
      )}
    >
      {text}
    </span>
  );
}

const HeatSentence = memo(HeatSentenceImpl);

// ── Heatmap ─────────────────────────────────────────────────────────────────

export interface SentenceHeatmapProps {
  sentences: DetectorV2Sentence[];
  buckets: SentenceBucket[];
  /** Prefix-sum offsets from the Context (length = sentences.length + 1). */
  offsets: number[];
  activeCategories: Set<SentenceBucket>;
}

interface SelectionInfo {
  index: number;
  pct: number;
  bucket: SentenceBucket;
}

function SentenceHeatmapImpl({ sentences, buckets, offsets, activeCategories }: SentenceHeatmapProps) {
  const { t } = useTranslation('tools');
  const textRef = useRef<HTMLParagraphElement>(null);
  const [selection, setSelection] = useState<SelectionInfo | null>(null);
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null);

  // View-models: derived from sentences+buckets only. Stable across toggles.
  const nodes = useMemo(
    () =>
      sentences.map((s, i) => {
        const pct = Math.round((Number.isNaN(s.aiProb) ? 0 : s.aiProb) * 100);
        return {
          text: s.text,
          bucket: buckets[i] ?? 'mixed',
          title: t('detector_v2.sentence_title', { pct, defaultValue: 'AI-likelihood: {pct}%' }),
        };
      }),
    [sentences, buckets, t],
  );

  // Map the current text selection → sentence via the O(log n) binary search.
  const handleSelection = useCallback(() => {
    const root = textRef.current;
    const sel = typeof window !== 'undefined' ? window.getSelection() : null;
    if (!root || !sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (!root.contains(range.startContainer)) return;

    // Character offset of the selection start within the rendered text.
    const pre = range.cloneRange();
    pre.selectNodeContents(root);
    try {
      pre.setEnd(range.startContainer, range.startOffset);
    } catch {
      return; // startContainer outside root (defensive)
    }
    const offset = pre.toString().length;
    const idx = sentenceIndexAtOffset(offsets, offset);
    if (idx < 0) return;
    const s = sentences[idx];
    if (!s) return;
    setSelection({
      index: idx,
      pct: Math.round((Number.isNaN(s.aiProb) ? 0 : s.aiProb) * 100),
      bucket: buckets[idx] ?? 'mixed',
    });
    setFocusedIndex(idx);
  }, [offsets, sentences, buckets]);

  if (sentences.length === 0) return null;

  const selectionText = selection
    ? t('detector_v2.selection_readout', {
        n: selection.index + 1,
        total: sentences.length,
        pct: selection.pct,
        defaultValue: 'Selected text is in sentence {n} of {total} — AI-likelihood {pct}%.',
      })
    : t('detector_v2.selection_hint', {
        defaultValue: 'Select any text below to inspect that sentence’s AI-likelihood.',
      });

  return (
    <section className="space-y-3" aria-labelledby="detector-heatmap-heading">
      <h3 id="detector-heatmap-heading" className="text-sm font-medium text-muted-foreground">
        {t('detector_v2.heatmap_heading', { defaultValue: 'Sentence-level breakdown' })}
      </h3>

      <p
        ref={textRef}
        onMouseUp={handleSelection}
        onKeyUp={handleSelection}
        className="max-h-[28rem] overflow-y-auto whitespace-pre-wrap break-words rounded-md border border-border bg-card p-4 text-[0.95rem] leading-loose text-foreground scrollbar-thin"
      >
        {nodes.map((node, i) => (
          <span key={i}>
            <HeatSentence
              index={i}
              text={node.text}
              bucket={node.bucket}
              active={activeCategories.has(node.bucket)}
              focused={focusedIndex === i}
              title={node.title}
            />{' '}
          </span>
        ))}
      </p>

      {/* On-demand per-sentence detail — keyboard + screen-reader accessible. */}
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {selectionText}
      </p>

      {/* Non-color marker legend: the underline STYLE distinguishes buckets. */}
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {(['ai', 'mixed', 'human'] as const).map((b) => (
          <li key={b} className="inline-flex items-center gap-1.5">
            <span className={cn('inline-block h-2.5 w-2.5 rounded-[2px]', BUCKET_PRESENTATION[b].swatch)} aria-hidden="true" />
            <span>
              {t(BUCKET_PRESENTATION[b].labelKey, { defaultValue: b })}
              {' · '}
              {t(BUCKET_PRESENTATION[b].markerKey, { defaultValue: '' })}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export const SentenceHeatmap = memo(SentenceHeatmapImpl);
