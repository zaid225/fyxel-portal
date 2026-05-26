// useEmailVerification — single source of truth for the user's primary-email
// verification status. PRD-14 §6.1 + §6.2 + §14 T-HDR-11.
//
// Surfaces that depend on this hook:
//   - UserMenuTrigger    — 8px status dot on the 32px header trigger avatar
//   - UserMenuHeader     — 8px status dot on the lg (40px) dropdown header avatar
//   - UserMenuItems      — "Verify your email" alert row at the TOP of the items
//                          list (prepended above Profile so it's the first item
//                          a user sees when the dot drew their attention).
//   - MobileUserMenu     — same dot on both the trigger avatar and the XL
//                          (64px) sheet header avatar, plus the alert row.
//
// Why a shared hook (not inline `useUser()` reads)
// ------------------------------------------------
// The unverified surface has FOUR consumers across two render trees (desktop
// dropdown + mobile sheet). Inlining the `primaryEmailAddress?.verification?.
// status === 'verified'` check in each consumer would (a) duplicate the
// string-literal compare (typo risk if a future Clerk SDK bump renames it),
// (b) leak Clerk's UserResource shape into chrome components that otherwise
// only need a boolean, and (c) make it harder to audit "every place we treat
// the user as unverified" — `grep` for `useEmailVerification` instead of
// scanning every `useUser()` call. The existing `VerifiedEmailGate.tsx`
// route guard intentionally keeps its inline check (it needs Clerk's
// `isLoaded` for the FullPageSpinner branch in a way that doesn't apply to
// chrome components, which never render a spinner — they just skip the dot).
//
// Loading semantics
// -----------------
// During the brief window where Clerk is loading (`isLoaded === false`), we
// return `{ isUnverified: false, isLoaded: false }` so the dot/alert STAY
// HIDDEN. This avoids a flash of the alert during the first paint — the
// status dot/alert only render once Clerk has confirmed the user's state.
// Once `isLoaded === true`, signed-out users (Clerk `user === null`) also
// return `isUnverified: false` because the UserMenu container already
// switches to `<SignedOutCTAs />` before this hook is consulted; that branch
// is just defense in depth.
//
// Per `@clerk/shared` types, `verification.status` is
//   'unverified' | 'verified' | 'transferable' | 'failed' | 'expired'
// Anything that is NOT literally `'verified'` is treated as unverified
// (matches the contract already documented in progress.txt T-AUTH-08 +
// T-AUTH-09 + VerifiedEmailGate.tsx).

import { useUser } from '@clerk/clerk-react';

export interface EmailVerificationState {
  /** True when Clerk has loaded AND the primary email is NOT verified. */
  isUnverified: boolean;
  /** Mirrors Clerk's `isLoaded` — consumers can suppress the dot pre-load. */
  isLoaded: boolean;
}

export function useEmailVerification(): EmailVerificationState {
  const { isLoaded, user } = useUser();

  if (!isLoaded || !user) {
    return { isUnverified: false, isLoaded };
  }

  const status = user.primaryEmailAddress?.verification?.status;
  const isUnverified = status !== 'verified';

  return { isUnverified, isLoaded };
}
