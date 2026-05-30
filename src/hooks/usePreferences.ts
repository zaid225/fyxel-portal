// usePreferences — facade hook over `preferencesStore` (T-223 — PRD-15 §5.4).
//
// PRD-15 §5.4 specifies the exact contract:
//   "Provides a hook usePreferences() and a setter usePreferences.set(patch)."
//
// This file is the canonical entry-point that downstream consumers
// (`/settings/preferences` page in T-226, ThemeSwitcher in T-225, head-script
// in T-224, future SettingsAdmin read-only panel) MUST import from — not the
// raw Zustand store. Keeping the indirection lets us swap the underlying
// store implementation later (e.g., to add server-sourced React-Query
// hydration) without touching call sites.
//
// API surface:
//
//   const prefs = usePreferences();                 // full reactive snapshot
//   const lang  = usePreferences((p) => p.language); // selector form (Zustand-native)
//
//   usePreferences.set({ theme_mode: 'dark' });     // imperative bulk-patch
//   usePreferences.get();                            // imperative read (non-React)
//   usePreferences.reset();                          // factory defaults
//
// The selector overload mirrors Zustand's idiomatic call signature so users
// familiar with the rest of the codebase (`useThemeStore((s) => s.mode)`)
// can read this hook the same way.

import { useShallow } from 'zustand/react/shallow';
import {
  usePreferencesStore,
  type Preferences,
  type PreferencesPatch,
  type ThemeMode,
  type Density,
} from '@/stores/preferencesStore';
import type { SupportedLanguage } from '@/i18n';

// ---------------------------------------------------------------------------
// Public hook
// ---------------------------------------------------------------------------

interface UsePreferencesFn {
  /** Subscribe to the entire preferences snapshot (shallow-equal). */
  (): Preferences;
  /** Subscribe via a custom selector — same shape as `useStore(s => …)`. */
  <T>(selector: (state: Preferences) => T): T;
  /** Imperative bulk-patch. Safe to call from non-React contexts. */
  set: (patch: PreferencesPatch) => void;
  /** Imperative snapshot — non-reactive. */
  get: () => Preferences;
  /** Reset to factory defaults. */
  reset: () => void;
}

const PREFERENCE_FIELDS: ReadonlyArray<keyof Preferences> = [
  'theme_preset',
  'theme_mode',
  'language',
  'density',
  'sidebar_collapsed',
  'sidebar_show_coming_soon',
];

/** Project the full store state down to just the persisted preference fields. */
function snapshot(state: ReturnType<typeof usePreferencesStore.getState>): Preferences {
  return {
    theme_preset: state.theme_preset,
    theme_mode: state.theme_mode,
    language: state.language,
    density: state.density,
    sidebar_collapsed: state.sidebar_collapsed,
    sidebar_show_coming_soon: state.sidebar_show_coming_soon,
  };
}

function usePreferencesImpl<T = Preferences>(selector?: (state: Preferences) => T): T {
  // Subscribe with `useShallow` so callers that don't pass a selector still
  // get referential stability across renders for the full snapshot.
  if (!selector) {
    return usePreferencesStore(useShallow(snapshot)) as unknown as T;
  }
  return usePreferencesStore(useShallow((state) => selector(snapshot(state))));
}

export const usePreferences = usePreferencesImpl as UsePreferencesFn;

usePreferences.set = (patch: PreferencesPatch): void => {
  usePreferencesStore.getState().setPreferences(patch);
};

usePreferences.get = (): Preferences => {
  return snapshot(usePreferencesStore.getState());
};

usePreferences.reset = (): void => {
  usePreferencesStore.getState().reset();
};

// ---------------------------------------------------------------------------
// Re-exports for ergonomics — call sites import everything from `usePreferences`.
// ---------------------------------------------------------------------------

export type { Preferences, PreferencesPatch, ThemeMode, Density };
export type Language = SupportedLanguage;
export { PREFERENCE_FIELDS };
