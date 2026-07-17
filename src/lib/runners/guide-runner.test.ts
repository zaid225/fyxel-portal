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

// The finished text is what the student actually leaves with — and it had no coverage, which is how
// it went unnoticed that nothing surfaced it at all. assemble() lives in the panel; this mirrors its
// contract so the offset arithmetic is pinned independently of the component.
describe('assembling the finished rewrite (offset substitution)', () => {
  const assemble = (draft: string, spans: GuidedSpan[], accepted: Map<number, string>): string => {
    let out = '';
    let cursor = 0;
    for (const s of spans) {
      const replacement = accepted.get(s.index);
      if (replacement === undefined) continue;
      out += draft.slice(cursor, s.start) + replacement;
      cursor = s.end;
    }
    return out + draft.slice(cursor);
  };

  const DRAFT = 'One two three. Four five six. Seven eight nine.';
  const at = (index: number, text: string): GuidedSpan => ({
    ...span(index, text, true),
    start: DRAFT.indexOf(text),
    end: DRAFT.indexOf(text) + text.length,
  });
  const SPANS = [at(0, 'One two three.'), at(1, 'Four five six.'), at(2, 'Seven eight nine.')];

  it('returns the draft untouched when nothing is rewritten', () => {
    expect(assemble(DRAFT, SPANS, new Map())).toBe(DRAFT);
  });

  it('substitutes one span and preserves the surrounding text exactly', () => {
    expect(assemble(DRAFT, SPANS, new Map([[1, 'MINE.']]))).toBe('One two three. MINE. Seven eight nine.');
  });

  it('substitutes every span in order', () => {
    const all = new Map([[0, 'A.'], [1, 'B.'], [2, 'C.']]);
    expect(assemble(DRAFT, SPANS, all)).toBe('A. B. C.');
  });

  it('never drops the tail after the last replaced span', () => {
    // Regression: an off-by-one on `cursor` silently truncates the student's final sentence.
    expect(assemble(DRAFT, SPANS, new Map([[0, 'A.']]))).toContain('Seven eight nine.');
  });
});
