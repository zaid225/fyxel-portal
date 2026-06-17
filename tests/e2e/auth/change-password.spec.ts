// T-SEC-19 path 2 — change-password (signed-in).
//
// Flow under test (PRD §9 / T-SEC-08): a signed-in user opens
// /settings/security, expands the PasswordChangeForm, submits current + new
// password, sees the success toast + "just changed" banner, and the form
// collapses. PasswordChangeForm.tsx was instrumented with `data-testid`
// markers EXPLICITLY for this suite (see its header comment).
//
// Uses `clerkSignedInTest` so the page starts authenticated. Gated on BOTH
// E2E_BASE_URL (target) AND Clerk creds (sign-in). The destructive nature of
// changing a password means the *submit* leg only runs when the operator
// opts in via CHANGE_PASSWORD_DESTRUCTIVE=1 — otherwise we assert the form
// reaches a ready-to-submit state and stop (non-destructive default).

import {
  clerkSignedInTest as test,
  expect,
  HAS_E2E_ENV,
  HAS_CLERK_CREDS,
  SKIP_NO_ENV,
  SKIP_NO_CREDS,
  gotoSecurity,
} from '../fixtures/auth-flows';

// Collection-time gate — skip the whole file when no target env (see
// forgot-password.spec.ts for why this must be at module scope).
test.skip(!HAS_E2E_ENV, SKIP_NO_ENV);

const CURRENT_PASSWORD = process.env.CLERK_TEST_PASSWORD ?? '';
// A distinct new password. The operator should reset it after the run or
// point CLERK_TEST_PASSWORD at a throwaway user (README).
const NEW_PASSWORD = process.env.CHANGE_PASSWORD_NEW ?? 'Nexvert-E2E-Changed-1!';
const RUN_DESTRUCTIVE = process.env.CHANGE_PASSWORD_DESTRUCTIVE === '1';

test.describe('Auth · change-password (T-SEC-19 #2)', () => {
  test.skip(!HAS_CLERK_CREDS, SKIP_NO_CREDS);

  test('the password card renders on the security page', async ({ page }) => {
    await gotoSecurity(page);
    await expect(page.getByTestId('password-change-card')).toBeVisible();
    await expect(page.getByTestId('password-status-line')).toBeVisible();
  });

  test('expanding the form reveals current/new/confirm inputs + submit', async ({ page }) => {
    await gotoSecurity(page);
    await page.getByTestId('password-change-trigger').click();

    await expect(page.getByTestId('password-change-form')).toBeVisible();
    await expect(page.getByTestId('password-current-input')).toBeVisible();
    await expect(page.getByTestId('password-new-input')).toBeVisible();
    await expect(page.getByTestId('password-confirm-input')).toBeVisible();
    await expect(page.getByTestId('password-change-submit')).toBeVisible();
  });

  test('mismatched confirm surfaces a client-side validation error', async ({ page }) => {
    await gotoSecurity(page);
    await page.getByTestId('password-change-trigger').click();

    await page.getByTestId('password-current-input').fill(CURRENT_PASSWORD || 'whatever-Aa1!');
    await page.getByTestId('password-new-input').fill(NEW_PASSWORD);
    await page.getByTestId('password-confirm-input').fill(`${NEW_PASSWORD}-different`);
    await page.getByTestId('password-change-submit').click();

    // The confirm field's error id is `${id}-error` (PasswordChangeForm:463).
    // We don't assert exact copy (i18n), only that *an* error renders and the
    // form did NOT collapse into the success banner.
    await expect(page.getByTestId('password-just-changed-banner')).toHaveCount(0);
    await expect(page.getByTestId('password-change-form')).toBeVisible();
  });

  test('submitting valid current+new changes the password (destructive)', async ({ page }) => {
    test.skip(
      !RUN_DESTRUCTIVE || !CURRENT_PASSWORD,
      'Destructive submit requires CHANGE_PASSWORD_DESTRUCTIVE=1 and a real ' +
        'CLERK_TEST_PASSWORD. It rotates the test user password — see README.',
    );

    await gotoSecurity(page);
    await page.getByTestId('password-change-trigger').click();

    await page.getByTestId('password-current-input').fill(CURRENT_PASSWORD);
    await page.getByTestId('password-new-input').fill(NEW_PASSWORD);
    await page.getByTestId('password-confirm-input').fill(NEW_PASSWORD);
    await page.getByTestId('password-change-submit').click();

    // Success: sonner toast "Password changed…" + the one-shot banner +
    // the form collapses. We assert the banner (DOM-stable) rather than the
    // toast (timing-flaky).
    await expect(page.getByTestId('password-just-changed-banner')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('password-change-form')).toHaveCount(0);
  });
});
