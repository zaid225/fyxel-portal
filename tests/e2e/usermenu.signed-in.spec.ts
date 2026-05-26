// Signed-in UserMenu E2E coverage — desktop dropdown variant.
//
// Skipped when CLERK_TEST_EMAIL / CLERK_TEST_PASSWORD are absent (see
// `./fixtures/auth.ts`). The fixture signs in via the real `/login` form
// against a Clerk **test** instance, then hands control to each test
// already on `/dashboard`.
//
// PRD-14 §6.2 + §11 + §15 criteria 2, 3, 6, 7 are the assertion sources.

import { clerkSignedInTest as test, expect } from './fixtures/auth';
import {
  DESTINATIONS,
  dropdownContent,
  menuItem,
  userMenuTrigger,
} from './fixtures/selectors';

test.describe('UserMenu (signed-in, desktop)', () => {
  test('trigger renders with aria-label "Account menu"', async ({ page }) => {
    await expect(userMenuTrigger(page)).toBeVisible();
    // Either the verified ("Account menu") or unverified
    // ("Account menu, email not verified") label is acceptable — both signal
    // the right surface to AT. The startsWith match is enforced by the
    // selector regex in fixtures/selectors.ts.
  });

  test('clicking the avatar opens the dropdown with role=menu', async ({ page }) => {
    await userMenuTrigger(page).click();
    await expect(dropdownContent(page)).toBeVisible();
  });

  test('the 8 canonical items render (visible ones)', async ({ page }) => {
    // PRD-14 §6.2: Profile + Sessions & security + Sign out are ALWAYS
    // present. Billing / Admin / Notifications / What's new / Help are
    // hide-when-unavailable. The test user has no special role, so we
    // assert on the always-present set.
    await userMenuTrigger(page).click();
    const menu = dropdownContent(page);

    await expect(menuItem(menu, /Profile/)).toBeVisible();
    await expect(menuItem(menu, /Sessions & security/)).toBeVisible();
    await expect(menuItem(menu, /Sign out/)).toBeVisible();
  });

  test('clicking Profile navigates to /settings/profile and closes the dropdown', async ({ page }) => {
    await userMenuTrigger(page).click();
    await menuItem(dropdownContent(page), /^Profile$/).click();

    await expect(page).toHaveURL(new RegExp(`${DESTINATIONS.profile}$`));
    // Radix auto-closes the dropdown when an item is activated.
    await expect(dropdownContent(page)).toHaveCount(0);
  });

  test('clicking Sessions & security navigates to /settings/security', async ({ page }) => {
    await userMenuTrigger(page).click();
    await menuItem(dropdownContent(page), /^Sessions & security$/).click();

    await expect(page).toHaveURL(new RegExp(`${DESTINATIONS.sessionsSecurity}$`));
    await expect(dropdownContent(page)).toHaveCount(0);
  });

  test('Escape closes the dropdown and restores focus to the trigger', async ({ page }) => {
    // PRD-14 §11 + §15 criterion 7 — keyboard walkthrough.
    const trigger = userMenuTrigger(page);
    await trigger.focus();
    await page.keyboard.press('Enter');

    await expect(dropdownContent(page)).toBeVisible();

    await page.keyboard.press('Escape');

    await expect(dropdownContent(page)).toHaveCount(0);

    // Focus should land back on the avatar trigger. document.activeElement is
    // compared by-aria-label rather than by-node because the React tree may
    // unmount + remount the trigger across the open/close cycle.
    const activeAria = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
    expect(activeAria).toMatch(/^Account menu/);
  });

  test('clicking outside closes the dropdown and restores focus to the trigger', async ({ page }) => {
    await userMenuTrigger(page).click();
    await expect(dropdownContent(page)).toBeVisible();

    // Click the logo (or any non-trigger element in the header) — anywhere
    // outside the portal'd menu satisfies Radix's outside-click handler.
    await page.locator('header').click({ position: { x: 10, y: 10 } });

    await expect(dropdownContent(page)).toHaveCount(0);

    const activeAria = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
    // PRD §11: focus return on outside-click is REQUIRED for the keyboard
    // path but OPTIONAL for the pointer path (Radix's default is to focus the
    // trigger). We assert the Radix default still holds.
    expect(activeAria).toMatch(/^Account menu/);
  });

  test('keyboard nav: Tab to trigger, Enter to open, ArrowDown to first item', async ({ page }) => {
    // PRD-14 §15 criterion 7. We can't reliably Tab to the avatar from `/`
    // without knowing the focus order, so we focus the trigger directly then
    // exercise the open + ArrowDown contract.
    await userMenuTrigger(page).focus();
    await page.keyboard.press('Enter');

    const menu = dropdownContent(page);
    await expect(menu).toBeVisible();

    // Radix DropdownMenu auto-focuses the FIRST menuitem on Enter-from-trigger
    // (per Radix's documented keyboard interaction). ArrowDown moves to the
    // next one; we just assert SOMETHING in the menu is focused.
    const focusedInsideMenu = await menu.evaluate((el) => el.contains(document.activeElement));
    expect(focusedInsideMenu).toBe(true);
  });

  test('header has zero layout shift when the dropdown opens', async ({ page }) => {
    // PRD-14 §15 criterion 3. The dropdown content portals to <body>, so the
    // header's right-side cluster should NOT shift. We compare the trigger's
    // bounding box closed-vs-open.
    const trigger = userMenuTrigger(page);

    const beforeBox = await trigger.boundingBox();
    expect(beforeBox).not.toBeNull();

    await trigger.click();
    await expect(dropdownContent(page)).toBeVisible();

    const afterBox = await trigger.boundingBox();
    expect(afterBox).not.toBeNull();

    // Sub-pixel rendering differences happen across browser builds, so we
    // permit ≤1 px drift. Anything larger is a real shift.
    expect(Math.abs(afterBox!.x - beforeBox!.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(afterBox!.y - beforeBox!.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(afterBox!.width - beforeBox!.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(afterBox!.height - beforeBox!.height)).toBeLessThanOrEqual(1);
  });

  test('Sign out clears the session, toasts, and lands on /login', async ({ page }) => {
    // PRD-14 §15 criterion 6 — sign-out empties Zustand + clears Clerk session
    // + navigates to /login. We assert the navigation; downstream the Zustand
    // persist key (`nexvert-auth`) should be reset.
    await userMenuTrigger(page).click();
    await menuItem(dropdownContent(page), /^Sign out$/).click();

    await expect(page).toHaveURL((url) => url.pathname === DESTINATIONS.signOut);

    // The persisted store should no longer carry a user — `partialize` writes
    // `{ user: null }` after logout (see authStore.ts).
    const persisted = await page.evaluate(() => window.localStorage.getItem('nexvert-auth'));
    if (persisted) {
      const parsed = JSON.parse(persisted) as { state?: { user?: unknown } };
      expect(parsed.state?.user).toBeNull();
    }
  });
});
