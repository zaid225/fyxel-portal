import { describe, it, expect } from 'vitest';
import {
  humanizerFormSchema,
  wordCount,
  HUMANIZER_TEXT_MAX,
  HUMANIZER_STYLE_MAX,
} from './humanizer';

/** First error message (the zod key) for a field, or undefined if valid. */
function errKey(data: { text: string; styleSample: string }, field: 'text' | 'styleSample') {
  const r = humanizerFormSchema.safeParse(data);
  if (r.success) return undefined;
  return r.error.issues.find((i) => i.path[0] === field)?.message;
}

const OK = { text: 'This is a perfectly valid paragraph to humanize.', styleSample: '' };

describe('humanizerFormSchema', () => {
  it('accepts valid prose', () => {
    expect(humanizerFormSchema.safeParse(OK).success).toBe(true);
  });

  it('rejects empty / whitespace-only text with "required"', () => {
    expect(errKey({ ...OK, text: '' }, 'text')).toBe('required');
    expect(errKey({ ...OK, text: '   \n\t ' }, 'text')).toBe('required');
  });

  it('rejects text with no letters (only numbers/symbols) with "no_letters"', () => {
    expect(errKey({ ...OK, text: '12345 !!! ### 6789' }, 'text')).toBe('no_letters');
  });

  it('rejects text over the char cap with "text_too_long"', () => {
    expect(errKey({ ...OK, text: 'a'.repeat(HUMANIZER_TEXT_MAX + 1) }, 'text')).toBe('text_too_long');
  });

  it('rejects an over-long style sample with "style_too_long"', () => {
    expect(errKey({ ...OK, styleSample: 'b'.repeat(HUMANIZER_STYLE_MAX + 1) }, 'styleSample')).toBe(
      'style_too_long',
    );
  });

  it('allows an empty style sample (the panel is optional)', () => {
    expect(humanizerFormSchema.safeParse({ ...OK, styleSample: '' }).success).toBe(true);
  });
});

describe('wordCount', () => {
  it('counts whitespace-delimited words and treats blank as 0', () => {
    expect(wordCount('')).toBe(0);
    expect(wordCount('   ')).toBe(0);
    expect(wordCount('one two   three\nfour')).toBe(4);
  });
});
