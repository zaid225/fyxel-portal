# Header — Visual Regression Baselines

**Task:** T-HDR-14 — PRD-14 §14
**Scope:** Header chrome (`src/components/layout/Header.tsx` + `src/components/layout/header/**`)
**Matrix size:** 8 base variants (2 auth states × 2 viewports × 2 theme modes), plus 2 supplementary "open" variants.

This directory is the **manual-storyshot** flavour of visual regression coverage for the Header. It is the variant called out in PRD-14 §14 ("Chromatic if available, else manual storyshots"). The repo today ships no Storybook and no Chromatic; once those land, the matrix in `matrix.json` is the contract a Chromatic / Playwright `toHaveScreenshot` runner can iterate over.

## Layout

```
tests/visual/header/
├── README.md          ← you are here
├── matrix.json        ← machine-readable 8-variant matrix + checklists
└── baselines/         ← committed PNG baselines, one per variant
    ├── .gitkeep
    ├── signed-out-desktop-light.png   (captured by operator)
    ├── signed-out-desktop-dark.png
    ├── signed-out-mobile-light.png
    ├── signed-out-mobile-dark.png
    ├── signed-in-desktop-light.png
    ├── signed-in-desktop-dark.png
    ├── signed-in-mobile-light.png
    └── signed-in-mobile-dark.png
```

The `.gitkeep` is committed so the directory is reachable from CI. The PNGs are **not committed in scaffold state** — they are captured by the operator on the first Header-touching iteration that wants a baseline, then committed. Subsequent regressions are diffed against those committed PNGs.

## Why manual instead of fake-auth

The dev-aid page at `/dev/header-snapshots` does NOT mock auth. The reason is structural, not laziness:

- `SessionExpiryListener` is mounted at the App root and calls `useAuth()`.
- `useAuth()` has an effect that mirrors Clerk's `isSignedIn` into `useAuthStore`.
- If Clerk says signed-out, the effect calls `storeLogout()` on every render — overwriting any fake state the dev page sets.

We could disable `SessionExpiryListener` in dev, but that would change the runtime shape of the app being captured (the very thing visual regression should preserve). So the operator manages auth via real Clerk sign-in/sign-out. This matches what production users actually do.

## Capture procedure

For each of the 8 variants in `matrix.json`:

1. **Set auth state:**
   - **signed-out:** Sign out via the avatar menu → "Sign out". Confirm `<SignedOutCTAs>` renders (Sign in / Sign up buttons).
   - **signed-in:** Sign in at `/login` with any Clerk test account. Confirm `<UserMenuTrigger>` renders (avatar).

2. **Set viewport:**
   - **desktop:** DevTools → Toggle device toolbar OFF (or set "Responsive" → 1280 × 800, DPR 2). Browser viewport must be ≥ 768 px so `useIsMobile()` returns false.
   - **mobile:** DevTools → Toggle device toolbar ON → set 320 × 640 (DPR 2). Browser viewport must be ≤ 767 px so `useIsMobile()` returns true.

3. **Set theme mode:**
   - **light:** Click `<HeaderModeButton>` (sun/moon icon in the live Header) until the sun icon is showing. The dark class on `<html>` should be absent (`document.documentElement.classList` does NOT include `dark`).
   - **dark:** Same button, until the moon icon is showing. The `<html>` element should have `class="dark"`.

4. **Set theme palette:** Use the default Nexvert seed palette (`__nexvert_seed__`). If you previously selected a tweakcn theme via `<HeaderThemeButton>`, switch back to Default. The baselines are NOT captured against alternative palettes — see `matrix.json` → `dimensions.themeId`.

5. **Capture the Header strip:**
   - DevTools → Cmd-Shift-P → "Capture screenshot" (full viewport) OR use the OS screenshot tool to capture the rectangle from `top: 0` to `top: var(--header-height)` (default 64 px) by full width.
   - Save as `tests/visual/header/baselines/<variant-id>.png` where `<variant-id>` matches the `id` field in `matrix.json` (e.g., `signed-in-desktop-light.png`).

6. **Verify the checklist:** For the variant you just captured, walk through the `checklist` array in `matrix.json` and confirm each item is visually true in the PNG. If a checklist item is wrong, the regression is in the code — fix the code, recapture.

7. **Commit:** `git add tests/visual/header/baselines/<variant-id>.png` and commit alongside the change that prompted the recapture.

## When to recapture

- After ANY change to:
  - `src/components/layout/Header.tsx`
  - `src/components/layout/header/**`
  - `src/components/layout/Layout.tsx` (header is composed inside Layout)
  - `src/index.css` token values that affect header surfaces (--header-height, --background, --border, --primary, --foreground)
  - `src/lib/themes/**` if the default seed palette changes
- Spot-check at least 1 variant per change to catch unintentional drift.
- Recapture the full 8 only when the change is deliberately Header-shape-affecting (e.g., adding a new icon button, changing the responsive breakpoint).

## When to diff

If you suspect drift but the PRs don't list a Header change:

1. Open the previously committed baseline (e.g., `baselines/signed-in-desktop-light.png`) side-by-side with a fresh capture taken following the same procedure.
2. If pixel-diff matters, use a CLI: `npx pixelmatch baselines/<variant>.png /tmp/new.png /tmp/diff.png 0.1` (≤ 0.1 mismatch ratio = acceptable AA-rendering noise).
3. Surface the diff in the PR description; either accept the new baseline (recapture + commit) or revert the offending change.

## Future automation

When T-HDR-15 (Playwright E2E) lands, that runner can extend with `await expect(page.locator('header')).toHaveScreenshot(...)` keyed off `matrix.json`'s `variants[]`. The matrix file is structured to drive that loop without rewrites — see `matrix.json` → `comparisonStrategy.futureAutomation`.

When Storybook lands (no current task), each variant becomes a story and Chromatic auto-handles capture + diff in CI.

## Operator dev-aid

A dev-only page at `/dev/header-snapshots` (gated by `import.meta.env.DEV`) renders the live `<Layout>` (so the real Header is at the top of the page) plus a body panel that:

- Shows the 8-variant matrix as a checklist.
- Hints at the current resolved auth state / viewport / theme mode.
- Lists the exact actions to take for each variant.

This page is purely a capture worksheet. It is treeshaken in production builds.
