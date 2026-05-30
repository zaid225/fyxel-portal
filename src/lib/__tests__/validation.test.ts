// Unit tests for `evaluatePassword` (T-416 seed; PRD-33 §4).
//
// `evaluatePassword` is the live signal behind the password-strength
// indicator (T-32 auth chrome) and the Zod refinement that gates signup
// (`lib/schemas/auth.ts`). A regression here silently downgrades signup
// strictness, so the score/label table needs an explicit fence.

import { describe, it, expect } from 'vitest';
import { evaluatePassword, PASSWORD_MIN_LENGTH } from '@/lib/validation';

describe('evaluatePassword()', () => {
  it('exports the minimum length constant', () => {
    // Sanity check — any change here is a policy decision that must
    // also update backend Zod schemas + the password-strength UI copy.
    expect(PASSWORD_MIN_LENGTH).toBe(8);
  });

  it('returns score 0 / "too-short" when below minimum length', () => {
    const result = evaluatePassword('Ab1!');
    expect(result.score).toBe(0);
    expect(result.label).toBe('too-short');
    expect(result.meetsMinimum).toBe(false);
    expect(result.requirements.minLength).toBe(false);
  });

  it('returns score 1 / "weak" when only length + one charset met', () => {
    const result = evaluatePassword('abcdefgh');
    expect(result.score).toBe(1);
    expect(result.label).toBe('weak');
    expect(result.meetsMinimum).toBe(false);
  });

  it('returns score 2 / "fair" at three satisfied requirements (length + 2 charsets)', () => {
    // 'aaaaaaa1' → minLength + hasLowercase + hasNumber = 3 passing.
    const result = evaluatePassword('aaaaaaa1');
    expect(result.score).toBe(2);
    expect(result.label).toBe('fair');
    expect(result.meetsMinimum).toBe(true);
  });

  it('returns score 3 / "good" at four satisfied requirements (length + 3 charsets)', () => {
    // 'Abcdefg1' → minLength + hasUppercase + hasLowercase + hasNumber = 4.
    const result = evaluatePassword('Abcdefg1');
    expect(result.score).toBe(3);
    expect(result.label).toBe('good');
    expect(result.meetsMinimum).toBe(true);
  });

  it('returns score 4 / "strong" when all five requirements met', () => {
    const result = evaluatePassword('Abcdefg1!');
    expect(result.score).toBe(4);
    expect(result.label).toBe('strong');
    expect(result.meetsMinimum).toBe(true);
    expect(result.requirements).toEqual({
      minLength: true,
      hasUppercase: true,
      hasLowercase: true,
      hasNumber: true,
      hasSpecial: true,
    });
  });

  it('keeps meetsMinimum=false when only length + 1 charset satisfied (passing = 2)', () => {
    // 'aaaaaaaa' → minLength + hasLowercase = 2 passing → weak.
    const result = evaluatePassword('aaaaaaaa');
    expect(result.score).toBe(1);
    expect(result.label).toBe('weak');
    expect(result.meetsMinimum).toBe(false);
  });

  it('treats non-ASCII characters as "special"', () => {
    // The current regex defines special as `[^A-Za-z0-9]`; a unicode
    // emoji therefore counts. This pins that behaviour — a future
    // policy change that wants ASCII-only special chars must update
    // BOTH this test and the regex deliberately.
    const result = evaluatePassword('Abcdefg1🦄');
    expect(result.requirements.hasSpecial).toBe(true);
  });

  it('rejects empty string with all requirements unmet', () => {
    const result = evaluatePassword('');
    expect(result).toEqual({
      score: 0,
      label: 'too-short',
      meetsMinimum: false,
      requirements: {
        minLength: false,
        hasUppercase: false,
        hasLowercase: false,
        hasNumber: false,
        hasSpecial: false,
      },
    });
  });
});
