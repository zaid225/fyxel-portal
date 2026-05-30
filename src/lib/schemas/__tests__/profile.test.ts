// Unit tests for profileFormSchema (PRD-10 §6.2).
//
// The schema MUST stay in parity with the backend `patchBodySchema`
// (nexvert-backend/src/routes/me/profile.ts): firstName required 1..100,
// lastName optional 0..100, bio ≤500 graphemes, timezone a runtime-valid
// IANA zone. These tests guard each of those contract points.

import { describe, it, expect } from 'vitest';
import { profileFormSchema } from '@/lib/schemas/profile';
import { BIO_MAX_GRAPHEMES } from '@/lib/grapheme';

const base = { firstName: 'Ada', lastName: 'Lovelace', bio: '', timezone: 'UTC' };

describe('profileFormSchema', () => {
  it('accepts a valid profile', () => {
    expect(profileFormSchema.safeParse(base).success).toBe(true);
  });

  it('requires a non-blank firstName', () => {
    expect(profileFormSchema.safeParse({ ...base, firstName: '' }).success).toBe(false);
    expect(profileFormSchema.safeParse({ ...base, firstName: '   ' }).success).toBe(false);
  });

  it('trims firstName/lastName on output', () => {
    const r = profileFormSchema.safeParse({ ...base, firstName: '  Ada  ', lastName: '  Lovelace ' });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.firstName).toBe('Ada');
      expect(r.data.lastName).toBe('Lovelace');
    }
  });

  it('allows an empty lastName (clears it)', () => {
    expect(profileFormSchema.safeParse({ ...base, lastName: '' }).success).toBe(true);
  });

  it('rejects firstName over 100 characters', () => {
    expect(profileFormSchema.safeParse({ ...base, firstName: 'a'.repeat(101) }).success).toBe(false);
  });

  it('does NOT impose a letters-only rule (matches backend)', () => {
    // Numerals / punctuation are allowed — Clerk + backend accept them.
    expect(profileFormSchema.safeParse({ ...base, firstName: "J. R. R. 3000" }).success).toBe(true);
  });

  it('accepts bio at exactly the cap and rejects one over it', () => {
    expect(profileFormSchema.safeParse({ ...base, bio: 'a'.repeat(BIO_MAX_GRAPHEMES) }).success).toBe(true);
    expect(profileFormSchema.safeParse({ ...base, bio: 'a'.repeat(BIO_MAX_GRAPHEMES + 1) }).success).toBe(false);
  });

  it('requires a timezone and rejects an unknown one', () => {
    expect(profileFormSchema.safeParse({ ...base, timezone: '' }).success).toBe(false);
    expect(profileFormSchema.safeParse({ ...base, timezone: 'Mars/Phobos' }).success).toBe(false);
    expect(profileFormSchema.safeParse({ ...base, timezone: 'Asia/Kolkata' }).success).toBe(true);
  });
});
