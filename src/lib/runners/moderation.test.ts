import { describe, it, expect } from 'vitest';
import type { TFunction } from 'i18next';
import { ModerationError, throwIfModerated, moderationMessage } from './moderation';

// Minimal t(): return the defaultValue with {remaining} interpolated, mirroring i18next behaviour.
const t = ((key: string, opts?: { defaultValue?: string; remaining?: number }) => {
  let s = opts?.defaultValue ?? key;
  if (opts && typeof opts.remaining === 'number') s = s.replace('{remaining}', String(opts.remaining));
  return s;
}) as unknown as TFunction;

describe('throwIfModerated', () => {
  it('throws ModerationError carrying the remaining count on a 422 warning', () => {
    try {
      throwIfModerated({ error: 'INPUT_FLAGGED_PROFANITY', warnings_remaining: 3 });
      expect.unreachable('should have thrown');
    } catch (e) {
      expect(e).toBeInstanceOf(ModerationError);
      expect((e as ModerationError).code).toBe('INPUT_FLAGGED_PROFANITY');
      expect((e as ModerationError).warningsRemaining).toBe(3);
    }
  });

  it('throws ModerationError (no count) on a 403 suspend', () => {
    expect(() => throwIfModerated({ error: 'ACCOUNT_SUSPENDED' })).toThrow(ModerationError);
  });

  it('is a no-op for non-moderation codes', () => {
    expect(() => throwIfModerated({ error: 'VALIDATION_FAILED' })).not.toThrow();
    expect(() => throwIfModerated({ error: 'MODEL_UNAVAILABLE', message: 'x' })).not.toThrow();
    expect(() => throwIfModerated({})).not.toThrow();
  });
});

describe('moderationMessage', () => {
  it('returns null for anything that is not a ModerationError', () => {
    expect(moderationMessage(new Error('nope'), t)).toBeNull();
    expect(moderationMessage('a string', t)).toBeNull();
  });

  it('interpolates the remaining count into the warning message', () => {
    const msg = moderationMessage(new ModerationError('INPUT_FLAGGED_PROFANITY', 'x', 2), t);
    expect(msg).toContain('2');
    expect(msg).toMatch(/flagged/i);
  });

  it('returns the suspended copy for ACCOUNT_SUSPENDED', () => {
    const msg = moderationMessage(new ModerationError('ACCOUNT_SUSPENDED', 'x'), t);
    expect(msg).toMatch(/suspended/i);
  });
});
