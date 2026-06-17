// T-SEC-19 path 1 — forgot-password → reset.
//
// Flow under test (PRD-13 §7 / T-42):
//   /forgot-password  → enter email → Clerk sends `reset_password_email_code`
//                       → "Check your inbox" confirmation card.
//   /reset-password   → enter the 6-digit code + new password → "Password
//                       reset" success card → continue to /dashboard.
//
// Signed-out flow — does NOT use the clerkSignedInTest fixture.
//
// What we can assert WITHOUT a live mailbox
// -----------------------------------------
// The 6-digit reset code is delivered by email; an unattended CI run can't
// read it unless the operator wires a mailbox-read step (see README "Reading
// the reset code"). So this spec splits into two tiers:
//
//   Tier A (always runs when E2E_BASE_URL is set): the *request* leg —
//     submit an email, assert the "Check your inbox" confirmation renders.
//     This proves the Clerk `signIn.create({ strategy: reset_password_email_code })`
//     call path works end to end against the real instance.
//
//   Tier B (runs when CLERK_RESET_CODE is provided by a mailbox-read fixture):
//     the *consume* leg — navigate to /reset-password, type the code + a new
//     password, assert the success card. Skipped with a clear reason otherwise.

import { test, expect, HAS_E2E_ENV, SKIP_NO_ENV } from '../fixtures/auth-flows';

// Collection-time gate: when E2E_BASE_URL is unset, skip the WHOLE file during
// load so Playwright contributes zero runnable tests and never boots the local
// dev server (a describe-scope skip is a *runtime* skip — too late to stop the
// webServer spawn). This keeps `pnpm test:e2e` green + fast without a target.
test.skip(!HAS_E2E_ENV, SKIP_NO_ENV);

// A throwaway address the operator routes to a readable inbox (e.g. a +tag on
// a Mailosaur / Clerk-test catch-all). Falls back to a deterministic value so
// Tier A can still exercise the request path; Clerk replies 200 for unknown
// emails too (it never leaks account existence), so the confirmation renders
// regardless.
const RESET_EMAIL = process.env.CLERK_RESET_EMAIL ?? 'reset-e2e@nexvert.test';
const RESET_CODE = process.env.CLERK_RESET_CODE ?? null;
const RESET_NEW_PASSWORD = process.env.CLERK_RESET_NEW_PASSWORD ?? 'Nexvert-E2E-Reset-1!';

test.describe('Auth · forgot-password → reset (T-SEC-19 #1)', () => {
  test('Tier A — requesting a reset code shows the "Check your inbox" card', async ({ page }) => {
    await page.goto('/forgot-password');

    // The request form: a single email field + submit (ForgotPassword.tsx).
    await page.getByLabel(/email/i).fill(RESET_EMAIL);
    await page.getByRole('button', { name: /send|reset|continue/i }).first().click();

    // Success state swaps the card title to "Check your inbox" (ForgotPassword.tsx:75).
    await expect(page.getByText(/check your inbox/i)).toBeVisible({ timeout: 15_000 });

    // The confirmation offers a "back to login" affordance — proves the
    // post-request CTA cluster rendered, not just the heading.
    await expect(page.getByRole('link', { name: /login|sign in/i }).first()).toBeVisible();
  });

  test('Tier B — consuming the code on /reset-password sets a new password', async ({ page }) => {
    test.skip(
      !RESET_CODE,
      'Reset code consume-leg requires CLERK_RESET_CODE from a mailbox-read fixture. ' +
        'See tests/e2e/auth/README.md "Reading the reset code".',
    );

    // ResetPassword.tsx reads the target email from the query string.
    await page.goto(`/reset-password?email=${encodeURIComponent(RESET_EMAIL)}`);

    // Step 1: the 6-digit code via the InputOTP (6 slots).
    const otp = page.getByRole('textbox').first();
    await otp.click();
    await page.keyboard.type(RESET_CODE!);

    await page.getByRole('button', { name: /verify|continue/i }).first().click();

    // Step 2: new password + confirm (htmlFor "password" / "confirmPassword").
    await page.getByLabel(/^new password$/i).fill(RESET_NEW_PASSWORD);
    await page.getByLabel(/confirm new password/i).fill(RESET_NEW_PASSWORD);
    await page.getByRole('button', { name: /reset|set password|continue/i }).first().click();

    // Success: "Password reset" card → continue lands on /dashboard.
    await expect(page.getByText(/password reset/i)).toBeVisible({ timeout: 15_000 });
  });
});
