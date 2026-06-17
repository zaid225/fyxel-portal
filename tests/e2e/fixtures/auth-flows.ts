// Shared helpers for the T-SEC-19 auth-lifecycle E2E specs.
//
// Why a second fixture file (alongside `auth.ts`)
// -----------------------------------------------
// `auth.ts` exposes `clerkSignedInTest` — a fixture that auto-signs-in every
// test that uses it. The T-SEC-19 suite needs TWO additional things that
// `auth.ts` deliberately doesn't provide:
//
//   1. A *file-scope* env gate keyed on `E2E_BASE_URL`. The task contract is:
//      "skipped unless E2E_BASE_URL is set (so CI/staging runs them, local
//      `pnpm test` doesn't)". `auth.ts` only gates on CLERK_TEST_*; some of
//      the T-SEC-19 paths (forgot-password, MFA-challenge) are *signed-out*
//      flows that still must skip without a target env. `requireE2eEnv()`
//      centralises that gate.
//
//   2. A re-export of `clerkSignedInTest` so the signed-in specs
//      (change-password, mfa-enroll, session-lifecycle) import everything
//      auth-related from one place.
//
// Skip philosophy
// ---------------
// We use `test.skip(condition, reason)` at the top of each describe so the
// Playwright report shows these as *skipped with a reason*, never as silent
// passes. An operator reading CI output can tell at a glance that the auth
// E2E ran (env set) vs was deferred (env unset).

import { test as base, expect } from '@playwright/test';

export { clerkSignedInTest } from './auth';
export { expect };

/** The base test, re-exported so signed-OUT specs (forgot-password,
 *  mfa-challenge) can use the plain `test` without the auto-sign-in fixture. */
export const test = base;

/** Target origin for the auth E2E. When unset, every auth spec skips.
 *  Mirrors the backend smoke `BASE_URL` contract but namespaced for the
 *  browser suite so the two can be wired independently in CI. */
export const E2E_BASE_URL = process.env.E2E_BASE_URL ?? null;

/** True when the suite is allowed to run against a real target. */
export const HAS_E2E_ENV = E2E_BASE_URL !== null && E2E_BASE_URL !== '';

/** True when signed-in flows can authenticate (Clerk test credentials wired).
 *  Re-checked here so signed-in specs can skip with a *credential-specific*
 *  reason distinct from the no-target-env reason. */
export const HAS_CLERK_CREDS =
  !!process.env.CLERK_TEST_EMAIL && !!process.env.CLERK_TEST_PASSWORD;

/** Reason strings surfaced in the Playwright report. */
export const SKIP_NO_ENV =
  'T-SEC-19 auth E2E requires E2E_BASE_URL (the staging/preview origin). ' +
  'See tests/e2e/auth/README.md.';
export const SKIP_NO_CREDS =
  'This signed-in auth path requires CLERK_TEST_EMAIL + CLERK_TEST_PASSWORD ' +
  'against a Clerk *test* instance. See tests/e2e/auth/README.md.';

/**
 * Navigate a signed-in page to the Security settings surface and wait for the
 * page container to render. Centralised so a route rename (PRD-13 §7.1 puts it
 * at `/settings/security`) touches one place.
 */
export async function gotoSecurity(page: import('@playwright/test').Page): Promise<void> {
  await page.goto('/settings/security');
  await expect(page.getByTestId('security-page')).toBeVisible();
}
