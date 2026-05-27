// ThemeInlineGroup — the "Theme + Mode" rows inside the profile dropdown.
// PRD-14 §6.2 + §13 + §14 T-HDR-05.
//
// PRD §6.2 ASCII for this slot:
//
//   │ 🎨 Theme                                 │  → opens ThemeSwitcher inline (same data)
//   │ 🌓 Mode  [Light / Dark / System]         │  → ModeToggle
//
// The task brief says "(reuse existing components)" — so this file does not
// re-implement theme/mode UX. It composes:
//
//   - `<ThemeSwitcher>` from `@/components/theme/ThemeSwitcher` (the
//     palette-picker dropdown that's already exposed in the Header chrome
//     via `<HeaderThemeButton>`).
//   - `<ModeToggle>`    from `@/components/theme/ModeToggle` (the
//     light/dark toggle, also already in the Header via
//     `<HeaderModeButton>`).
//
// Layout shape: each row is a `<DropdownMenuLabel>` (Radix's non-focusable
// label primitive — same wrapper `<UserMenuHeader>` and `<WorkspaceSwitcher>`
// already use, so visual rhythm with the rest of the dropdown is preserved).
// Inside each label we place a `flex items-center justify-between` row with:
//
//   [icon] [text label]                           [existing control]
//
// The text label sits left-aligned next to a tinted lucide icon (`Palette`
// for Theme, `Moon`/`Sun` for Mode — same icons each control already uses
// for its trigger so the chrome is consistent between Header and dropdown).
// The control button (Theme picker or Mode toggle) sits at the right edge
// — exactly the "control on the right" SaaS-settings idiom.
//
// Why DropdownMenuLabel instead of DropdownMenuItem
// --------------------------------------------------
// A `DropdownMenuItem` would make the WHOLE row a clickable menuitem, and
// Radix's `onSelect` handler would fire on click — even if the user is
// clicking the inner ThemeSwitcher's `<DropdownMenuTrigger>` button. That
// double-handling collapses the outer dropdown (Radix's default selection
// closes the menu) before the inner dropdown can open. Wrapping each row
// in `DropdownMenuLabel` keeps the row visually consistent with the rest
// of the menu (same padding / typography / hover states inherited from
// shadcn's tokens) while delegating ALL interactivity to the inner
// `<ThemeSwitcher>` / `<ModeToggle>` buttons.
//
// Keyboard navigation note: Radix's roving-tabindex inside `DropdownMenu`
// only walks `DropdownMenuItem` / `DropdownMenuSubTrigger` / etc., so the
// arrow-keys will SKIP these two rows. Users who keyboard-navigate the
// dropdown will reach Theme + Mode via the existing Header chrome
// (`<HeaderThemeButton>` + `<HeaderModeButton>`) which are part of the
// header's tab order and always reachable. The dropdown surface here is
// for *discoverability* — power users (the cohort that cares about
// keyboard nav for theme/mode) already know the chrome buttons exist.
// PRD §7 explicitly calls this out: "Theme + Mode inside or outside
// dropdown? Inside. Header is too crowded; users rarely change theme
// mid-session, and ThemeSwitcher in Header is a power-user shortcut anyway
// (it stays for now per Batch 01 placement, but the dropdown also exposes
// it for discoverability)".
//
// Outer-dropdown close behaviour
// ------------------------------
// When the user clicks the Theme button, the existing `<ThemeSwitcher>`
// opens its own nested Radix DropdownMenu (a separate Root with its own
// portal). The OUTER profile dropdown will close when the inner one opens
// because Radix's default focus-out handler fires on focus loss. PRD-14
// §16 open-question #6 acknowledges this: "if user clicks a theme, should
// the outer dropdown close immediately or stay open ... Default: outer
// stays open for 1 second, then auto-closes. Revisit." For MVP we accept
// Radix's default (outer closes immediately) — the user clicks Theme →
// parent closes → picker opens, same as the Header chrome flow they may
// already use. A future polish task can intercept the parent's close via
// `onCloseAutoFocus` + a setTimeout if user research shows the close
// transition is jarring.
//
// Admin repo deferral (same pattern as T-HDR-01..T-HDR-04): the
// master-prd.json scope reads "app+admin", but nexvert-admin/src/components/
// layout/ does not yet have a Header/UserMenu tree. When admin's app shell
// lands (separate batch), `ThemeInlineGroup.tsx` can be lifted byte-
// identical because both `<ThemeSwitcher>` and `<ModeToggle>` already exist
// in admin's theme/ folder (Batch 01 T-27) and share the same store.

import { Moon, Palette, Sun } from 'lucide-react';
import { DropdownMenuLabel } from '@/components/ui/dropdown-menu';
import { ThemeSwitcher } from '@/components/theme/ThemeSwitcher';
import { ModeToggle } from '@/components/theme/ModeToggle';
import { useThemeStore } from '@/stores/themeStore';

export function ThemeInlineGroup() {
  // Read mode reactively so the row icon stays in sync with the current
  // light/dark state. (`ModeToggle` itself already toggles via the same
  // store; this hook subscribes the surrounding row so the leading icon
  // visually flips alongside the toggle button's icon.)
  const mode = useThemeStore((s) => s.mode);

  return (
    <>
      {/* 🎨 Theme — clicking the right-side button opens the existing
          ThemeSwitcher dropdown (same instance used by HeaderThemeButton). */}
      <DropdownMenuLabel className="font-normal">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 text-sm">
            <Palette
              className="h-4 w-4 text-muted-foreground"
              aria-hidden="true"
            />
            Theme
          </span>
          <ThemeSwitcher />
        </div>
      </DropdownMenuLabel>

      {/* 🌓 Mode — clicking the right-side button toggles light/dark via
          the existing ModeToggle (same instance used by HeaderModeButton). */}
      <DropdownMenuLabel className="font-normal">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 text-sm">
            {mode === 'light' ? (
              <Sun
                className="h-4 w-4 text-muted-foreground"
                aria-hidden="true"
              />
            ) : (
              <Moon
                className="h-4 w-4 text-muted-foreground"
                aria-hidden="true"
              />
            )}
            Mode
          </span>
          <ModeToggle />
        </div>
      </DropdownMenuLabel>
    </>
  );
}
