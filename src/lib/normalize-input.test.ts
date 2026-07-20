import { describe, it, expect } from 'vitest';
import { normalizeInput, INVISIBLE_CODEPOINTS } from './normalize-input';

// Build invisible characters at runtime; never put a literal invisible byte in test source.
const ch = (cp: number): string => String.fromCharCode(cp);

describe('normalizeInput', () => {
  it('strips every invisible code point it targets', () => {
    for (const cp of INVISIBLE_CODEPOINTS) {
      expect(normalizeInput('a' + ch(cp) + 'b')).toBe('ab');
    }
  });

  it('is idempotent — a normalized string has nothing left to strip', () => {
    const dirty = 'he' + ch(0x200b) + 'llo' + ch(0xfeff) + ' world';
    const once = normalizeInput(dirty);
    expect(once).toBe('hello world');
    expect(normalizeInput(once)).toBe(once);
  });

  it('preserves numbers, dates and URLs verbatim', () => {
    const dirty = 'Paid $3.14 on 2021-05-01 via https://a.co/' + ch(0x200b) + 'x';
    expect(normalizeInput(dirty)).toBe('Paid $3.14 on 2021-05-01 via https://a.co/x');
  });

  it('leaves clean text and ordinary whitespace untouched', () => {
    const clean = 'The quick brown fox\n\tjumps over 13 lazy dogs.';
    expect(normalizeInput(clean)).toBe(clean);
  });

  it('keeps offsets aligned so Guided Rewrite underlines land on the right characters', () => {
    // The panel slices the analyzed string by the server's [start,end) offsets. Stripping must move
    // later text earlier by exactly the count removed, so the two strings agree index-for-index.
    const dirty = 'hello ' + ch(0x200b) + 'world';
    const clean = normalizeInput(dirty);
    expect(clean.indexOf('world')).toBe(dirty.indexOf('world') - 1);
  });
});
