// AUTH-INIT-14 — full-browser signup → verify → login → logout → login-again.
//
// RECONCILIATION (read before maintaining)
// ----------------------------------------
// AUTH-INIT-14 = the signup → verify → login → logout → login-again lifecycle.
// Three pieces already exist and are NOT duplicated here:
//   * The BACKEND HTTP surface (initialize / idempotent re-init / /api/me
//     defaults / 401 contracts) is asserted as an ordered sequence in
//     `nexvert-backend/tests/smoke/auth-lifecycle.smoke.test.ts`.
//   * The browser LOGOUT → LOGIN-AGAIN round-trip is asserted in
//     `session-lifecycle.spec.ts` (path 6).
// What was MISSING — and what this file adds — is the browser FRONT half:
// driving the real <Signup> form (`src/pages/auth/Signup.tsx`) through
// create-account → email-code verify → landing authenticated, then closing
// the round-trip with logout → login-again so the WHOLE lifecycle reads as
// one Playwright chain (mirroring the backend sequence's intent in a browser).
//
// Signed-OUT flow at the start (signup), so it uses the plain `test` (not the
// auto-sign-in fixture). Gated on E2E_BASE_URL like every auth spec.
//
// What we can assert WITHOUT a live mailbox
// -----------------------------------------
// Clerk delivers the email-verification code by email; an unattended CI run
// can't read it unless the operator wires a mailbox-read step (same constraint
// as forgot-password Tier B). So the spec splits into tiers:
//
//   Tier A (always runs when E2E_BASE_URL is set): the create-account leg —
//     fill name + a fresh email + password, submit, and assert the page
//     advances to the "Verify your email" step with the OTP input. This proves
//     the `signUp.create()` + `prepareEmailAddressVerification()` path works
//     end to end against the real Clerk instance.
//
//   Tier B (runs when SIGNUP_VERIFY=1 + a code source is available): the
//     verify leg — type the 6-digit code, assert the session lands on
//     /dashboard, then logout → login-again with the same credentials. This
//     is destructive (creates a real Clerk user) so it is opt-in.

import { test, expect, HAS_E2E_ENV, SKIP_NO_ENV } from '../fixtures/auth-flows';
import { setupClerkTestingToken } from '@clerk/testing/playwright';

// Collection-time gate — skip the whole file when no target env so Playwright
// never boots the local dev server without a target (see
// forgot-password.spec.ts for the rationale: a describe-scope skip is a
// *runtime* skip, too late to stop the webServer spawn).
test.skip(!HAS_E2E_ENV, SKIP_NO_ENV);

// Opt-in for the destructive verify+login legs (they create a real Clerk user).
const RUN_VERIFY = process.env.SIGNUP_VERIFY === '1';

// A fresh email per run keeps signup idempotent across reruns. The operator
// routes SIGNUP_EMAIL_DOMAIN (or the default) to a readable catch-all so the
// code can be retrieved for Tier B. We tag the local-part with the run id so
// repeated CI runs don't collide on an existing Clerk identity.
const EMAIL_DOMAIN = process.env.SIGNUP_EMAIL_DOMAIN ?? 'nexvert.test';
const FRESH_EMAIL =
  process.env.SIGNUP_EMAIL ??
  `signup-e2e-${Date.now().toString(36)}@${EMAIL_DOMAIN}`;
const SIGNUP_PASSWORD = process.env.SIGNUP_PASSWORD ?? 'Nexvert-E2E-Signup-1!';
const SIGNUP_FIRST = process.env.SIGNUP_FIRST_NAME ?? 'Ada';
const SIGNUP_LAST = process.env.SIGNUP_LAST_NAME ?? 'Lovelace';
// The 6-digit verification code, read from a mailbox fixture (see README
// "Reading the verification code"). When absent, Tier B skips.
const SIGNUP_CODE = process.env.SIGNUP_VERIFY_CODE ?? null;

test.describe('Auth · signup lifecycle (AUTH-INIT-14, browser front half)', () => {
  // Tier A — create-account → the "Verify your email" step renders. Always
  // runs (non-destructive: Clerk holds the sign-up attempt pending until the
  // code is consumed, so an un-verified attempt creates no usable identity).
  test('Tier A — create-account advances to the email-verify step', async ({ page }) => {
    // Bypass Clerk bot protection (needs the publishable key; the helper sets
    // its own testing-token cookie). Must run before the SDK loads.
    await setupClerkTestingToken({ page });

    await page.goto('/signup');

    // The email/password sign-up form (Signup.tsx, step === 'form'). Fields are
    // labelled via <Label htmlFor>; match by accessible name.
    await page.getByLabel(/first name/i).fill(SIGNUP_FIRST);
    await page.getByLabel(/last name/i).fill(SIGNUP_LAST);
    await page.getByLabel(/^email$/i).fill(FRESH_EMAIL);
    // Two password fields (password + confirm). Fill both; PasswordStrength +
    // the zod resolver gate submission.
    const pwFields = page.getByLabel(/password/i);
    await pwFields.first().fill(SIGNUP_PASSWORD);
    await pwFields.last().fill(SIGNUP_PASSWORD);

    // The email-path submit is the "Create account" primary action (the
    // Google button is a separate "Sign up with Google"). Match the email one.
    await page.getByRole('button', { name: /create account|sign up$/i }).first().click();

    // Success advances to step === 'verify': the "Verify your email" card with
    // the 6-digit InputOTP + "Verify email" button (Signup.tsx:215+).
    await expect(page.getByText(/verify your email/i)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(new RegExp(FRESH_EMAIL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'))).toBeVisible();
    await expect(page.getByRole('button', { name: /verify email/i })).toBeVisible();
  });

  // Tier B — verify the code → land authenticated → logout → login-again.
  // Destructive (creates a real Clerk user) + needs a code source: gated on
  // SIGNUP_VERIFY=1 AND a SIGNUP_VERIFY_CODE (or a wired mailbox fixture).
  test('Tier B — verify → /dashboard → logout → login-again round-trip', async ({ page }) => {
    test.skip(
      !RUN_VERIFY || !SIGNUP_CODE,
      'Destructive signup verify leg requires SIGNUP_VERIFY=1 and SIGNUP_VERIFY_CODE ' +
        'from a mailbox-read fixture (it creates a real Clerk user). ' +
        'See tests/e2e/auth/README.md "Reading the verification code".',
    );

    await setupClerkTestingToken({ page });

    // --- signup → verify step (same as Tier A) ---
    await page.goto('/signup');
    await page.getByLabel(/first name/i).fill(SIGNUP_FIRST);
    await page.getByLabel(/last name/i).fill(SIGNUP_LAST);
    await page.getByLabel(/^email$/i).fill(FRESH_EMAIL);
    const pwFields = page.getByLabel(/password/i);
    await pwFields.first().fill(SIGNUP_PASSWORD);
    await pwFields.last().fill(SIGNUP_PASSWORD);
    await page.getByRole('button', { name: /create account|sign up$/i }).first().click();
    await expect(page.getByText(/verify your email/i)).toBeVisible({ timeout: 20_000 });

    // --- verify: type the 6-digit code into the InputOTP ---
    const otp = page.getByRole('textbox').first();
    await otp.click();
    await page.keyboard.type(SIGNUP_CODE!);
    await page.getByRole('button', { name: /verify email/i }).click();

    // Verified → setActive → /api/users/initialize → navigate to /dashboard
    // (Signup.onVerifyCode). The JIT-fallback means navigation isn't blocked
    // on initialize, so the landing assertion is the contract.
    await expect(page).toHaveURL((url) => url.pathname === '/dashboard' || url.pathname === '/', {
      timeout: 25_000,
    });

    // --- logout (via the UserMenu, mirrors session-lifecycle.spec.ts path 6) ---
    await page.getByRole('button', { name: /^Account menu/ }).click();
    await page
      .getByRole('menu')
      .getByRole('menuitem', { name: /^Sign out$/ })
      .click();
    await expect(page).toHaveURL(/\/login(\?|$)/, { timeout: 15_000 });

    // --- login-again with the just-created credentials → /dashboard ---
    await setupClerkTestingToken({ page });
    await page.getByLabel(/email/i).fill(FRESH_EMAIL);
    await page.getByLabel(/password/i).fill(SIGNUP_PASSWORD);
    await page.getByRole('button', { name: /^(continue|sign in)$/i }).first().click();
    await expect(page).toHaveURL((url) => url.pathname === '/dashboard' || url.pathname === '/', {
      timeout: 20_000,
    });
  });
});
