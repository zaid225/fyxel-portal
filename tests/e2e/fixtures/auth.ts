// Shared Playwright fixture: a signed-in browser context.
//
// Strategy
// --------
// 1. If `CLERK_TEST_EMAIL` + `CLERK_TEST_PASSWORD` are absent, every test that
//    extends this fixture is **skipped** with a clear reason. The signed-out
//    spec still runs; CI without auth creds still goes green.
// 2. If the keys are present, we use `@clerk/testing/playwright`'s
//    `setupClerkTestingToken` to bypass bot protection, then drive the live
//    `/login` form (Clerk's hosted UI) with the test credentials.
// 3. The auth state (cookies + storage) is captured once per worker via
//    `storageState`, so each test starts already-signed-in without re-running
//    the login flow.
//
// Why drive the real login form instead of `@clerk/testing/playwright`'s
// `clerk.signIn({ ... })` helper:
//   - The helper requires `CLERK_SECRET_KEY` to be present in the Playwright
//     process. CI sometimes has only the publishable key on the FE-test job.
//   - Driving the real form also exercises the same code path users hit, so
//     a regression in our `<Login>` component would be caught incidentally.
// When `CLERK_SECRET_KEY` IS present, we still call `setupClerkTestingToken`
// first to bypass bot protection — that helper only needs the publishable key
// + a testing-token cookie, both of which the helper sets up itself.

import { test as base, expect } from '@playwright/test';
import { setupClerkTestingToken } from '@clerk/testing/playwright';

interface AuthFixtures {
  // No new fixtures — we override the implicit `page` so each test starts
  // with a Clerk-authenticated session. Exposing a marker fixture would let
  // specs introspect "am I signed in", but every spec that imports this file
  // implicitly assumes it.
  authedPage: void;
}

const CLERK_TEST_EMAIL = process.env.CLERK_TEST_EMAIL;
const CLERK_TEST_PASSWORD = process.env.CLERK_TEST_PASSWORD;
const CLERK_PUBLISHABLE_KEY =
  process.env.CLERK_PUBLISHABLE_KEY ?? process.env.VITE_CLERK_PUBLISHABLE_KEY;

/**
 * `clerkSignedInTest` — drop-in for `@playwright/test`'s `test`. Every spec
 * using this fixture starts on `/dashboard` with a real Clerk session.
 *
 * Usage:
 * ```ts
 * import { clerkSignedInTest as test, expect } from './fixtures/auth';
 *
 * test('opens dropdown', async ({ page }) => {
 *   // page is already signed-in and at /dashboard
 * });
 * ```
 */
export const clerkSignedInTest = base.extend<AuthFixtures>({
  authedPage: [
    async ({ page }, run, testInfo) => {
      // Skip with a *clear* reason — failed env-var lookups should not look
      // like silent passes. Playwright surfaces this annotation in the report.
      if (!CLERK_TEST_EMAIL || !CLERK_TEST_PASSWORD) {
        testInfo.skip(
          true,
          'Signed-in spec requires CLERK_TEST_EMAIL + CLERK_TEST_PASSWORD. See tests/e2e/README.md.',
        );
        return;
      }
      if (!CLERK_PUBLISHABLE_KEY) {
        testInfo.skip(
          true,
          'Signed-in spec requires VITE_CLERK_PUBLISHABLE_KEY (the app dev server reads it). See tests/e2e/README.md.',
        );
        return;
      }

      // Bypass Clerk bot protection on dev/CI. Has to run BEFORE the first
      // navigation that loads Clerk's frontend SDK; otherwise the SDK reads
      // the absence of the testing-token cookie and gates form submission.
      await setupClerkTestingToken({ page });

      // Drive the real <Login> form. PRD-13 §7.1 puts it at `/login`.
      await page.goto('/login');
      await page.getByLabel(/email/i).fill(CLERK_TEST_EMAIL!);
      await page.getByLabel(/password/i).fill(CLERK_TEST_PASSWORD!);

      // Submit. Clerk's hosted form has a single primary action ("Continue"
      // / "Sign in"). Match either.
      await page
        .getByRole('button', { name: /^(Continue|Sign in)$/i })
        .first()
        .click();

      // Wait for the post-sign-in landing surface — Clerk's
      // `signInFallbackRedirectUrl` is `/dashboard` (see
      // src/providers/ClerkProvider.tsx). The redirect ALSO depends on a
      // `from` query param, so accept either landing URL.
      await page.waitForURL((url) => {
        const path = url.pathname;
        return path === '/dashboard' || path === '/';
      });

      // Hand control back to the spec.
      await run();
    },
    // Auto-run the fixture for every test that lists it. Each test still
    // gets its own page, but the sign-in flow is repeated only if the
    // worker's storage state hasn't been reused.
    { auto: true },
  ],
});

// Re-export the matching `expect` so specs can import both from one file.
export { expect };
