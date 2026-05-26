# Nexvert Portal — E2E Tests

**Task:** T-HDR-15 (PRD-14 §14)
**Scope:** Header `<UserMenu>` — open dropdown, click each item, verify destination, verify focus restore, verify mobile sheet open/close. See `planning/002-batch-02-core-platform/prds/prd-14-profile-dropdown-and-app-shell-auth.md#T-HDR-15` for the full spec.

These tests run with Playwright. They drive the real Vite dev server (`pnpm dev`) at `http://localhost:5173` — there is no mocked app server.

## Quick start

```bash
# One-time: install browser binaries
pnpm test:e2e:install

# Run the signed-out spec (no env vars needed)
pnpm test:e2e tests/e2e/usermenu.signed-out.spec.ts

# Run the full suite (signed-in specs skip cleanly if env vars are absent)
pnpm test:e2e

# Headed / debug
pnpm test:e2e:headed
pnpm test:e2e:ui
```

## Environment variables

| Variable | Purpose | Required for |
|---|---|---|
| `VITE_CLERK_PUBLISHABLE_KEY` | Clerk SDK key (used by the app itself). Must be a **test** key. | Any signed-in spec |
| `CLERK_TEST_EMAIL` | Email of a real Clerk test user with a password strategy. | `usermenu.signed-in.spec.ts`, `usermenu.mobile.spec.ts` |
| `CLERK_TEST_PASSWORD` | Password for the same test user. | Same as above |
| `CLERK_SECRET_KEY` | Server-side secret key. Lets `@clerk/testing` mint a testing token so sign-in bypasses bot protection on dev/CI. | Recommended for the signed-in specs |
| `PLAYWRIGHT_BASE_URL` | Override the URL Playwright targets. Default `http://localhost:5173`. | Only when running against a deployed preview |
| `PLAYWRIGHT_BROWSERS=all` | Also runs the firefox + webkit projects. | Optional cross-engine sweep |

When `CLERK_TEST_EMAIL` / `CLERK_TEST_PASSWORD` are missing, the signed-in fixture marks every test using it as **skipped** with a clear reason — the suite still passes locally and in CI without auth set up. This matches PRD-14 §15 acceptance criterion 7 (keyboard walkthrough), which we exercise in the signed-in spec.

## What each spec covers

### `usermenu.signed-out.spec.ts` (no auth needed)

- `<SignedOutCTAs>` renders both "Sign in" and "Sign up" buttons on internal pages.
- Variant flip on landing (`/`): Sign up = primary, Sign in = ghost; internal pages flip.
- Click "Sign in" preserves the current path via `?from=` per PRD-14 §6.4.
- Click "Sign up" preserves the current path via `?from=`.
- Mobile (320 px) viewport stacks the CTAs column-reverse per the §6.4 mobile rule.
- The "Account menu" trigger is **not** present (no auth → no avatar).

### `usermenu.signed-in.spec.ts` (signed-in fixture)

- Avatar trigger renders with `aria-label="Account menu"` (or "Account menu, email not verified" when applicable).
- Click avatar → dropdown opens with `role="menu"` content.
- Each visible menu item navigates to its canonical destination:
  - Profile → `/settings/profile`
  - Sessions & security → `/settings/security`
  - Theme + Mode rows operate the existing controls (open the nested ThemeSwitcher, click outside, verify outer dropdown still open per PRD-14 §16 OQ-6 — outer stays open).
  - Sign out → calls Clerk's signOut, navigates to `/login`, store cleared.
- **Focus restore (PRD-14 §11 + §15 criterion 7):**
  - Open via keyboard (Tab to avatar → Enter), Escape closes, focus returns to the trigger.
  - Open via click, click outside, focus returns to the trigger.
- Header has zero layout shift between closed and open states (PRD-14 §15 criterion 3 — captured via `getBoundingClientRect` on the right-side container).

### `usermenu.mobile.spec.ts` (signed-in fixture, 320 px viewport)

- `useIsMobile()` resolves to true at 320 px → `<MobileUserMenu>` (Sheet) renders.
- Tap avatar → SheetContent visible (`role="dialog"`, `aria-labelledby` → "Account menu").
- Avatar XL block shows name + email + workspace · plan line.
- Tap "Profile" → URL is `/settings/profile`, sheet auto-closes via `<SheetClose>`.
- Sticky footer "Sign out" button is reachable when content overflows.
- Escape dismisses the sheet, focus returns to the trigger.
- Touch targets ≥ 40 px (PRD-14 §15 criterion 4 — measured via `getBoundingClientRect`).

## Why no fake-auth shim

Visual regression's README spells out the reasoning (`tests/visual/header/README.md` § "Why manual instead of fake-auth"); the short version: `SessionExpiryListener` is mounted at the App root and would overwrite any forced Zustand state on every render, because Clerk's `isSignedIn` is the source of truth.

So the signed-in specs use Clerk's real sign-in flow against a real Clerk **test instance** (publishable + secret keys with `test_` prefix). `@clerk/testing/playwright`'s `setupClerkTestingToken` is used so we don't hit bot-protection rate limits during local + CI sweeps.

## Adding a new spec

1. Drop a `*.spec.ts` file under `tests/e2e/`.
2. If the spec needs an authenticated session, import `clerkSignedInTest` from `./fixtures/auth.ts` and use it instead of the default `test` export.
3. Prefer stable selectors from `./fixtures/selectors.ts` — they centralise the role + aria-label conventions so a header refactor only touches that file.
4. Keep each spec under ~200 LOC. Split by behaviour, not by component.

## Out of scope (for this task)

- Cross-browser sweep (firefox / webkit) — opt-in via `PLAYWRIGHT_BROWSERS=all`. Local default is chromium-only.
- Performance budgets (PRD-14 §15 criterion 1 — "dropdown opens in <100 ms"). Tracked separately under PRD-30 perf budgets.
- Theme palette × dropdown visual diffs — owned by `tests/visual/header/` (T-HDR-14).
- Admin-app variant — admin repo will get its own `tests/e2e/usermenu.spec.ts` once T-HDR-12 lands.
