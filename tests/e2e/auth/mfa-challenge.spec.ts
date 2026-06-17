// T-SEC-19 path 4 — MFA challenge on login.
//
// RECONCILIATION FINDING (read before maintaining this spec)
// ----------------------------------------------------------
// The portal Login page (`src/pages/login/index.tsx`) implements:
//   * password sign-in  → status === 'complete' → setActive (happy path)
//   * unverified-email   → email_code resend branch
//   * Google OAuth       → authenticateWithRedirect
// It does NOT yet implement a second-factor (TOTP) challenge UI. When
// `signIn.create()` returns a non-complete status (which is what Clerk returns
// when the user has MFA enabled — status === 'needs_second_factor'), the page
// falls into the generic branch:
//     setError('Additional verification required. Please contact support.');
// (login/index.tsx:160). So the full "type your 6-digit code at login" flow
// is UNBUILT in the portal today.
//
// This spec therefore does two honest things:
//   1. Asserts the CURRENT contract: a user WITH MFA enabled who signs in with
//      the right password is NOT silently let through — the page surfaces the
//      "additional verification required" guidance instead of a dashboard.
//      That proves we don't bypass the second factor (a security regression
//      guard) even though the challenge UI isn't built.
//   2. Marks the full TOTP-challenge-at-login flow as `test.fixme` with a
//      pointer to the work needed, so when the second-factor UI lands the
//      placeholder turns into a real assertion instead of being forgotten.
//
// Gated on E2E_BASE_URL. The "current contract" test additionally needs an
// MFA-ENABLED test user's credentials (MFA_USER_EMAIL / MFA_USER_PASSWORD);
// without them it skips with a clear reason rather than asserting nothing.

import { test, expect, HAS_E2E_ENV, SKIP_NO_ENV } from '../fixtures/auth-flows';
import { setupClerkTestingToken } from '@clerk/testing/playwright';

// Collection-time gate — skip the whole file when no target env.
test.skip(!HAS_E2E_ENV, SKIP_NO_ENV);

const MFA_USER_EMAIL = process.env.MFA_USER_EMAIL ?? null;
const MFA_USER_PASSWORD = process.env.MFA_USER_PASSWORD ?? null;

test.describe('Auth · MFA challenge on login (T-SEC-19 #4)', () => {
  test('current contract: an MFA user is NOT signed straight through on password', async ({ page }) => {
    test.skip(
      !MFA_USER_EMAIL || !MFA_USER_PASSWORD,
      'Needs an MFA-enabled test user (MFA_USER_EMAIL + MFA_USER_PASSWORD). ' +
        'See tests/e2e/auth/README.md "MFA challenge".',
    );

    await setupClerkTestingToken({ page });
    await page.goto('/login');
    await page.getByLabel(/email/i).fill(MFA_USER_EMAIL!);
    await page.getByLabel(/password/i).fill(MFA_USER_PASSWORD!);
    await page.getByRole('button', { name: /^(continue|sign in)$/i }).first().click();

    // The page must NOT land on /dashboard (that would mean the second factor
    // was skipped). It either stays on /login showing the guidance error, or —
    // once the challenge UI ships — shows a code input. Assert "not signed in".
    await expect(page).not.toHaveURL(/\/dashboard$/, { timeout: 10_000 });

    // Today's behaviour: the generic guidance message. We match loosely so the
    // assertion survives a copy tweak but still proves the second-factor gate
    // fired rather than a hard error or a silent pass.
    await expect(
      page.getByText(/additional verification|second factor|verification required|two-factor/i),
    ).toBeVisible({ timeout: 10_000 });
  });

  test.fixme('full TOTP challenge: type the 6-digit code at login → dashboard', async () => {
    // BLOCKED ON: portal Login second-factor UI (login/index.tsx currently
    // dead-ends MFA users at status !== 'complete' with a support message).
    // When built, this should:
    //   1. sign in with MFA_USER_EMAIL/PASSWORD,
    //   2. detect the needs_second_factor state → a TOTP code input renders,
    //   3. type a valid code (same TOTP seam as mfa-enroll.spec.ts),
    //   4. assert redirect to /dashboard + session active.
  });
});
