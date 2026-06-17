# Google Drive surfaces — accessibility audit + visual-regression coverage

Tracks **T-GDRIVE-73** (a11y audit pass) and **T-GDRIVE-71 / T-GDRIVE-94**
(visual-regression coverage) for the Drive FE in `src/components/drive/*`,
`src/features/drive/*`, and `src/pages/settings/connections/DriveConnectionCard.tsx`.

## 1. Accessibility audit (T-GDRIVE-73)

### What was checked

For every Drive surface, in every key state:

- **axe** (`vitest-axe` + `axe-core`) — no violations: accessible names on every
  control, valid roles, list/landmark structure, no duplicate/empty names,
  ARIA attribute validity.
- **Live-region correctness** — failures use an **assertive** region
  (`role="alert"`); non-failure status uses a **polite** region
  (`role="status"` / `aria-live="polite"`).
- **Focus management** — `DriveErrorAlert` moves focus to its container on mount
  (keyboard handoff to the recovery action) and the disconnect-confirm
  `AlertDialog` (Radix) traps focus, exposes an accessible name, and restores
  focus + closes on `Escape`.
- **Keyboard operability** — every action is a real `<button>`/`<a>` reachable in
  tab order and operable with `Enter`/`Space` (verified with `user-event`).
- **Labels** — icon-only/decorative icons are `aria-hidden`; every actionable
  control carries visible text or an `aria-label` from `t()`.
- **Color is not the sole signal** — every state pairs colour with an icon +
  text label (e.g. the connect-status pill: check/warning/dot icon **and** copy).
- **Reduced motion** — spinners/countdowns degrade via `prefers-reduced-motion`
  (Tailwind `motion-reduce:` + `usePrefersReducedMotion`).

### Surfaces × states covered

| Surface | States |
| --- | --- |
| `DriveErrorAlert` | per resolved action: reconnect, upgrade, contactSupport, retry, openSettings, openDrive, dismiss, none + focus-on-mount + autoFocus-off |
| `DriveConnectStatus` | connected, error (revoked grant), not-connected, status-read failure, loading |
| `DriveRetryButton` | idle, retrying, cooldown, exhausted (keyboard Enter) |
| `DrivePickerStates` | loading, errorNetwork, errorForbidden, emptyFolder, emptySearch, connectPrompt |
| `DriveScopeUpgradePrompt` | banner (polite) |
| `DriveImportButton` | connected, not-connected, upgrade |
| `SaveToDriveButton` | connected, not-connected, upgrade |
| `DriveConnectionCard` | loading, status-read-error, connected, connect, upgrade + disconnect dialog (focus trap / Esc / accessible name) |

Tests: `drive-a11y.test.tsx`, `drive-buttons-a11y.test.tsx`.

### Issues found and fixed

1. **`DriveErrorAlert` constructed its recovery action twice.** The render
   called `renderAction(ui.action)` once as a truthiness guard and again to
   render. For the stateful `retry` action this built two independent
   `<DriveRetryButton>` elements every render (the guard copy was discarded).
   **Fix:** compute the action element once (`buildAction(...)` → `actionNode`)
   and reuse it. Removes the wasted element and the latent two-instance risk.

The audit found **no axe violations** in the existing components — focus
management, live-region priorities, keyboard operability, and labelling were
already correct (they were authored against the repo's `lib/accessibility.tsx`
primitives and the `t()`-driven i18n contract). The suites above pin that so
future edits can't regress it.

### Known limitation of the automated check

`axe` runs under **jsdom**, which has no layout engine or canvas — so the
**color-contrast** rule cannot be truly evaluated (jsdom emits
`Not implemented: HTMLCanvasElement.getContext` and axe skips the pixel
sampling). Contrast is instead guaranteed structurally: all Drive copy uses the
theme tokens (`text-muted-foreground`, `text-destructive`, `text-primary`)
that the design system (T-26) already tunes to WCAG AA in both light and dark
themes. True contrast verification belongs to the deferred screenshot step below.

## 2. Visual-regression coverage (T-GDRIVE-71 + T-GDRIVE-94)

**The portal has no Storybook** (not in `package.json`; no `.storybook/`).
Per the task scope we did **not** scaffold a Storybook/Chromatic toolchain
(heavy / out of scope). Instead `drive-snapshots.test.tsx` gives equivalent CI
coverage as **component-state DOM snapshots**: each Drive primitive is rendered
in each key state with the real English i18n resources, and its serialized
markup is pinned. A structural / className / copy regression fails the build the
same way a screenshot diff would. 24 snapshots cover the full surfaces × states
matrix above.

Update snapshots intentionally with `pnpm vitest run src/components/drive --update`.

### Deferred: true pixel visual-regression

DOM snapshots catch structural/class/copy drift but **not** rendered-pixel
regressions (spacing, computed contrast, theme rendering, RTL). To add that
later (the deferred infra step):

1. Add Storybook (`@storybook/react-vite`) and author `*.stories.tsx` for the
   7 surfaces × states (the matrix above maps 1:1 to stories).
2. Wire **Chromatic** (or Playwright `toHaveScreenshot`) in CI to snapshot each
   story in light + dark themes and diff against a baseline.
3. Run axe **in-browser** there (`@storybook/addon-a11y`) to recover the
   color-contrast check jsdom cannot perform.

Until then, `drive-a11y.test.tsx` + `drive-snapshots.test.tsx` are the CI gate.
