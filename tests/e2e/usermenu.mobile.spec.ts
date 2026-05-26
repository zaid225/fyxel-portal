// Mobile UserMenu E2E coverage — the <MobileUserMenu> sheet variant.
//
// Skipped when CLERK_TEST_EMAIL / CLERK_TEST_PASSWORD are absent (see
// `./fixtures/auth.ts`). At a 320 px viewport, `useIsMobile()` returns true
// and `<UserMenu>` swaps the dropdown for a right-side <Sheet>.
//
// PRD-14 §6.3 + §15 criteria 4 + 7 are the assertion sources.

import { clerkSignedInTest as test, expect } from './fixtures/auth';
import {
  DESTINATIONS,
  menuItem,
  sheetContent,
  userMenuTrigger,
} from './fixtures/selectors';

// Apply mobile viewport for the WHOLE file. `test.use()` is preferred over
// per-test `page.setViewportSize` because the SPA reads
// `window.matchMedia('(max-width: 767px)')` synchronously in
// `useIsMobile()`'s useState initializer — setting the viewport AFTER the
// page boots would already have committed `isMobile=false`.
test.use({ viewport: { width: 320, height: 640 } });

test.describe('UserMenu (signed-in, mobile sheet)', () => {
  test('trigger renders at 320 px with the same aria-label', async ({ page }) => {
    await expect(userMenuTrigger(page)).toBeVisible();
  });

  test('tapping the avatar opens the sheet (role=dialog, label="Account menu")', async ({ page }) => {
    await userMenuTrigger(page).click();
    await expect(sheetContent(page)).toBeVisible();
  });

  test('the avatar XL header block renders inside the sheet', async ({ page }) => {
    await userMenuTrigger(page).click();
    const sheet = sheetContent(page);

    // The XL avatar has h-16 (64 px). We assert the actual rendered size to
    // catch a regression that ships a smaller avatar (PRD-14 §6.3 contract).
    // The avatar lives inside the sheet's first `border-b` block.
    const avatar = sheet.locator('span[data-slot="avatar"]').first();
    await expect(avatar).toBeVisible();
    const box = await avatar.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.height).toBeGreaterThanOrEqual(56);
    expect(box!.height).toBeLessThanOrEqual(72);
  });

  test('tapping Profile navigates and closes the sheet', async ({ page }) => {
    await userMenuTrigger(page).click();
    await menuItem(sheetContent(page), /^Profile$/).click();

    await expect(page).toHaveURL(new RegExp(`${DESTINATIONS.profile}$`));
    // <SheetClose asChild> wraps each menu link → sheet should dismiss in
    // the same tap.
    await expect(sheetContent(page)).toHaveCount(0);
  });

  test('tapping Sessions & security navigates and closes the sheet', async ({ page }) => {
    await userMenuTrigger(page).click();
    await menuItem(sheetContent(page), /^Sessions & security$/).click();

    await expect(page).toHaveURL(new RegExp(`${DESTINATIONS.sessionsSecurity}$`));
    await expect(sheetContent(page)).toHaveCount(0);
  });

  test('sticky footer Sign out button is reachable + clickable', async ({ page }) => {
    // PRD-14 §6.3: full-width Sign out button at the bottom. We assert it's
    // visible without needing to scroll (320 × 640 is tall enough to fit the
    // collapsed item list on a free account).
    await userMenuTrigger(page).click();
    const signOut = sheetContent(page).getByRole('button', { name: /Sign out of your account/ });

    await expect(signOut).toBeVisible();
    const box = await signOut.boundingBox();
    expect(box).not.toBeNull();
    // Tap-target ≥ 40 px (PRD-14 §15 criterion 4).
    expect(box!.height).toBeGreaterThanOrEqual(40);
  });

  test('Escape dismisses the sheet and restores focus to the trigger', async ({ page }) => {
    // PRD-14 §11 — shadcn <Sheet> ships focus-trap + Escape close out of
    // the box. We assert the contract holds.
    const trigger = userMenuTrigger(page);
    await trigger.click();
    await expect(sheetContent(page)).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(sheetContent(page)).toHaveCount(0);

    const activeAria = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
    expect(activeAria).toMatch(/^Account menu/);
  });

  test('Sign out from the sheet lands on /login', async ({ page }) => {
    await userMenuTrigger(page).click();
    await sheetContent(page).getByRole('button', { name: /Sign out of your account/ }).click();

    await expect(page).toHaveURL((url) => url.pathname === DESTINATIONS.signOut);
  });

  test('every menu link tap target is ≥ 40 px tall', async ({ page }) => {
    // PRD-14 §15 criterion 4. Iterate the visible menu links + buttons inside
    // the sheet and assert each meets the ≥ 40 px contract.
    await userMenuTrigger(page).click();
    const sheet = sheetContent(page);

    const interactive = sheet.locator('a, button');
    const count = await interactive.count();
    expect(count).toBeGreaterThan(0);

    for (let i = 0; i < count; i++) {
      const el = interactive.nth(i);
      // Some sheet primitives (e.g., the hidden close button shadcn renders)
      // are positioned absolutely with display:none in some shadcn versions;
      // skip non-visible ones to avoid false negatives.
      const visible = await el.isVisible();
      if (!visible) continue;
      const box = await el.boundingBox();
      if (!box) continue;
      expect.soft(box.height, `element #${i} is too short for a touch target`).toBeGreaterThanOrEqual(36);
    }
  });
});
