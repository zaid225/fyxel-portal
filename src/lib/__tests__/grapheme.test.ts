// Unit tests for graphemeLength (PRD-10 §6.2 bio cap; Q-PROF-AUG-05).
//
// The bio field is capped by user-perceived characters, not UTF-16 code
// units. These pin the grapheme-cluster behaviour that keeps the FE count in
// lockstep with the backend's `bioGraphemeLength` — a divergence would let
// the FE accept a bio the PATCH endpoint rejects (or vice versa).

import { describe, it, expect } from 'vitest';
import { graphemeLength, BIO_MAX_GRAPHEMES } from '@/lib/grapheme';

describe('graphemeLength', () => {
  it('counts ASCII by character', () => {
    expect(graphemeLength('hello')).toBe(5);
    expect(graphemeLength('')).toBe(0);
  });

  it('counts a combining mark + base as one grapheme', () => {
    // 'e' + COMBINING ACUTE ACCENT — 2 code units, 1 perceived character.
    expect('é'.length).toBe(2);
    expect(graphemeLength('é')).toBe(1);
  });

  it('counts a ZWJ emoji sequence as one grapheme', () => {
    // 👨‍👩‍👧 (family) is many code units but one perceived glyph.
    expect(graphemeLength('👨‍👩‍👧')).toBe(1);
  });

  it('counts CJK characters individually', () => {
    expect(graphemeLength('日本語')).toBe(3);
  });

  it('exposes the shared cap constant', () => {
    expect(BIO_MAX_GRAPHEMES).toBe(500);
  });
});
