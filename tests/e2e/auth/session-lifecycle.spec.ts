// T-SEC-19 paths 5 + 6 — session expiry/refresh AND logout → re-login.
//
// Path 5 (session expiry/refresh): the portal mounts `SessionExpiryListener`
// at the App root (T-AUTH-09). When `lib/api.ts` sees a 401 / UNAUTHORIZED it
// emits `session.expired`; the listener fires Clerk signOut + clears Zustand +
// clears the TanStack cache, then redirects to /login. We exercise the
// observable surface two ways:
//   5a. SessionsList revoke — a signed-in user can list active sessions and
//       revoke a sibling session (SessionsList.tsx, testid-instrumented).
//   5b. Forced-expiry redirect — dispatch the `session.expired` event the
//       listener subscribes to and assert the redirect to /login. This is the
//       cheap, deterministic way to prove the expiry→sign-out wiring without
//       waiting for a real token TTL to lapse.
//
// Path 6 (logout → re-login): sign out via the UserMenu, land on /login, then
// sign back in with the same credentials and land on /dashboard. The sign-out
// half is already covered by usermenu.signed-in.spec.ts; here we add the
// *re-login* continuation so the full round-trip is one assertion chain.

import {
  clerkSignedInTest as test,
  expect,
  HAS_E2E_ENV,
  HAS_CLERK_CREDS,
  SKIP_NO_ENV,
  SKIP_NO_CREDS,
  gotoSecurity,
} from '../fixtures/auth-flows';
import { setupClerkTestingToken } from '@clerk/testing/playwright';

// Collection-time gate — skip the whole file when no target env.
test.skip(!HAS_E2E_ENV, SKIP_NO_ENV);

const EMAIL = process.env.CLERK_TEST_EMAIL ?? '';
const PASSWORD = process.env.CLERK_TEST_PASSWORD ?? '';

test.describe('Auth · session lifecycle (T-SEC-19 #5 + #6)', () => {
  test.skip(!HAS_CLERK_CREDS, SKIP_NO_CREDS);

  test('5a — sessions list renders the current session row', async ({ page }) => {
    await gotoSecurity(page);
    // SessionsList resolves to one of: loading → list | error | empty.
    // A signed-in user always has at least the current session.
    await expect(page.getByTestId('sessions-list')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('sessions-row-current')).toBeVisible();
    await expect(page.getByTestId('sessions-current-badge')).toBeVisible();
  });

  test('5a — revoke-all confirm dialog opens when other sessions exist', async ({ page }) => {
    await gotoSecurity(page);
    await expect(page.getByTestId('sessions-list')).toBeVisible({ timeout: 15_000 });

    const revokeAll = page.getByTestId('sessions-revoke-all');
    // The CTA only renders when there are OTHER sessions. A fresh single-session
    // user won't have it — skip with a reason rather than fail.
    test.skip(
      (await revokeAll.count()) === 0,
      'No other sessions to revoke for this user — open a 2nd session to exercise revoke-all.',
    );

    await revokeAll.click();
    await expect(page.getByTestId('sessions-revoke-all-dialog')).toBeVisible();
    await expect(page.getByTestId('sessions-revoke-all-confirm')).toBeVisible();
  });

  test('5b — a session.expired event redirects to /login', async ({ page }) => {
    await page.goto('/dashboard');

    // SessionExpiryListener subscribes to the `session.expired` CustomEvent
    // dispatched by lib/api.ts on a 401. Dispatch it directly to prove the
    // listener → signOut → redirect wiring without forging a 401 round-trip.
    await page.evaluate(() => {
      window.dispatchEvent(new CustomEvent('session.expired'));
    });

    await expect(page).toHaveURL(/\/login(\?|$)/, { timeout: 15_000 });
  });

  test('6 — logout → re-login round-trip lands back on /dashboard', async ({ page }) => {
    // Sign out via the UserMenu (mirrors usermenu.signed-in.spec.ts).
    await page.goto('/dashboard');
    await page.getByRole('button', { name: /^Account menu/ }).click();
    await page
      .getByRole('menu')
      .getByRole('menuitem', { name: /^Sign out$/ })
      .click();
    await expect(page).toHaveURL(/\/login(\?|$)/, { timeout: 15_000 });

    // Re-login with the same credentials.
    await setupClerkTestingToken({ page });
    await page.getByLabel(/email/i).fill(EMAIL);
    await page.getByLabel(/password/i).fill(PASSWORD);
    await page.getByRole('button', { name: /^(continue|sign in)$/i }).first().click();

    await expect(page).toHaveURL((url) => url.pathname === '/dashboard' || url.pathname === '/', {
      timeout: 20_000,
    });
  });
});
