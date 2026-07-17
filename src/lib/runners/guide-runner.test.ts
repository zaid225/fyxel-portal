import { describe, it, expect } from 'vitest';
import { ownWordsPct, type GuidedSpan } from './guide-runner';

const span = (index: number, text: string, flagged: boolean): GuidedSpan => ({
  index,
  text,
  start: 0,
  end: text.length,
  flagged,
  reasons: flagged ? [{ kind: 'generic_exposition', evidence: '', explain: 'Textbook-style' }] : [],
  question: flagged ? 'Explain it to a classmate.' : null,
  priority: flagged ? 1 : 0,
});

// Six words each, so word-weighting and sentence-counting agree unless a test breaks them apart.
const SIX = 'one two three four five six';
const TWENTY = Array.from({ length: 20 }, (_, i) => `w${i}`).join(' ');

describe('ownWordsPct', () => {
  it('is 0 before anything is rewritten', () => {
    const spans = [span(0, SIX, true), span(1, SIX, true)];
    expect(ownWordsPct(spans, new Map())).toBe(0);
  });

  it('reaches 100 only when every flagged span is accepted', () => {
    const spans = [span(0, SIX, true), span(1, SIX, true)];
    expect(ownWordsPct(spans, new Map([[0, 'mine']]))).toBe(50);
    expect(ownWordsPct(spans, new Map([[0, 'mine'], [1, 'also mine']]))).toBe(100);
  });

  it('ignores unflagged spans — they are not the student\'s work to do', () => {
    const spans = [span(0, SIX, true), span(1, SIX, false)];
    expect(ownWordsPct(spans, new Map([[0, 'mine']]))).toBe(100);
  });

  it('is 0 when nothing was flagged, never NaN from an empty denominator', () => {
    expect(ownWordsPct([span(0, SIX, false)], new Map())).toBe(0);
    expect(ownWordsPct([], new Map())).toBe(0);
  });

  // The meter must reflect WORK, not sentence count. Rewriting one short sentence should not
  // report the same progress as rewriting a long one — that would let a student report "50% mine"
  // for a fraction of the actual effort.
  it('weights by words, so a long span counts for more than a short one', () => {
    const spans = [span(0, SIX, true), span(1, TWENTY, true)];
    expect(ownWordsPct(spans, new Map([[0, 'mine']]))).toBe(23); // 6 of 26 words
    expect(ownWordsPct(spans, new Map([[1, 'mine']]))).toBe(77); // 20 of 26 words
  });

  // A span only lands in `accepted` after the SERVER's meaning gate passed it, so the meter cannot
  // be moved by deleting content or drifting off-topic — the two ways it could be gamed. This locks
  // the contract that acceptance, not typing, is what counts.
  it('counts only accepted spans, and by the ORIGINAL span\'s weight', () => {
    const spans = [span(0, TWENTY, true)];
    // A one-word "rewrite" that somehow got accepted still credits the original span's weight —
    // the gate, not the meter, is what stops a student deleting their way to 100%.
    expect(ownWordsPct(spans, new Map([[0, 'x']]))).toBe(100);
    expect(ownWordsPct(spans, new Map())).toBe(0);
  });
});
