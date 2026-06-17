// Playwright config for Nexvert portal E2E tests.
// T-HDR-15 (PRD-14 §14): "E2E tests: open dropdown, click each item, verify
// destination, verify focus restore, verify mobile sheet open/close".
//
// Spec layout
// -----------
// tests/e2e/
//   ├── README.md                      ← how to run + auth env vars
//   ├── fixtures/
//   │    ├── auth.ts                   ← shared `clerkSignedInTest` fixture
//   │    └── selectors.ts              ← stable role/label selectors for UserMenu
//   ├── usermenu.signed-out.spec.ts    ← no Clerk session needed
//   ├── usermenu.signed-in.spec.ts     ← gated on CLERK_TEST_EMAIL/PASSWORD
//   └── usermenu.mobile.spec.ts        ← 320 px viewport + sheet variant
//
// Why a single browser (chromium) by default
// ------------------------------------------
// The dropdown / sheet behaviour we test is Radix + react-router; cross-engine
// rendering parity is already covered by Radix's own test matrix. Running
// firefox + webkit here would 3x our CI time without finding portal-specific
// regressions. Operators can enable more projects via PLAYWRIGHT_BROWSERS=all.
//
// Why webServer + reuseExistingServer
// -----------------------------------
// Local dev: if the operator already has `pnpm dev` running, Playwright reuses
// it. CI: Playwright spawns `pnpm dev` fresh. Either way the tests hit the
// canonical Vite dev server (not a custom test server), so any drift between
// "tests pass" and "what I see in the browser" is impossible.

import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.PORT) || 5173;
const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? `http://localhost:${PORT}`;
const RUN_ALL_BROWSERS = process.env.PLAYWRIGHT_BROWSERS === 'all';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',

  // PRD-14 §11: a11y contract is part of T-HDR-15's verification — failing
  // tests should leave the trace + screenshot + DOM snapshot so we can see
  // exactly where focus restoration / sheet dismissal went wrong.
  use: {
    baseURL: BASE_URL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    // Default to a desktop viewport — the mobile spec overrides via project.
    viewport: { width: 1280, height: 800 },
  },

  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    ...(RUN_ALL_BROWSERS
      ? [
          {
            name: 'firefox',
            use: { ...devices['Desktop Firefox'] },
          },
          {
            name: 'webkit',
            use: { ...devices['Desktop Safari'] },
          },
        ]
      : []),
  ],

  // webServer spawns the local Vite dev server for specs that target it
  // (the UserMenu specs). The T-SEC-19 / T-GDRIVE-93 suites added under
  // tests/e2e/{auth,drive} target a *deployed* origin via E2E_BASE_URL +
  // PLAYWRIGHT_BASE_URL; when those point at a remote preview we must NOT
  // boot a local dev server (it would be unused and 2-minute-timeout-flaky in
  // CI). So: skip the local webServer whenever PLAYWRIGHT_BASE_URL is an
  // explicit non-localhost origin. Local runs (default localhost:5173) keep
  // the spawn-or-reuse behaviour unchanged.
  webServer: isRemoteTarget(BASE_URL)
    ? undefined
    : {
        command: 'pnpm dev',
        url: BASE_URL,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
        stdout: 'pipe',
        stderr: 'pipe',
      },
});

/** True when the Playwright target is an explicit remote origin (a deployed
 *  preview / staging), as opposed to the default local dev server. */
function isRemoteTarget(url: string): boolean {
  if (!process.env.PLAYWRIGHT_BASE_URL) return false;
  try {
    const { hostname } = new URL(url);
    return hostname !== 'localhost' && hostname !== '127.0.0.1';
  } catch {
    return false;
  }
}
