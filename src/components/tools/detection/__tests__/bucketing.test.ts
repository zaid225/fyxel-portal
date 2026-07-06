import { describe, it, expect } from 'vitest';

import {
  assignBucket,
  buildSentenceOffsets,
  computeAggregate,
  computeBuckets,
  countBuckets,
  sentenceIndexAtOffset,
  wordCount,
} from '../bucketing';
import type { DetectorV2Sentence } from '../types';

const s = (text: string, aiProb: number): DetectorV2Sentence => ({ text, aiProb });

describe('assignBucket', () => {
  it('buckets by the 0.35 / 0.65 thresholds (inclusive on confident ends)', () => {
    expect(assignBucket(0)).toBe('human');
    expect(assignBucket(0.35)).toBe('human'); // <= 0.35 → human
    expect(assignBucket(0.3501)).toBe('mixed');
    expect(assignBucket(0.5)).toBe('mixed');
    expect(assignBucket(0.6499)).toBe('mixed');
    expect(assignBucket(0.65)).toBe('ai'); // >= 0.65 → ai
    expect(assignBucket(1)).toBe('ai');
  });
});

describe('computeBuckets', () => {
  it('maps each sentence to its bucket in order', () => {
    const buckets = computeBuckets([s('a', 0.9), s('b', 0.5), s('c', 0.1)]);
    expect(buckets).toEqual(['ai', 'mixed', 'human']);
  });
  it('handles an empty list', () => {
    expect(computeBuckets([])).toEqual([]);
  });
});

describe('buildSentenceOffsets', () => {
  it('builds a prefix-sum with a trailing separator per sentence', () => {
    // Separator is added uniformly after every sentence (matches the heatmap,
    // which renders a space after each sentence span, including the last):
    // "ab" + " " → 3, then "cd" + " " → 6 ⇒ [0, 3, 6].
    expect(buildSentenceOffsets([s('ab', 0), s('cd', 0)])).toEqual([0, 3, 6]);
  });
  it('returns [0] for no sentences', () => {
    expect(buildSentenceOffsets([])).toEqual([0]);
  });
});

describe('sentenceIndexAtOffset (binary search)', () => {
  const offsets = buildSentenceOffsets([s('ab', 0), s('cd', 0), s('ef', 0)]); // [0,3,6,9]

  it('maps offsets inside a sentence to that sentence', () => {
    expect(sentenceIndexAtOffset(offsets, 0)).toBe(0);
    expect(sentenceIndexAtOffset(offsets, 1)).toBe(0);
    expect(sentenceIndexAtOffset(offsets, 3)).toBe(1);
    expect(sentenceIndexAtOffset(offsets, 4)).toBe(1);
    expect(sentenceIndexAtOffset(offsets, 6)).toBe(2);
  });
  it('maps a separator position to the preceding sentence', () => {
    expect(sentenceIndexAtOffset(offsets, 2)).toBe(0); // the space after "ab"
    expect(sentenceIndexAtOffset(offsets, 5)).toBe(1);
  });
  it('clamps out-of-range offsets', () => {
    expect(sentenceIndexAtOffset(offsets, -10)).toBe(0);
    expect(sentenceIndexAtOffset(offsets, 999)).toBe(2);
  });
  it('returns -1 when there are no sentences', () => {
    expect(sentenceIndexAtOffset([0], 0)).toBe(-1);
  });
  it('agrees with a linear scan across a larger doc (fuzz)', () => {
    const many = Array.from({ length: 500 }, (_, i) => s(`sentence-${i}`, 0));
    const off = buildSentenceOffsets(many);
    const linear = (offset: number): number => {
      if (offset <= 0) return 0;
      const total = off[off.length - 1] ?? 0;
      if (offset >= total) return many.length - 1;
      let idx = 0;
      for (let i = 0; i < many.length; i++) if ((off[i] ?? 0) <= offset) idx = i;
      return idx;
    };
    for (let o = 0; o < (off[off.length - 1] ?? 0); o += 7) {
      expect(sentenceIndexAtOffset(off, o)).toBe(linear(o));
    }
  });
});

describe('countBuckets', () => {
  it('tallies each bucket', () => {
    expect(countBuckets(['ai', 'ai', 'mixed', 'human'])).toEqual({ ai: 2, mixed: 1, human: 1 });
  });
});

describe('computeAggregate', () => {
  it('splits docAiProb into integer percentages and picks a dominant side', () => {
    expect(computeAggregate({ docAiProb: 0.86, band: 'high' })).toEqual({
      aiPercent: 86,
      humanPercent: 14,
      dominant: 'ai',
    });
    expect(computeAggregate({ docAiProb: 0.14, band: 'low' })).toEqual({
      aiPercent: 14,
      humanPercent: 86,
      dominant: 'human',
    });
  });
  it('withholds a dominant side when inconclusive', () => {
    expect(computeAggregate({ docAiProb: 0.5, band: 'inconclusive' }).dominant).toBeNull();
  });
  it('clamps out-of-range probabilities', () => {
    expect(computeAggregate({ docAiProb: 1.4, band: 'high' }).aiPercent).toBe(100);
    expect(computeAggregate({ docAiProb: -0.2, band: 'low' }).aiPercent).toBe(0);
  });
});

describe('wordCount', () => {
  it('counts whitespace-separated words', () => {
    expect(wordCount('one two three')).toBe(3);
    expect(wordCount('  padded   words  ')).toBe(2);
    expect(wordCount('')).toBe(0);
    expect(wordCount('   ')).toBe(0);
  });
});
