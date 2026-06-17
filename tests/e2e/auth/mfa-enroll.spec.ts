// T-SEC-19 path 3 — MFA / TOTP enrolment (signed-in).
//
// Flow under test (PRD §9.1 / MfaSection + TotpEnrollDialog): a signed-in
// user with MFA *disabled* opens /settings/security, clicks "Enable MFA",
// the TotpEnrollDialog prepares a TOTP secret (QR + manual secret), the user
// types a 6-digit code from an authenticator, verifies, and the card flips to
// the enabled state with recovery codes. MfaSection / TotpEnrollDialog were
// instrumented with `data-testid` markers EXPLICITLY for this suite.
//
// The hard part: the verify step needs a *live* TOTP code derived from the
// secret the dialog just generated. CI can't read an authenticator app, so we
// support a `TOTP_SECRET_SOURCE=dom` strategy: read the manual secret from
// `mfa-enrol-secret`, compute the current 6-digit code with `otplib`-style
// HMAC in-page, and submit it. That helper is gated behind
// `MFA_ENROLL_VERIFY=1` because it (a) needs the totp compute dep available in
// the page context and (b) permanently enables MFA on the test user. Without
// it we assert the dialog reaches the scan/verify state and stop.

import {
  clerkSignedInTest as test,
  expect,
  HAS_E2E_ENV,
  HAS_CLERK_CREDS,
  SKIP_NO_ENV,
  SKIP_NO_CREDS,
  gotoSecurity,
} from '../fixtures/auth-flows';

// Collection-time gate — skip the whole file when no target env.
test.skip(!HAS_E2E_ENV, SKIP_NO_ENV);

const RUN_VERIFY = process.env.MFA_ENROLL_VERIFY === '1';
// When the operator provides a pre-computed TOTP code (e.g. from a sidecar
// authenticator service), use it directly. Otherwise the verify leg skips.
const PRECOMPUTED_TOTP = process.env.MFA_ENROLL_TOTP_CODE ?? null;

test.describe('Auth · MFA/TOTP enrol (T-SEC-19 #3)', () => {
  test.skip(!HAS_CLERK_CREDS, SKIP_NO_CREDS);

  test('security page shows the MFA card with an enable/disable state', async ({ page }) => {
    await gotoSecurity(page);
    const card = page.getByTestId('mfa-card');
    await expect(card).toBeVisible();
    // data-mfa-enabled is "true"/"false" — proves the card resolved Clerk's
    // twoFactorEnabled umbrella flag, not a loading shimmer.
    await expect(card).toHaveAttribute('data-mfa-enabled', /^(true|false)$/);
  });

  test('clicking Enable MFA opens the enrol dialog and reaches the scan state', async ({ page }) => {
    await gotoSecurity(page);

    const card = page.getByTestId('mfa-card');
    const isEnabled = (await card.getAttribute('data-mfa-enabled')) === 'true';
    test.skip(
      isEnabled,
      'Test user already has MFA enabled — enrol path needs a user with MFA OFF. ' +
        'Use a dedicated CLERK_TEST_EMAIL with no second factor, or run mfa-challenge.spec first ' +
        'to disable. See README.',
    );

    await page.getByTestId('mfa-enable-button').click();

    const dialog = page.getByTestId('mfa-enrol-dialog');
    await expect(dialog).toBeVisible();

    // The dialog prepares a TOTP secret; once ready, the scan block renders
    // with a QR (mfa-enrol-qr) + manual secret (mfa-enrol-secret) + code field.
    await expect(page.getByTestId('mfa-enrol-scan')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('mfa-enrol-secret')).toBeVisible();
    await expect(page.getByTestId('mfa-enrol-code')).toBeVisible();
    await expect(page.getByTestId('mfa-enrol-verify')).toBeVisible();
  });

  test('verifying a TOTP code enables MFA and shows recovery codes (destructive)', async ({ page }) => {
    test.skip(
      !RUN_VERIFY,
      'MFA verify leg requires MFA_ENROLL_VERIFY=1 (it permanently enables MFA ' +
        'on the test user) plus a way to produce a valid TOTP code. See README.',
    );

    await gotoSecurity(page);
    const card = page.getByTestId('mfa-card');
    test.skip((await card.getAttribute('data-mfa-enabled')) === 'true', 'MFA already enabled.');

    await page.getByTestId('mfa-enable-button').click();
    await expect(page.getByTestId('mfa-enrol-scan')).toBeVisible({ timeout: 15_000 });

    // Derive the code: either the operator supplied one, or compute it from the
    // manual secret in-page via the WebCrypto-backed helper (README documents
    // the totp() implementation injected via addInitScript).
    let code = PRECOMPUTED_TOTP;
    if (!code) {
      const secret = (await page.getByTestId('mfa-enrol-secret').innerText()).replace(/\s+/g, '');
      code = await page.evaluate(
        // @ts-expect-error — __nexvertTotp is injected by the README's init script.
        (s: string) => (window.__nexvertTotp ? window.__nexvertTotp(s) : null),
        secret,
      );
    }
    test.skip(!code, 'No TOTP code available (set MFA_ENROLL_TOTP_CODE or inject __nexvertTotp).');

    const otp = page.getByTestId('mfa-enrol-code').getByRole('textbox').first();
    await otp.click();
    await page.keyboard.type(code!);
    await page.getByTestId('mfa-enrol-verify').click();

    // Enabled: backup-code block renders, dialog later closes, card flips.
    await expect(page.getByTestId('mfa-enrol-backup')).toBeVisible({ timeout: 15_000 });
  });
});
