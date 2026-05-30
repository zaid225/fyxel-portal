// Unit tests for the Clerk error parser (T-AUTH; T-416 portal-slice).
//
// Why these specs exist
// ────────────────────────────────────────────────────────────────────────
// `lib/clerk-errors.ts` translates Clerk SDK exceptions into user-facing
// copy + a single `isUnverifiedEmail` flag used by 9 auth surfaces:
//
//   - pages/login/index.tsx
//   - pages/auth/Signup.tsx
//   - pages/auth/ResetPassword.tsx
//   - pages/auth/ForgotPassword.tsx
//   - pages/auth/VerifyEmailRequired.tsx
//   - components/auth/PasswordChallengeDialog.tsx
//   - components/settings/MfaSection.tsx
//   - components/settings/EmailVerificationSection.tsx
//   - components/settings/PasswordChangeForm.tsx
//
// A regression here mis-routes users between remediation paths (e.g.
// showing "verify your email" when the actual problem is a wrong password,
// or vice-versa). The FRIENDLY map is also a copy-paste hazard — these
// specs pin every entry against its expected message so a typo in the
// mapping table is caught at CI time rather than at user-report time.
//
// The module is pure: no React, no DOM, no globals. Specs are direct
// function-call assertions.

import { describe, expect, it } from 'vitest';
import { parseClerkError } from '@/lib/clerk-errors';

// Default fallback string baked into parseClerkError's signature; if a
// future refactor changes it, this test file is the canonical place to
// notice — we assert the default explicitly in the "fallback chain" block.
const DEFAULT_FALLBACK = 'Something went wrong. Please try again.';

describe('parseClerkError — non-Clerk / malformed input', () => {
  it('returns the default fallback when given undefined', () => {
    const out = parseClerkError(undefined);
    expect(out.message).toBe(DEFAULT_FALLBACK);
    expect(out.code).toBeUndefined();
    expect(out.isUnverifiedEmail).toBe(false);
  });

  it('returns the default fallback when given null', () => {
    const out = parseClerkError(null);
    expect(out.message).toBe(DEFAULT_FALLBACK);
    expect(out.code).toBeUndefined();
    expect(out.isUnverifiedEmail).toBe(false);
  });

  it('returns the default fallback when given a primitive string', () => {
    // Some auth callers `throw new Error('foo')` — that's NOT a Clerk
    // error shape (no `.errors` array), so we must fall through.
    const out = parseClerkError('a raw string');
    expect(out.message).toBe(DEFAULT_FALLBACK);
    expect(out.code).toBeUndefined();
    expect(out.isUnverifiedEmail).toBe(false);
  });

  it('returns the default fallback when given a number', () => {
    const out = parseClerkError(42);
    expect(out.message).toBe(DEFAULT_FALLBACK);
    expect(out.code).toBeUndefined();
    expect(out.isUnverifiedEmail).toBe(false);
  });

  it('returns the default fallback when given an empty object', () => {
    const out = parseClerkError({});
    expect(out.message).toBe(DEFAULT_FALLBACK);
    expect(out.code).toBeUndefined();
    expect(out.isUnverifiedEmail).toBe(false);
  });

  it('returns the default fallback when `errors` is an empty array', () => {
    // Pathological but observed in the wild — Clerk has been known to
    // emit `{ errors: [] }` for race conditions during sign-out. The
    // parser must not throw on an empty array.
    const out = parseClerkError({ errors: [] });
    expect(out.message).toBe(DEFAULT_FALLBACK);
    expect(out.code).toBeUndefined();
    expect(out.isUnverifiedEmail).toBe(false);
  });

  it('returns the default fallback when `errors` is not an array (string)', () => {
    // A malformed payload where `errors` is a single string instead of
    // an array of entries — entry?.[0] resolves to a string character,
    // but our `entry?.code` access yields undefined and the optional
    // chain falls through to the no-entry branch. Test that this does
    // not throw and produces the fallback shape.
    //
    // NOTE: actual runtime behaviour: `'abc'[0]` is `'a'`, which is
    // truthy, so the `!entry` guard does NOT fire and we go into the
    // "has entry" branch with `entry.code === undefined`. That path
    // looks up FRIENDLY[undefined] (undefined), falls through to
    // entry.message (undefined), falls through to fallback. So the
    // observable result is still the fallback string — verify it.
    const out = parseClerkError({ errors: 'abc' as unknown as never });
    expect(out.message).toBe(DEFAULT_FALLBACK);
    expect(out.isUnverifiedEmail).toBe(false);
  });
});

describe('parseClerkError — custom fallback override', () => {
  it('uses the caller-supplied fallback when no entry is present', () => {
    const out = parseClerkError(undefined, 'Auth service unavailable — try again in a minute.');
    expect(out.message).toBe('Auth service unavailable — try again in a minute.');
    expect(out.isUnverifiedEmail).toBe(false);
  });

  it('uses the caller-supplied fallback when entry has no code and no message', () => {
    const out = parseClerkError({ errors: [{}] }, 'Custom fallback for this surface.');
    expect(out.message).toBe('Custom fallback for this surface.');
    expect(out.code).toBeUndefined();
    expect(out.isUnverifiedEmail).toBe(false);
  });

  it('the caller-supplied fallback does NOT override a known friendly code', () => {
    // The FRIENDLY map wins over the custom fallback — that's the
    // whole point of the map. Verify this priority explicitly because
    // a future refactor that flipped the precedence would silently
    // make every auth surface show its own generic copy instead of
    // the curated friendly strings.
    const out = parseClerkError(
      { errors: [{ code: 'form_password_incorrect', message: 'raw SDK message' }] },
      'Custom fallback that must NOT be used',
    );
    expect(out.message).toBe('Incorrect password. Try again.');
    expect(out.code).toBe('form_password_incorrect');
  });
});

describe('parseClerkError — FRIENDLY map coverage (12 known codes)', () => {
  // Every entry in the FRIENDLY map is exercised here. If a code is
  // added/removed/renamed in clerk-errors.ts, this block forces a
  // matching test edit — a deliberate friction point so the mapping
  // table stays curated and auditable.
  const cases: ReadonlyArray<{ code: string; expected: string }> = [
    { code: 'form_identifier_not_found', expected: 'No account found with that email. Sign up first.' },
    { code: 'form_password_incorrect', expected: 'Incorrect password. Try again.' },
    { code: 'form_identifier_exists', expected: 'An account with that email already exists. Sign in instead.' },
    { code: 'form_password_pwned', expected: 'This password has appeared in a data breach. Choose a different one.' },
    { code: 'form_password_length_too_short', expected: 'Password must be at least 8 characters.' },
    { code: 'form_code_incorrect', expected: 'Incorrect code. Check and try again.' },
    { code: 'verification_expired', expected: 'Verification code expired. Request a new one.' },
    { code: 'identifier_not_verified', expected: 'Verify your email before signing in.' },
    { code: 'verification_failed', expected: 'Verification failed. Try again.' },
    { code: 'strategy_for_user_invalid', expected: 'This account uses a different sign-in method (e.g. Google).' },
    { code: 'external_account_not_found', expected: 'No account found with that Google account. Sign up first.' },
    { code: 'external_account_exists', expected: 'That Google account is already registered. Sign in instead.' },
  ];

  for (const { code, expected } of cases) {
    it(`maps "${code}" → curated friendly copy`, () => {
      const out = parseClerkError({ errors: [{ code, message: 'raw SDK message ignored when mapped' }] });
      expect(out.code).toBe(code);
      expect(out.message).toBe(expected);
    });
  }

  it('the parser ignores entry.message when the code has a friendly mapping', () => {
    // Defense-in-depth assertion against a future refactor that
    // accidentally re-introduces the raw SDK string. We want the
    // curated copy to be unconditional once the code matches.
    const out = parseClerkError({
      errors: [{ code: 'form_password_incorrect', message: 'A very different raw SDK message' }],
    });
    expect(out.message).toBe('Incorrect password. Try again.');
    expect(out.message).not.toContain('raw SDK');
  });
});

describe('parseClerkError — unknown / unmapped codes (fallback chain)', () => {
  it('falls through to entry.message when code is unknown but message is present', () => {
    const out = parseClerkError({
      errors: [{ code: 'form_some_future_code_we_have_not_mapped', message: 'Unmapped but present SDK message.' }],
    });
    expect(out.code).toBe('form_some_future_code_we_have_not_mapped');
    expect(out.message).toBe('Unmapped but present SDK message.');
  });

  it('falls through to the default fallback when both code and message are missing', () => {
    const out = parseClerkError({ errors: [{ code: 'form_unknown' }] });
    expect(out.code).toBe('form_unknown');
    expect(out.message).toBe(DEFAULT_FALLBACK);
  });

  it('falls through to the default fallback when entry has only a longMessage (not message)', () => {
    // The parser deliberately reads `entry.message`, NOT longMessage —
    // longMessage is informational documentation copy from Clerk and is
    // often too verbose for inline form error display. Pin this here.
    const out = parseClerkError({
      errors: [{ code: 'form_unknown', longMessage: 'A very long Clerk doc string we should NOT surface.' }],
    });
    expect(out.code).toBe('form_unknown');
    expect(out.message).toBe(DEFAULT_FALLBACK);
    expect(out.message).not.toContain('long Clerk doc');
  });

  it('uses entry.message when present even without a code field', () => {
    // No code → FRIENDLY lookup is skipped (`entry.code ? FRIENDLY[entry.code] : undefined`);
    // entry.message becomes the result.
    const out = parseClerkError({ errors: [{ message: 'Generic SDK message without code.' }] });
    expect(out.code).toBeUndefined();
    expect(out.message).toBe('Generic SDK message without code.');
  });
});

describe('parseClerkError — entry selection', () => {
  it('uses the FIRST entry when multiple errors are present', () => {
    // Clerk can return multiple errors per request; the parser picks
    // entry[0] and ignores siblings. This is a documented contract: we
    // surface the most-relevant single error to the user instead of a
    // wall of validation strings.
    const out = parseClerkError({
      errors: [
        { code: 'form_password_incorrect', message: 'first error' },
        { code: 'form_identifier_not_found', message: 'second error — ignored' },
      ],
    });
    expect(out.code).toBe('form_password_incorrect');
    expect(out.message).toBe('Incorrect password. Try again.');
  });
});

describe('parseClerkError — isUnverifiedEmail heuristic', () => {
  it('is true when code === "verification_failed"', () => {
    const out = parseClerkError({ errors: [{ code: 'verification_failed' }] });
    expect(out.isUnverifiedEmail).toBe(true);
  });

  it('is true when code === "identifier_not_verified"', () => {
    const out = parseClerkError({ errors: [{ code: 'identifier_not_verified' }] });
    expect(out.isUnverifiedEmail).toBe(true);
  });

  it('is true when the message contains "verify" (case-insensitive — lowercase)', () => {
    const out = parseClerkError({
      errors: [{ code: 'form_some_unmapped_code', message: 'Please verify your account before continuing.' }],
    });
    expect(out.isUnverifiedEmail).toBe(true);
  });

  it('is true when the message contains "Verify" with leading capital', () => {
    const out = parseClerkError({
      errors: [{ code: 'form_unmapped', message: 'Verify your email and try again.' }],
    });
    expect(out.isUnverifiedEmail).toBe(true);
  });

  it('is true when the message contains "VERIFY" in all caps', () => {
    const out = parseClerkError({
      errors: [{ code: 'form_unmapped', message: 'YOU MUST VERIFY YOUR EMAIL.' }],
    });
    expect(out.isUnverifiedEmail).toBe(true);
  });

  it('is true when "verify" appears as a substring inside a longer word ("verifying")', () => {
    // The heuristic is a plain substring match — it deliberately catches
    // "verify", "verifying", "verified", "verification", etc., because
    // all of those signal the same remediation path: send the user to
    // the email-verification flow. Pin this behaviour explicitly so a
    // future "word-boundary tightening" refactor is caught — a stricter
    // \bverify\b regex would break the existing flow for messages like
    // "Awaiting verification".
    const out = parseClerkError({
      errors: [{ code: 'form_unmapped', message: 'Currently verifying your email — please wait.' }],
    });
    expect(out.isUnverifiedEmail).toBe(true);
  });

  it('is false for an empty / undefined input (no entry → false)', () => {
    expect(parseClerkError(undefined).isUnverifiedEmail).toBe(false);
    expect(parseClerkError(null).isUnverifiedEmail).toBe(false);
    expect(parseClerkError({}).isUnverifiedEmail).toBe(false);
    expect(parseClerkError({ errors: [] }).isUnverifiedEmail).toBe(false);
  });

  it('is false for a mapped non-verification code with no "verify" substring', () => {
    // The FRIENDLY message for form_password_incorrect is "Incorrect
    // password. Try again." — no "verify" substring, so the heuristic
    // returns false. This must NOT mis-route a wrong-password user to
    // the email-verification flow.
    const out = parseClerkError({ errors: [{ code: 'form_password_incorrect' }] });
    expect(out.isUnverifiedEmail).toBe(false);
    expect(out.message).toBe('Incorrect password. Try again.');
  });

  it('is false for form_identifier_not_found (signup-prompt path, NOT verification path)', () => {
    // Tests the exact discrimination clerk-errors.ts must make: an
    // unknown email should send the user to SIGN UP, not to the
    // email-verification screen. A bug that flipped this would silently
    // black-hole every new-account-request into the verification UI.
    const out = parseClerkError({ errors: [{ code: 'form_identifier_not_found' }] });
    expect(out.isUnverifiedEmail).toBe(false);
    expect(out.message).toBe('No account found with that email. Sign up first.');
  });

  it('is false when both code and message are absent (no signal to verify against)', () => {
    const out = parseClerkError({ errors: [{}] });
    expect(out.isUnverifiedEmail).toBe(false);
    expect(out.message).toBe(DEFAULT_FALLBACK);
  });

  it('is false when the message contains only adjacent words (no "verify" substring)', () => {
    // Adversarial spec: the heuristic must NOT false-positive on
    // semantically related but textually distinct words. Test that
    // "validate", "confirm", "authenticate" do NOT trigger.
    expect(
      parseClerkError({ errors: [{ code: 'form_unmapped', message: 'Please validate your email.' }] })
        .isUnverifiedEmail,
    ).toBe(false);
    expect(
      parseClerkError({ errors: [{ code: 'form_unmapped', message: 'Please confirm your email.' }] })
        .isUnverifiedEmail,
    ).toBe(false);
    expect(
      parseClerkError({ errors: [{ code: 'form_unmapped', message: 'Authenticate your account.' }] })
        .isUnverifiedEmail,
    ).toBe(false);
  });
});

describe('parseClerkError — return shape contract', () => {
  it('always returns exactly the documented keys (code? + message + isUnverifiedEmail)', () => {
    // Caller code destructures these three names — pin the surface
    // so a future refactor cannot silently add new keys (which would
    // be tolerated by destructuring) or remove existing ones (which
    // would break consumers).
    const out = parseClerkError({
      errors: [{ code: 'form_password_incorrect', message: 'raw' }],
    });
    expect(Object.keys(out).sort()).toEqual(['code', 'isUnverifiedEmail', 'message']);
    expect(typeof out.message).toBe('string');
    expect(typeof out.isUnverifiedEmail).toBe('boolean');
  });

  it('omits `code` from the shape when no entry was found', () => {
    // The no-entry early-return branch deliberately returns only
    // { message, isUnverifiedEmail } — `code` is undefined / absent.
    // Calling code uses `code` as a tag for analytics; spurious
    // `code: undefined` would still type-pass but signal noise.
    const out = parseClerkError(undefined);
    expect('code' in out ? out.code : undefined).toBeUndefined();
  });
});
