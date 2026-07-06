// Pure, React-free logic for the detector-v2 UI.
//
// Extracted from the Context so the hot paths (bucket assignment + the
// offset→sentence binary search) can be unit-tested in isolation and reused by
// the memoised derivations without dragging React into the test graph.
//
// COMPLEXITY NOTES
//   - buildSentenceOffsets: O(n) once. Prefix-sum of cumulative character
//     offsets so a char position maps to a sentence in O(log n).
//   - sentenceIndexAtOffset: O(log n) binary search (NOT an O(n) scan) — this
//     is what keeps a hover/selection over a very large document cheap.
//   - assignBucket / computeBuckets: O(1) / O(n), pure, allocation-light.

import type { DetectorV2Result, DetectorV2Sentence, SentenceBucket } from './types';

/** Char length inserted between adjacent sentences when they are rendered joined
 *  (one space). The heatmap renders a literal space text node between sentence
 *  spans, so the prefix-sum basis must include it for offset math to line up
 *  with `Range.toString().length`. */
export const SENTENCE_SEPARATOR = ' ';

/** Bucket thresholds. Ternary by product rule: high-AI, high-human, or mixed. */
export const AI_THRESHOLD = 0.65;
export const HUMAN_THRESHOLD = 0.35;

/**
 * Bucket a single sentence by its AI-likelihood.
 * `aiProb >= 0.65` → 'ai', `aiProb <= 0.35` → 'human', otherwise 'mixed'.
 * (Boundaries are inclusive on the confident ends by design.)
 */
export function assignBucket(aiProb: number): SentenceBucket {
  if (aiProb >= AI_THRESHOLD) return 'ai';
  if (aiProb <= HUMAN_THRESHOLD) return 'human';
  return 'mixed';
}

/** Per-sentence buckets, in document order. O(n). */
export function computeBuckets(sentences: readonly DetectorV2Sentence[]): SentenceBucket[] {
  const out: SentenceBucket[] = new Array(sentences.length);
  for (let i = 0; i < sentences.length; i++) {
    // noUncheckedIndexedAccess: guard the (never-undefined-here) index access.
    const s = sentences[i];
    out[i] = s ? assignBucket(s.aiProb) : 'mixed';
  }
  return out;
}

/**
 * Prefix-sum array of cumulative sentence START offsets in the joined text.
 * Returns `n + 1` entries: `offsets[i]` = char index where sentence `i` starts,
 * and `offsets[n]` = total joined length. Built once, then binary-searched.
 *
 * Example: ["ab", "cd"] with separator " " → [0, 3, 5]
 *   sentence 0 occupies [0,2), the separator is index 2, sentence 1 is [3,5).
 */
export function buildSentenceOffsets(
  sentences: readonly DetectorV2Sentence[],
  separatorLength: number = SENTENCE_SEPARATOR.length,
): number[] {
  const offsets: number[] = new Array(sentences.length + 1);
  offsets[0] = 0;
  let acc = 0;
  for (let i = 0; i < sentences.length; i++) {
    const s = sentences[i];
    const len = s ? s.text.length : 0;
    // Trailing separator after every sentence except conceptually the last; we
    // still add it uniformly so lookups on a trailing space resolve to the
    // preceding sentence. The extra tail slack is harmless for the search.
    acc += len + separatorLength;
    offsets[i + 1] = acc;
  }
  return offsets;
}

/**
 * Map a character offset in the joined text back to its sentence index in
 * O(log n) via binary search over the prefix-sum `offsets` (upper-bound style).
 *
 * Returns an index in `[0, n-1]`. Offsets before the start clamp to 0; offsets
 * at/after the end clamp to the last sentence. Returns -1 only when there are no
 * sentences.
 */
export function sentenceIndexAtOffset(offsets: readonly number[], offset: number): number {
  const n = offsets.length - 1; // number of sentences
  if (n <= 0) return -1;
  if (offset <= 0) return 0;
  const total = offsets[n] ?? 0;
  if (offset >= total) return n - 1;

  // Find the largest i such that offsets[i] <= offset. Sentence i owns [offsets[i], offsets[i+1]).
  let lo = 0;
  let hi = n - 1;
  let ans = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const start = offsets[mid] ?? 0;
    if (start <= offset) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

/** Bucket tallies for the legend / toggle affordances. */
export interface BucketCounts {
  ai: number;
  human: number;
  mixed: number;
}

/** Count how many sentences fall in each bucket. O(n). */
export function countBuckets(buckets: readonly SentenceBucket[]): BucketCounts {
  const counts: BucketCounts = { ai: 0, human: 0, mixed: 0 };
  for (let i = 0; i < buckets.length; i++) {
    const b = buckets[i];
    if (b === 'ai') counts.ai++;
    else if (b === 'human') counts.human++;
    else counts.mixed++;
  }
  return counts;
}

/** Aggregate document-level split derived from `docAiProb` (NOT a verdict). */
export interface DetectionAggregate {
  /** Document AI-likelihood as an integer percentage [0,100]. */
  aiPercent: number;
  /** Complement of `aiPercent`. */
  humanPercent: number;
  /** Which side the donut centres on. `null` when inconclusive (no confident read). */
  dominant: 'ai' | 'human' | null;
}

/** Clamp a probability into [0,1]. */
export function clamp01(n: number): number {
  if (Number.isNaN(n)) return 0;
  if (n < 0) return 0;
  if (n > 1) return 1;
  return n;
}

/** Derive the document-level aggregate. Inconclusive → no dominant side. */
export function computeAggregate(result: Pick<DetectorV2Result, 'docAiProb' | 'band'>): DetectionAggregate {
  const p = clamp01(result.docAiProb);
  const aiPercent = Math.round(p * 100);
  const humanPercent = 100 - aiPercent;
  const dominant: 'ai' | 'human' | null =
    result.band === 'inconclusive' ? null : p >= 0.5 ? 'ai' : 'human';
  return { aiPercent, humanPercent, dominant };
}

/** Rough word count for the too-short guard (whitespace split, ignores empties). */
export function wordCount(text: string): number {
  const trimmed = text.trim();
  if (trimmed.length === 0) return 0;
  return trimmed.split(/\s+/).length;
}
