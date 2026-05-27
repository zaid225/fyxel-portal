// Theme store (T-28 + dynamic-theme upgrade).
//
// Tracks two independent dimensions:
//   - `mode`: light | dark — toggled by ModeToggle
//   - `themeId`: which tweakcn catalogue entry is active (see
//     `@/lib/themes/tweakcn-themes`). 'default' = the Nexvert seed palette
//     in index.css; any other id is a tweakcn theme that overrides
//     CSS vars at runtime.
//
// We persist both so reload restores the active theme. The persist
// `version` is bumped from 1 → 2 to invalidate any old `{ mode }`-only
// state from the Batch 01 slim version (reuse-map risk #7).

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { applyTheme, getTheme, type Theme } from '@/lib/themes';

export type ThemeMode = 'light' | 'dark';

/** Sentinel for "use the Nexvert default palette from index.css". */
/** Sentinel value (NOT a real catalog key — chosen to avoid collision with
 *  the catalog's own `'default'` entry). When the store holds this id we
 *  clear all applied CSS vars and let the Nexvert seed palette from
 *  index.css take over. */
export const DEFAULT_THEME_ID = '__nexvert_seed__';

interface ThemeState {
  mode: ThemeMode;
  themeId: string;
  setMode: (mode: ThemeMode) => void;
  toggleMode: () => void;
  setTheme: (themeId: string) => void;
  /** Apply persisted mode + theme to the DOM on first paint. */
  initializeMode: () => void;
}

const STORAGE_KEY = 'nexvert-theme';
const PERSIST_VERSION = 2;

function applyModeToDOM(mode: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (mode === 'dark') root.classList.add('dark');
  else root.classList.remove('dark');
}

/** Strip any previously-applied tweakcn CSS vars from <html style="…">. */
function clearAppliedThemeVars(): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const inline = root.getAttribute('style') ?? '';
  if (!inline) return;
  // Remove any custom property the user agent considers our own.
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

export const useThemeStore = create<ThemeState>()(
  persist(
    (set, get) => ({
      mode: 'light',
      themeId: DEFAULT_THEME_ID,

      setMode: (mode) => {
        applyModeToDOM(mode);
        const t = get().themeId === DEFAULT_THEME_ID ? undefined : getTheme(get().themeId);
        applyThemeToDOM(t, mode);
        set({ mode });
      },

      toggleMode: () => {
        const next: ThemeMode = get().mode === 'light' ? 'dark' : 'light';
        applyModeToDOM(next);
        const t = get().themeId === DEFAULT_THEME_ID ? undefined : getTheme(get().themeId);
        applyThemeToDOM(t, next);
        set({ mode: next });
      },

      setTheme: (themeId) => {
        const mode = get().mode;
        if (themeId === DEFAULT_THEME_ID) {
          clearAppliedThemeVars();
        } else {
          const t = getTheme(themeId);
          applyThemeToDOM(t, mode);
        }
        set({ themeId });
      },

      initializeMode: () => {
        // Pick mode from persisted value or system preference.
        let mode: ThemeMode = get().mode;
        if (typeof window !== 'undefined') {
          const raw = window.localStorage.getItem(STORAGE_KEY);
          if (!raw) {
            mode = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
          }
        }
        applyModeToDOM(mode);

        const themeId = get().themeId;
        if (themeId !== DEFAULT_THEME_ID) {
          applyThemeToDOM(getTheme(themeId), mode);
        }

        set({ mode });
      },
    }),
    {
      name: STORAGE_KEY,
      version: PERSIST_VERSION,
      partialize: (state) => ({ mode: state.mode, themeId: state.themeId }),
      migrate: (persisted, fromVersion) => {
        // v1 → v2: { mode } → { mode, themeId }. Default themeId to 'default'.
        if (fromVersion < 2 && persisted && typeof persisted === 'object') {
          return { ...(persisted as object), themeId: DEFAULT_THEME_ID } as ThemeState;
        }
        return persisted as ThemeState;
      },
    },
  ),
);
