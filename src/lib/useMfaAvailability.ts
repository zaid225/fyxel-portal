// useMfaAvailability — reads Clerk's *instance-level* MFA setting.
//
// User-reported gap (2026-06-03):
//   "make multi factor auth in the admin and portal side options because
//   it contains permission — if we off from clerk console nothing should
//   restrict multi factor auth. When we enable [in Clerk] then [the MFA
//   UI] should come. If [turned] off from Clerk, we close the permission;
//   MFA UI also will be hidden on portal and admin."
//
// What this hook returns
// ─────────────────────────────────────────────────────────────────────────
// `available`:
//   - `true`  — Clerk's instance settings have AT LEAST ONE second-factor
//               strategy enabled (TOTP / SMS / backup_code / passkey-as-2FA).
//               MFA UI MUST render; MFA enforcement gates SHOULD run.
//   - `false` — Clerk's instance has NO second-factor strategy enabled.
//               MFA UI MUST be hidden; MFA enforcement gates SHOULD
//               pass-through (no MfaGate redirect, no sensitive-action
//               freshness challenge, no enrol prompt).
//   - `null`  — Detection failed (Clerk SDK shape changed, environment
//               not yet hydrated, anonymous user). The CALLER decides:
//               for UI hiding, prefer NOT to hide (avoid hiding-then-
//               showing flash on first paint). For permission gates,
//               prefer to ENFORCE (fail-closed when uncertain).
//
// `isLoaded`:
//   Mirrors Clerk's load state. The combination `(isLoaded: true,
//   available: null)` means "Clerk loaded, but we couldn't determine the
//   instance setting" — treat as best-effort.
//
// Why this is defensive (multi-path environment access)
// ─────────────────────────────────────────────────────────────────────────
// Clerk's React SDK (`@clerk/clerk-react@5.x`) does NOT expose the
// instance environment via a stable hook. The shape is reachable via
// `useClerk()` instance properties that have shifted across minor
// versions:
//
//   - `__internal_environment` (Clerk v5.x — internal-but-stable)
//   - `__experimental_environment` (older v5)
//   - `_environment` (v4 holdover)
//
// We probe all three and fall back to `null` if none yield a usable
// `userSettings` object. A future Clerk version that promotes one of
// these to a public hook will still satisfy this code without changes —
// the hook layers above the property access stay correct.
//
// Detection heuristic
// ─────────────────────────────────────────────────────────────────────────
// Primary signal: `userSettings.signIn.second_factor.enabled === true`.
// This is the canonical Clerk console "Multi-factor authentication"
// toggle. When an operator turns MFA off in the Clerk dashboard, this
// flips to `false`.
//
// Secondary signal (anti-flake): if `signIn.second_factor` is missing,
// scan `userSettings.attributes` for any attribute where
// `used_for_second_factor === true` AND `enabled === true`. Catches the
// case where Clerk reorganises the settings hierarchy.

import { useMemo } from 'react';
import { useClerk } from '@clerk/clerk-react';

export interface MfaAvailability {
  /**
   * `true` — at least one second-factor strategy is enabled at the
   * Clerk instance level (operator toggled it on in Clerk console).
   * `false` — no second-factor strategy enabled (operator toggled off).
   * `null` — could not determine (Clerk shape unknown, env not hydrated).
   */
  available: boolean | null;
  /** Mirrors Clerk's load state. */
  isLoaded: boolean;
}

/** Names of attribute keys that signify a second-factor capability. */
const SECOND_FACTOR_ATTRIBUTE_KEYS = [
  'authenticator_app',
  'totp',
  'backup_code',
  'phone_number',
  'passkey',
] as const;

/**
 * Read the Clerk `Environment` object from a `Clerk` instance via the
 * known historical property paths. Returns `null` if none are populated.
 */
function readEnvironment(clerk: unknown): unknown {
  if (!clerk || typeof clerk !== 'object') return null;
  const c = clerk as Record<string, unknown>;
  return (
    c.__internal_environment ?? c.__experimental_environment ?? c._environment ?? null
  );
}

/**
 * Pull `userSettings` from an environment object. Defensive against
 * shape drift.
 */
function readUserSettings(env: unknown): Record<string, unknown> | null {
  if (!env || typeof env !== 'object') return null;
  const e = env as Record<string, unknown>;
  const us = e.userSettings;
  return us && typeof us === 'object' ? (us as Record<string, unknown>) : null;
}

/**
 * Decide MFA availability from a `userSettings` object. Returns `null`
 * if neither signal path is conclusive.
 */
function resolveAvailability(
  userSettings: Record<string, unknown> | null,
): boolean | null {
  if (!userSettings) return null;

  // Primary: signIn.second_factor.enabled
  const signIn = userSettings.signIn;
  if (signIn && typeof signIn === 'object') {
    const sf = (signIn as Record<string, unknown>).second_factor;
    if (sf && typeof sf === 'object') {
      const enabled = (sf as Record<string, unknown>).enabled;
      if (typeof enabled === 'boolean') return enabled;
    }
  }

  // Secondary: attribute scan
  const attrs = userSettings.attributes;
  if (attrs && typeof attrs === 'object') {
    const a = attrs as Record<string, unknown>;
    for (const key of SECOND_FACTOR_ATTRIBUTE_KEYS) {
      const entry = a[key];
      if (!entry || typeof entry !== 'object') continue;
      const e = entry as Record<string, unknown>;
      if (e.used_for_second_factor === true && e.enabled === true) return true;
    }
    // Attributes object was found but no second-factor flag was set ⇒
    // explicitly disabled, not "unknown".
    return false;
  }

  return null;
}

/**
 * `useMfaAvailability` — instance-level MFA capability detection.
 *
 * Hook is safe for anonymous users (returns `{ available: null,
 * isLoaded: clerkLoaded }`). The MFA UI surfaces in this repo are gated
 * behind `<ProtectedRoute>`, so the anonymous case is moot for those —
 * but the hook itself is repo-agnostic.
 */
export function useMfaAvailability(): MfaAvailability {
  const clerk = useClerk();
  const isLoaded = Boolean((clerk as { loaded?: boolean } | undefined)?.loaded);

  const available = useMemo(() => {
    if (!isLoaded) return null;
    const env = readEnvironment(clerk);
    const userSettings = readUserSettings(env);
    return resolveAvailability(userSettings);
  }, [clerk, isLoaded]);

  return { available, isLoaded };
}

// ─────────────────────────────────────────────────────────────────────────
// Test-only exports — the pure helpers above are unit-tested via these
// so the hook itself can stay as a thin wrapper. Production code MUST
// only consume `useMfaAvailability` (or the type) — these are exported
// so the test file doesn't need to bypass the module boundary.
// ─────────────────────────────────────────────────────────────────────────
export const __test = {
  readEnvironment,
  readUserSettings,
  resolveAvailability,
};
