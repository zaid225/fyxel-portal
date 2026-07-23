import { describe, it, expect } from 'vitest';
import { computeOptionCharCounts } from '../AiPromptShell';

// The char-count chip (charLimit prop) is the launch value-add for the social
// bio/title generators: it answers "does each option fit the platform cap?".
// These lock the option-splitting + code-point counting the UI renders.
describe('computeOptionCharCounts', () => {
  it('counts a numbered list per option, stripping the number prefix', () => {
    const out = computeOptionCharCounts('1. Hello there\n2) A longer option here\n3. x');
    expect(out).toHaveLength(3);
    expect(out[0]!.preview).toBe('Hello there');
    expect(out[0]!.count).toBe('Hello there'.length);
    expect(out[2]!.preview).toBe('x');
    expect(out[2]!.count).toBe(1);
  });

  it('counts a single block as one whole item when not a numbered list', () => {
    const block = 'A one-paragraph LinkedIn About section with no numbering.';
    const out = computeOptionCharCounts(block);
    expect(out).toHaveLength(1);
    expect(out[0]!.count).toBe(block.length);
  });

  it('counts emoji as ~1 code point, not 2 UTF-16 units', () => {
    // '🚀' is a surrogate pair — String.length === 2, Array.from length === 1.
    const out = computeOptionCharCounts('Build 🚀 fast');
    expect(out).toHaveLength(1);
    expect('Build 🚀 fast'.length).toBe(13); // UTF-16 units (🚀 = 2)
    expect(out[0]!.count).toBe(12); // code points (emoji counts as 1)
  });

  it('ignores blank lines and trims', () => {
    const out = computeOptionCharCounts('\n1. First\n\n2. Second\n');
    expect(out.map((o) => o.preview)).toEqual(['First', 'Second']);
  });

  it('treats a lone numbered line as a single option (needs >=2 to be a list)', () => {
    const out = computeOptionCharCounts('1. only one');
    expect(out).toHaveLength(1);
    // Not >=2 numbered lines, so the whole block is the item (prefix kept).
    expect(out[0]!.preview).toBe('1. only one');
  });
});
