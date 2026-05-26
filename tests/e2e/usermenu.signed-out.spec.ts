// Signed-out UserMenu E2E coverage. Runs without any auth setup — useful as
// a smoke test in CI even when CLERK_TEST_* env vars are absent.
//
// PRD-14 §6.4 anchors all assertions here. The header on a signed-out session
// renders `<SignedOutCTAs>` in place of the avatar; both buttons preserve the
// current path via `?from=<currentPath>` on non-landing, non-auth routes.

import { test, expect } from '@playwright/test';
import {
  signedOutCtas,
  signInCta,
  signUpCta,
  userMenuTrigger,
} from './fixtures/selectors';

test.describe('UserMenu (signed-out)', () => {
  test('renders Sign in + Sign up CTAs on internal pages, not the avatar', async ({ page }) => {
    // `/login` itself doesn't render the header CTAs (it IS the auth page),
    // so we land on an internal page that DOES render the full header chrome
    // but whose route is publicly reachable while signed-out. PRD-14 §6.4
    // example uses `/tools` — we use `/` as the canonical landing surface +
    // a non-landing public route to exercise the variant flip.
    await page.goto('/');

    await expect(signedOutCtas(page)).toBeVisible();
    await expect(signInCta(page)).toBeVisible();
    await expect(signUpCta(page)).toBeVisible();

    // The avatar trigger must NOT render — it only appears when Clerk reports
    // a signed-in session.
    await expect(userMenuTrigger(page)).toHaveCount(0);
  });

  test('landing page makes Sign up the primary CTA', async ({ page }) => {
    // PRD-14 §6.4 variant-by-route: on `/` Sign up = primary, Sign in = ghost.
    // Buttons get `class="...bg-primary..."` from shadcn when `variant="default"`,
    // so we assert on the resolved background-color via getComputedStyle.
    await page.goto('/');

    const signUp = signUpCta(page);
    const signIn = signInCta(page);

    const signUpBg = await signUp.evaluate((el) => getComputedStyle(el).backgroundColor);
    const signInBg = await signIn.evaluate((el) => getComputedStyle(el).backgroundColor);

    // We don't assert exact OKLCH values (theme can change), just that the two
    // resolve to different paints — the "default" variant has a non-transparent
    // background, the "ghost" variant resolves to rgba(0,0,0,0) / "transparent".
    expect(signUpBg).not.toBe(signInBg);
  });

  test('Sign in CTA on an internal route preserves ?from=<path>', async ({ page }) => {
    // PRD-14 §6.4 + PRD-13 §7.1. We pick a route that exists in the SPA's
    // route table and is reachable while signed-out. `/about` is a safe
    // canonical pick if it exists; otherwise fall back to any 404 page —
    // the same `?from=` contract applies because <SignedOutCTAs> reads
    // location.pathname regardless of whether the route resolves.
    await page.goto('/some-internal-page');

    const href = await signInCta(page).getAttribute('href');
    expect(href).not.toBeNull();
    // Sign-in destination is `/login`; the `from` query must encode the
    // current pathname.
    expect(href).toMatch(/^\/login\?from=/);
    expect(decodeURIComponent(href!)).toContain('/some-internal-page');
  });

  test('Sign up CTA on an internal route preserves ?from=<path>', async ({ page }) => {
    await page.goto('/some-internal-page');

    const href = await signUpCta(page).getAttribute('href');
    expect(href).not.toBeNull();
    expect(href).toMatch(/^\/signup\?from=/);
    expect(decodeURIComponent(href!)).toContain('/some-internal-page');
  });

  test('clicking Sign in navigates to /login with the from= param', async ({ page }) => {
    await page.goto('/some-internal-page');
    await signInCta(page).click();

    await expect(page).toHaveURL((url) => {
      return url.pathname === '/login' && url.searchParams.get('from') !== null;
    });
  });

  test('mobile viewport (320 px) stacks the CTAs column-reverse', async ({ page }) => {
    // PRD-14 §6.4 mobile rule. The cluster's flex direction flips below the
    // md breakpoint; we read flex-direction off the wrapper to assert.
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto('/');

    const cluster = signedOutCtas(page);
    await expect(cluster).toBeVisible();

    const flexDirection = await cluster.evaluate((el) => getComputedStyle(el).flexDirection);
    expect(flexDirection).toBe('column-reverse');

    // Sanity: at 320 px both buttons still fit without horizontal scroll.
    const hasOverflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth > document.documentElement.clientWidth;
    });
    expect(hasOverflow).toBe(false);
  });

  test('landing page (`/`) does NOT preserve ?from=', async ({ page }) => {
    // PRD-14 §6.4 + SignedOutCTAs.shouldPreserveFrom — landing has no
    // meaningful deep-link to return to, so the href is bare.
    await page.goto('/');

    const signInHref = await signInCta(page).getAttribute('href');
    const signUpHref = await signUpCta(page).getAttribute('href');

    expect(signInHref).toBe('/login');
    expect(signUpHref).toBe('/signup');
  });
});
