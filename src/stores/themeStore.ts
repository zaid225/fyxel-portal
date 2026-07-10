// Theme store (T-225 — PRD-15 §5.3 facade over preferencesStore).
//
// As of T-225 this file is a THIN SELECTOR FACADE over the unified
// `preferencesStore` (T-223). It preserves the legacy public API
// (`useThemeStore`, `setMode`, `toggleMode`, `setTheme`, `initializeMode`,
// `DEFAULT_THEME_ID`) so existing call sites (`ModeToggle`,
// `ThemeSwitcher`, `ThemeInlineGroup`, `MobileUserMenu`, `main.tsx`,
// `clerk-appearance.ts`) keep working byte-unchanged.
//
// PRD-15 §5.3 quote:
//   "The existing `themeStore` becomes a **selector** on `preferencesStore`
//    for backwards compatibility (no callers break)."
//
// Architectural shape after T-225
// --------------------------------
//   preferencesStore  (source of truth, persists to `fyxel.preferences`)
//        │  theme_preset:  '__fyxel_seed__' | <tweakcn id>
//        │  theme_mode:    'light' | 'dark' | 'system'
//        ▼
//   themeStore  (this file — derived facade, NOT persisted)
//        │  themeId:  preferencesStore.theme_preset
//        │  mode:     resolveSystemMode(preferencesStore.theme_mode)
//        ▼
//   DOM apply  (CSS variables via applyTheme + html.dark class)
//
// Behaviour preserved 1:1 with the pre-T-225 store:
//   - `useThemeStore((s) => s.mode)` returns 'light' | 'dark' (never
//     'system' — we resolve via matchMedia inside the facade).
//   - `useThemeStore((s) => s.themeId)` returns the active preset id.
//   - `setMode(m)`, `toggleMode()`, `setTheme(id)` write through to
//     preferencesStore. The legacy `fyxel-theme` localStorage key is
//     NO LONGER WRITTEN — preferencesStore owns persistence under
//     `fyxel.preferences`. Existing `fyxel-theme` entries are read
//     ONCE during preferencesStore's first-hydrate via its `merge` hook
//     (PRD-15 §16.1 one-shot migration) and then ignored.
//   - `initializeMode()` is now a one-shot DOM apply on app boot. It does
//     NOT consult `prefers-color-scheme` first-paint (that responsibility
//     moved to the head-script in T-224 + preferencesStore's
//     `theme_mode: 'system'` default), but it stays safe to call
//     idempotently so `main.tsx`'s existing invocation continues to work.
//
// Cross-tab + cross-device sync
// -----------------------------
//   preferencesStore already publishes `storage` events to sibling tabs
//   (T-223 §5.6) and is the boundary point where any future React-Query
//   `/api/me` cross-device sync (PRD-15 §5.7) will land. Because the
//   facade subscribes to preferencesStore, both forms of sync flow
//   through this file automatically.
//
// System-mode propagation
// -----------------------
//   When `preferencesStore.theme_mode === 'system'`, this module also
//   subscribes to `matchMedia('(prefers-color-scheme: dark)')` so an
//   OS-level dark-mode toggle re-derives the facade `.mode` value and
//   re-applies the DOM. The listener is a no-op when the user has
//   explicitly chosen `light` or `dark`.

import { create } from 'zustand';
import { applyTheme, getTheme, type Theme } from '@/lib/themes';
import { applyThemedFavicon } from '@/lib/favicon';
import {
  usePreferencesStore,
  DEFAULT_THEME_PRESET,
  type ThemeMode as PreferencesThemeMode,
} from './preferencesStore';

// ---------------------------------------------------------------------------
// Public types — kept byte-stable for legacy callers.
// ---------------------------------------------------------------------------

/** Resolved colour mode the facade exposes. preferencesStore's `'system'`
 *  literal is collapsed to `'light' | 'dark'` here so legacy selectors
 *  like `mode === 'dark'` keep working. */
export type ThemeMode = 'light' | 'dark';

/** Sentinel for "use the Fyxel default palette from index.css". Re-exported
 *  unchanged from preferencesStore so ThemeSwitcher's `DEFAULT_THEME_ID`
 *  import path stays valid. */
export const DEFAULT_THEME_ID = DEFAULT_THEME_PRESET;

interface ThemeState {
  /** Resolved colour mode (`'system'` → `'light' | 'dark'` via matchMedia). */
  mode: ThemeMode;
  /** Active tweakcn preset id; equal to `DEFAULT_THEME_ID` when the Fyxel
   *  seed palette in index.css should win. */
  themeId: string;
  /** Set the colour mode. Writes through to preferencesStore. */
  setMode: (mode: ThemeMode) => void;
  /** Toggle light ↔ dark. Preserves the user's explicit choice — does not
   *  cycle into `'system'`. PRD-15 §6.2 keeps the single-click ModeToggle
   *  on the simple binary so the chrome stays predictable; tri-state
   *  selection lives on `/settings/preferences` (T-226). */
  toggleMode: () => void;
  /** Switch to a tweakcn preset (or `DEFAULT_THEME_ID` to clear). */
  setTheme: (themeId: string) => void;
  /** One-shot DOM hydrate. Safe to call from `main.tsx` on every boot. */
  initializeMode: () => void;
}

// ---------------------------------------------------------------------------
// Mode resolution helpers.
// ---------------------------------------------------------------------------

function getSystemMode(): ThemeMode {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'light';
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function resolveMode(themeMode: PreferencesThemeMode): ThemeMode {
  return themeMode === 'system' ? getSystemMode() : themeMode;
}

// ---------------------------------------------------------------------------
// DOM apply (preserved 1:1 from the pre-T-225 store).
// ---------------------------------------------------------------------------

function applyModeToDOM(mode: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (mode === 'dark') root.classList.add('dark');
  else root.classList.remove('dark');
}

/** Strip any previously-applied tweakcn CSS vars from `<html style="…">`. */
function clearAppliedThemeVars(): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const props = Array.from(root.style);
  for (const p of props) {
    if (p.startsWith('--')) root.style.removeProperty(p);
  }
}

function applyThemeToDOM(theme: Theme | undefined, mode: ThemeMode): void {
  if (typeof document === 'undefined') return;
  clearAppliedThemeVars();
  if (theme) applyTheme(theme, mode);
}

function applyState(themeId: string, mode: ThemeMode): void {
  const theme = themeId === DEFAULT_THEME_ID ? undefined : getTheme(themeId);
  applyThemeToDOM(theme, mode);
  applyModeToDOM(mode);
  // Re-tint the tab favicon to the active theme's primary (tile) +
  // primary-foreground (mark) now that both vars + the dark class are applied.
  applyThemedFavicon();
}

// ---------------------------------------------------------------------------
// Derive the legacy facade shape from the current preferencesStore snapshot.
// ---------------------------------------------------------------------------

function derive(): { mode: ThemeMode; themeId: string } {
  const p = usePreferencesStore.getState();
  return { mode: resolveMode(p.theme_mode), themeId: p.theme_preset };
}

// ---------------------------------------------------------------------------
// Facade store. Holds no authoritative state — it mirrors preferencesStore.
// ---------------------------------------------------------------------------

export const useThemeStore = create<ThemeState>((set, get) => ({
  ...derive(),

  setMode: (mode) => {
    usePreferencesStore.getState().setThemeMode(mode);
    // The preferencesStore subscription below picks up the change and
    // re-applies DOM + re-emits facade state. No direct DOM call here so
    // both paths (this call site + cross-tab `storage` event) converge on
    // the same propagation channel.
  },

  toggleMode: () => {
    const next: ThemeMode = get().mode === 'light' ? 'dark' : 'light';
    usePreferencesStore.getState().setThemeMode(next);
  },

  setTheme: (themeId) => {
    usePreferencesStore.getState().setThemePreset(themeId);
  },

  initializeMode: () => {
    const { mode, themeId } = derive();
    set({ mode, themeId });
    applyState(themeId, mode);
  },
}));

// ---------------------------------------------------------------------------
// Subscription wiring — kept module-local so call sites don't have to
// initialise anything beyond their existing `useThemeStore` imports.
// ---------------------------------------------------------------------------

let lastMode: ThemeMode = derive().mode;
let lastThemeId: string = derive().themeId;

usePreferencesStore.subscribe((p) => {
  const newMode = resolveMode(p.theme_mode);
  const newThemeId = p.theme_preset;
  if (newMode === lastMode && newThemeId === lastThemeId) return;
  useThemeStore.setState({ mode: newMode, themeId: newThemeId });
  applyState(newThemeId, newMode);
  lastMode = newMode;
  lastThemeId = newThemeId;
});

// OS-level prefers-color-scheme change → propagate ONLY when the user is on
// `'system'`. Explicit `'light'` / `'dark'` choices are immune.
if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
  const mql = window.matchMedia('(prefers-color-scheme: dark)');
  const onSystemChange = (): void => {
    const p = usePreferencesStore.getState();
    if (p.theme_mode !== 'system') return;
    const newMode: ThemeMode = mql.matches ? 'dark' : 'light';
    if (newMode === lastMode) return;
    useThemeStore.setState({ mode: newMode });
    applyState(p.theme_preset, newMode);
    lastMode = newMode;
  };
  if (typeof mql.addEventListener === 'function') {
    mql.addEventListener('change', onSystemChange);
  } else {
    // Legacy Safari < 14 — addListener is deprecated but still functional.
    const legacy = mql as MediaQueryList & {
      addListener?: (cb: (ev: MediaQueryListEvent) => void) => void;
    };
    legacy.addListener?.(onSystemChange);
  }
}
