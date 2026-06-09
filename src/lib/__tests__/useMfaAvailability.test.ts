// Unit tests for the MFA-availability detection helpers
// (`src/lib/useMfaAvailability.ts`).
//
// These tests focus on the PURE helpers (`readEnvironment`,
// `readUserSettings`, `resolveAvailability`) because they encode all of
// the business logic. The React hook itself is a thin wrapper around
// them — a separate integration test in the MfaSection / MfaGate suites
// exercises the wire-up.
//
// What's pinned
// ─────────────────────────────────────────────────────────────────────────
//   1. `readEnvironment` accepts ALL three Clerk version paths
//      (`__internal_environment`, `__experimental_environment`,
//      `_environment`) and returns `null` for unknown shapes / nullish
//      input.
//   2. `readUserSettings` defensively returns `null` when the env is
//      missing or `userSettings` is not an object.
//   3. `resolveAvailability` honours the **primary signal first**:
//      `signIn.second_factor.enabled` wins over the attribute scan.
//   4. The attribute scan correctly returns `true` for `totp` /
//      `authenticator_app` / `backup_code` / `phone_number` /
//      `passkey` when `used_for_second_factor && enabled` are both
//      true, and `false` for an `attributes` object that has none.
//   5. Returns `null` when neither path is conclusive (so the caller
//      can fall-open for UI or fail-closed for permission gates).

import { describe, expect, it } from 'vitest';

import { __test } from '@/lib/useMfaAvailability';

const { readEnvironment, readUserSettings, resolveAvailability } = __test;

// ─────────────────────────────────────────────────────────────────────────
// readEnvironment
// ─────────────────────────────────────────────────────────────────────────

describe('readEnvironment', () => {
  it('returns null for nullish / non-object input', () => {
    expect(readEnvironment(null)).toBeNull();
    expect(readEnvironment(undefined)).toBeNull();
    expect(readEnvironment('clerk')).toBeNull();
    expect(readEnvironment(123)).toBeNull();
    expect(readEnvironment(true)).toBeNull();
  });

  it('prefers __internal_environment', () => {
    const env = { userSettings: {} };
    const clerk = {
      __internal_environment: env,
      __experimental_environment: { userSettings: { from: 'experimental' } },
      _environment: { userSettings: { from: 'v4' } },
    };
    expect(readEnvironment(clerk)).toBe(env);
  });

  it('falls back to __experimental_environment when __internal_environment is missing', () => {
    const env = { userSettings: {} };
    const clerk = { __experimental_environment: env, _environment: {} };
    expect(readEnvironment(clerk)).toBe(env);
  });

  it('falls back to _environment as the last-resort source', () => {
    const env = { userSettings: {} };
    const clerk = { _environment: env };
    expect(readEnvironment(clerk)).toBe(env);
  });

  it('returns null when no known property path is present', () => {
    expect(readEnvironment({ someOtherField: 'value' })).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────
// readUserSettings
// ─────────────────────────────────────────────────────────────────────────

describe('readUserSettings', () => {
  it('returns null for nullish / non-object env', () => {
    expect(readUserSettings(null)).toBeNull();
    expect(readUserSettings(undefined)).toBeNull();
    expect(readUserSettings(42)).toBeNull();
  });

  it('returns null when userSettings is missing or not an object', () => {
    expect(readUserSettings({})).toBeNull();
    expect(readUserSettings({ userSettings: null })).toBeNull();
    expect(readUserSettings({ userSettings: 'string' })).toBeNull();
  });

  it('returns the userSettings object when present', () => {
    const us = { attributes: {} };
    expect(readUserSettings({ userSettings: us })).toBe(us);
  });
});

// ─────────────────────────────────────────────────────────────────────────
// resolveAvailability — primary signal (signIn.second_factor.enabled)
// ─────────────────────────────────────────────────────────────────────────

describe('resolveAvailability — signIn.second_factor.enabled', () => {
  it('returns true when signIn.second_factor.enabled === true', () => {
    expect(
      resolveAvailability({
        signIn: { second_factor: { enabled: true } },
      }),
    ).toBe(true);
  });

  it('returns false when signIn.second_factor.enabled === false', () => {
    expect(
      resolveAvailability({
        signIn: { second_factor: { enabled: false } },
      }),
    ).toBe(false);
  });

  it('PRIMARY wins over secondary — false signIn flag beats truthy attributes', () => {
    expect(
      resolveAvailability({
        signIn: { second_factor: { enabled: false } },
        attributes: {
          totp: { enabled: true, used_for_second_factor: true },
        },
      }),
    ).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────
// resolveAvailability — secondary signal (attribute scan)
// ─────────────────────────────────────────────────────────────────────────

describe('resolveAvailability — attribute scan', () => {
  it.each([
    ['authenticator_app'],
    ['totp'],
    ['backup_code'],
    ['phone_number'],
    ['passkey'],
  ])('returns true when %s has used_for_second_factor && enabled', (key) => {
    expect(
      resolveAvailability({
        attributes: { [key]: { enabled: true, used_for_second_factor: true } },
      }),
    ).toBe(true);
  });

  it('returns false when attributes exist but none mark second_factor', () => {
    expect(
      resolveAvailability({
        attributes: {
          totp: { enabled: true, used_for_second_factor: false },
          phone_number: { enabled: true, used_for_second_factor: false },
          email_address: { enabled: true, used_for_second_factor: false },
        },
      }),
    ).toBe(false);
  });

  it('ignores attributes where enabled is false even if used_for_second_factor', () => {
    expect(
      resolveAvailability({
        attributes: {
          totp: { enabled: false, used_for_second_factor: true },
        },
      }),
    ).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────
// resolveAvailability — null cases
// ─────────────────────────────────────────────────────────────────────────

describe('resolveAvailability — null when inconclusive', () => {
  it('returns null for null userSettings', () => {
    expect(resolveAvailability(null)).toBeNull();
  });

  it('returns null when neither signIn nor attributes is present', () => {
    expect(resolveAvailability({})).toBeNull();
  });

  it('returns null when signIn lacks second_factor and no attributes', () => {
    expect(resolveAvailability({ signIn: {} })).toBeNull();
  });

  it('returns null when signIn.second_factor exists but enabled is not boolean', () => {
    expect(
      resolveAvailability({
        signIn: { second_factor: { enabled: 'yes' } },
      }),
    ).toBeNull();
  });
});
