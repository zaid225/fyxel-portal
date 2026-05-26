# UserAvatar — Visual Regression Baselines

**Task:** T-PROF-AUG-08 — PRD-10 §6.1 + §6.8
**Scope:** `src/components/avatar/UserAvatar.tsx`
**Stories source:** `src/components/avatar/UserAvatar.stories.tsx`
**Matrix size:** 15 base variants (5 sizes × {with-image, initials-only, anonymous}), plus 3 supplementary role-ring variants.

This directory is the **manual-storyshot** flavour of visual regression coverage for the `<UserAvatar>` component. It mirrors the per-story matrix in `tests/visual/header/` (T-HDR-14) and is the same pattern called out there: "Chromatic if available, else manual storyshots". Storybook is not yet installed in this repo (deliberate — Batch 02 ships app surfaces, Storybook infra is a later epic). When Storybook + Chromatic land, the per-export structure in `UserAvatar.stories.tsx` is the contract Chromatic auto-handles.

## Why a stories file AND a matrix file

| File | Purpose | Audience |
|---|---|---|
| `src/components/avatar/UserAvatar.stories.tsx` | CSF3 story exports — one per visual state. Storybook-compatible when installed. | Component reviewers, designers, future Storybook |
| `tests/visual/avatar/matrix.json` | Machine-readable cell-by-cell matrix mapping each story to a baseline PNG filename + a per-state checklist. | Visual-regression tooling (Playwright loop, Chromatic, manual diff) |
| `tests/visual/avatar/baselines/*.png` | Committed reference images, one per variant. | Diff source-of-truth |

Both files MUST stay in lockstep — see `matrix.json` → `syncContract` for the rule and the future lint enforcement sketch.

## Layout

```
tests/visual/avatar/
├── README.md          ← you are here
├── matrix.json        ← machine-readable 15-variant matrix + checklists
└── baselines/         ← committed PNG baselines, one per variant
    ├── .gitkeep
    ├── xs-with-image.png
    ├── sm-with-image.png
    ├── md-with-image.png
    ├── lg-with-image.png
    ├── xl-with-image.png
    ├── xs-initials-only.png
    ├── sm-initials-only.png
    ├── md-initials-only.png
    ├── lg-initials-only.png
    ├── xl-initials-only.png
    ├── xs-anonymous.png
    ├── sm-anonymous.png
    ├── md-anonymous.png
    ├── lg-anonymous.png
    └── xl-anonymous.png
```

The `.gitkeep` is committed so the directory is reachable from CI. The PNGs are **not committed in scaffold state** — they are captured on the first iteration that wants a baseline, then committed. Subsequent regressions are diffed against those committed PNGs.

## Capture procedure (manual, today)

Each variant in `matrix.json` corresponds 1:1 to a named export in `UserAvatar.stories.tsx`. To capture a baseline:

1. **Render the story args** in any isolated harness. Two options:
   - **Inline scratch route** (most lightweight): temporarily mount `<UserAvatar {...storyArgs} />` in a dev-only route under `import.meta.env.DEV`, navigate, screenshot, revert the route. This matches the `/dev/header-snapshots` pattern from T-HDR-14.
   - **Future Storybook**: when Storybook is installed, the story renders automatically — `pnpm storybook` → navigate to `Avatar/UserAvatar` → select the variant → capture.

2. **Set theme mode to light** (default). The matrix's base 15 cells are captured against the light Nexvert seed palette. Dark spot-checks are documented in `matrix.json` → `dimensions.themeMode` but are not required for every variant.

3. **Capture the avatar element only.** Use DevTools "Capture node screenshot" on the avatar root, OR a rectangle around it with ≤ 4 px padding. Save as `baselines/<variant-id>.png` where `<variant-id>` matches the `id` field in `matrix.json` (e.g., `md-initials-only.png`).

4. **Walk the per-state checklist** in `matrix.json` → `checklist.<state>`. If a checklist item is wrong, the regression is in the code — fix the code, recapture.

5. **Commit:** `git add tests/visual/avatar/baselines/<variant-id>.png` alongside the change that prompted the recapture.

## When to recapture

- After ANY change to:
  - `src/components/avatar/UserAvatar.tsx` (size classes, role rings, fallback palette, initials logic)
  - `src/components/ui/avatar.tsx` (Radix shadcn primitive — `<Avatar>` / `<AvatarImage>` / `<AvatarFallback>`)
  - `src/index.css` token values that affect avatar surfaces (`--muted`, `--muted-foreground`, `--primary`, `--destructive`, `--background` for ring offsets)
  - `src/lib/themes/**` if the default seed palette changes the colour-pair derivation
  - `src/components/avatar/UserAvatar.stories.tsx` if a story's args change
- Spot-check at least 1 variant per state row (3 captures) per change.
- Recapture the full 15 only when the change is deliberately avatar-shape-affecting (e.g., adding a new size, redefining the fallback palette).

## When to diff

If you suspect drift but the PRs don't list an avatar change:

1. Open the previously committed baseline (e.g., `baselines/md-initials-only.png`) side-by-side with a fresh capture taken following the same procedure.
2. If pixel-diff matters, use a CLI: `npx pixelmatch baselines/<id>.png /tmp/new.png /tmp/diff.png 0.05` (≤ 5% mismatch ratio = acceptable AA-rendering noise).
3. Surface the diff in the PR description; either accept the new baseline (recapture + commit) or revert the offending change.

## Sync rule with stories file

```
src/components/avatar/UserAvatar.stories.tsx     ⟷     tests/visual/avatar/matrix.json
   export const XsWithImage                              { "id": "xs-with-image", "story": "XsWithImage", … }
```

- Add a new story export → add a `variants[]` (or `openVariants[]`) entry with matching `story` and `id`.
- Remove a story export → remove its variant entry AND delete `baselines/<id>.png`.
- Future lint script (`lint:visual-matrix-sync`) will enforce this by comparing the two greps; for now the rule is manual but visible (see `matrix.json` → `syncContract`).

## Future automation

When T-* (Storybook infra) lands, each variant becomes a Chromatic story and CI handles capture + diff automatically. When Playwright visual-snapshot adoption lands, `tests/e2e/avatar.visual.spec.ts` can iterate over `matrix.json.variants[]`, render each via a future `/dev/avatar-snapshots?story=<id>` page, and `expect(locator).toHaveScreenshot('<id>.png')` keyed against the committed baselines.

The matrix file is structured to drive either loop without rewrites — see `matrix.json` → `comparisonStrategy.futureAutomation`.
