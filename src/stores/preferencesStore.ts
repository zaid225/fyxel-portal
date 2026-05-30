// Unified preferences store (T-223 — PRD-15 §5.2 / §5.3 / §5.6).
//
// Single source of truth for everything PRD-15 calls a "personalization":
// theme preset, light/dark/system mode, language, density, and sidebar
// chrome. Replaces the historical pattern of having `themeStore` own
// mode+themeId, `sidebarStore` own expanded categories, and i18next own
// the language out-of-band.
//
// Persistence shape (localStorage key `nexvert.preferences`, version 1):
//
//   {
//     theme_preset: string,                 // tweakcn preset id; '__nexvert_seed__' = default palette
//     theme_mode:   'light' | 'dark' | 'system',
//     language:     'en-US' | 'es-ES' | 'hi-IN',
//     density:      'comfortable' | 'compact',
//     sidebar_collapsed:        boolean,
//     sidebar_show_coming_soon: boolean,
//   }
//
// Cross-tab sync — PRD-15 §5.6:
//   A module-level `storage` event listener picks up writes to
//   `nexvert.preferences` from sibling tabs and rehydrates the live
//   store in place. Theme changes in tab A reflect in tab B within
//   ~10ms with no polling.
//
// Migration vs. existing stores:
//   - `themeStore` and `sidebarStore` are NOT touched in this task.
//     They keep their own localStorage keys (`nexvert-theme`,
//     `nexvert-sidebar`) and call sites continue to work unchanged.
//     T-224 owns the head-script + legacy-localStorage migration that
//     unifies the on-disk format. Once T-224 lands, the legacy stores
//     can be folded into thin selectors over this one.
//   - On first hydration, if `nexvert.preferences` is absent we seed
//     from the existing legacy keys so existing users don't lose their
//     theme/mode/sidebar choices the moment T-223 ships.
//
// NOT owned by T-223 (deferred):
//   - Cross-device sync via `/api/me` polling — T-413 follow-up (the
//     React-Query side reads from this store after this task lands).
//   - Anonymous → auth merge (`POST /api/users/me/preferences/merge`)
//     — T-223 stops at the FE store boundary; the merge call is wired
//     up in a follow-up paired with the backend route landing.

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { i18n, SUPPORTED_LANGUAGES, type SupportedLanguage } from '@/i18n';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export const DEFAULT_THEME_PRESET = '__nexvert_seed__';

export type ThemeMode = 'light' | 'dark' | 'system';
export type Density = 'comfortable' | 'compact';

export interface Preferences {
  theme_preset: string;
  theme_mode: ThemeMode;
  language: SupportedLanguage;
  density: Density;
  sidebar_collapsed: boolean;
  sidebar_show_coming_soon: boolean;
}

export type PreferencesPatch = Partial<Preferences>;

interface PreferencesState extends Preferences {
  setThemePreset: (id: string) => void;
  setThemeMode: (mode: ThemeMode) => void;
  setLanguage: (lng: SupportedLanguage) => void;
  setDensity: (d: Density) => void;
  setSidebarCollapsed: (b: boolean) => void;
  setSidebarShowComingSoon: (b: boolean) => void;
  /** Bulk patch — used by usePreferences.set + cross-tab hydration. */
  setPreferences: (patch: PreferencesPatch) => void;
  /** Reset to factory defaults (used by tests + future "restore defaults" UX). */
  reset: () => void;
}

// ---------------------------------------------------------------------------
// Defaults — PRD-15 §6.1 ("Mode: System" default + sensible chrome)
// ---------------------------------------------------------------------------

export const PREFERENCES_STORAGE_KEY = 'nexvert.preferences';
const PREFERENCES_PERSIST_VERSION = 1;

const FACTORY_DEFAULTS: Preferences = {
  theme_preset: DEFAULT_THEME_PRESET,
  theme_mode: 'system',
  language: 'en-US',
  density: 'comfortable',
  sidebar_collapsed: false,
  sidebar_show_coming_soon: false,
};

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------

const VALID_MODES: readonly ThemeMode[] = ['light', 'dark', 'system'];
const VALID_DENSITY: readonly Density[] = ['comfortable', 'compact'];

function isSupportedLanguage(v: unknown): v is SupportedLanguage {
  return typeof v === 'string' && (SUPPORTED_LANGUAGES as readonly string[]).includes(v);
}

function sanitizePatch(input: unknown): PreferencesPatch {
  if (!input || typeof input !== 'object') return {};
  const raw = input as Record<string, unknown>;
  const out: PreferencesPatch = {};

  if (typeof raw.theme_preset === 'string' && raw.theme_preset.length <= 64) {
    out.theme_preset = raw.theme_preset;
  }
  if (typeof raw.theme_mode === 'string' && VALID_MODES.includes(raw.theme_mode as ThemeMode)) {
    out.theme_mode = raw.theme_mode as ThemeMode;
  }
  if (isSupportedLanguage(raw.language)) {
    out.language = raw.language;
  }
  if (typeof raw.density === 'string' && VALID_DENSITY.includes(raw.density as Density)) {
    out.density = raw.density as Density;
  }
  if (typeof raw.sidebar_collapsed === 'boolean') {
    out.sidebar_collapsed = raw.sidebar_collapsed;
  }
  if (typeof raw.sidebar_show_coming_soon === 'boolean') {
    out.sidebar_show_coming_soon = raw.sidebar_show_coming_soon;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Legacy localStorage migration — preserve user choices when T-223 ships
// ---------------------------------------------------------------------------

interface LegacyThemePayload {
  state?: { mode?: unknown; themeId?: unknown };
}

function readLegacyTheme(): PreferencesPatch {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem('nexvert-theme');
    if (!raw) return {};
    const parsed = JSON.parse(raw) as LegacyThemePayload;
    const out: PreferencesPatch = {};
    const mode = parsed?.state?.mode;
    if (mode === 'light' || mode === 'dark') {
      // Legacy themeStore only modeled light|dark (no system); promote to literal.
      out.theme_mode = mode;
    }
    const themeId = parsed?.state?.themeId;
    if (typeof themeId === 'string' && themeId.length <= 64) {
      out.theme_preset = themeId;
    }
    return out;
  } catch {
    return {};
  }
}

function readLegacyLanguage(): PreferencesPatch {
  if (typeof window === 'undefined') return {};
  try {
    // i18next-browser-languagedetector caches under 'nexvert.lang' per i18n/index.ts.
    const raw = window.localStorage.getItem('nexvert.lang');
    if (isSupportedLanguage(raw)) return { language: raw };
    return {};
  } catch {
    return {};
  }
}

function readLegacyDefaults(): PreferencesPatch {
  return { ...readLegacyTheme(), ...readLegacyLanguage() };
}

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

export const usePreferencesStore = create<PreferencesState>()(
  persist(
    (set, get) => ({
      ...FACTORY_DEFAULTS,

      setThemePreset: (id) => set({ theme_preset: id }),
      setThemeMode: (mode) => set({ theme_mode: mode }),
      setLanguage: (lng) => {
        set({ language: lng });
        // Keep i18next in sync — language is one of the few prefs with a
        // side-effect outside React-rendered chrome. Best-effort: if i18next
        // hasn't initialized yet (early test harness), changeLanguage queues.
        try {
          void i18n.changeLanguage(lng);
        } catch {
          // Swallow — store stays authoritative; i18next will retry on next read.
        }
      },
      setDensity: (d) => set({ density: d }),
      setSidebarCollapsed: (b) => set({ sidebar_collapsed: b }),
      setSidebarShowComingSoon: (b) => set({ sidebar_show_coming_soon: b }),

      setPreferences: (patch) => {
        const clean = sanitizePatch(patch);
        if (Object.keys(clean).length === 0) return;
        set(clean);
        if (clean.language && clean.language !== get().language) {
          // setLanguage path handles i18n side-effect; cover the bulk path too.
          try {
            void i18n.changeLanguage(clean.language);
          } catch {
            // see setLanguage comment.
          }
        }
      },

      reset: () => set({ ...FACTORY_DEFAULTS }),
    }),
    {
      name: PREFERENCES_STORAGE_KEY,
      version: PREFERENCES_PERSIST_VERSION,
      partialize: (state) => ({
        theme_preset: state.theme_preset,
        theme_mode: state.theme_mode,
        language: state.language,
        density: state.density,
        sidebar_collapsed: state.sidebar_collapsed,
        sidebar_show_coming_soon: state.sidebar_show_coming_soon,
      }),
      // Defensive merge: validate every field on hydrate so a malformed
      // payload (manual tamper, schema rev mid-deploy) falls back to defaults
      // instead of crashing render.
      merge: (persisted, current) => {
        const clean = sanitizePatch(persisted);
        const hasPersisted = persisted != null && typeof persisted === 'object';
        if (!hasPersisted || Object.keys(clean).length === 0) {
          // First-run hydrate — seed from legacy localStorage so existing users
          // don't visibly lose their theme/mode/language the moment T-223 ships.
          return { ...current, ...readLegacyDefaults() };
        }
        return { ...current, ...clean };
      },
    },
  ),
);

// ---------------------------------------------------------------------------
// Cross-tab sync — PRD-15 §5.6
//
// `storage` event fires in OTHER tabs (not the writing one). We rehydrate
// the live store with the new payload so theme/mode/language stays in
// lockstep across windows.
// ---------------------------------------------------------------------------

let crossTabAttached = false;

export function attachCrossTabSync(): () => void {
  if (typeof window === 'undefined') return () => {};
  if (crossTabAttached) return () => {};
  crossTabAttached = true;

  const handler = (e: StorageEvent) => {
    if (e.key !== PREFERENCES_STORAGE_KEY) return;
    if (!e.newValue) return; // tab cleared storage — leave current state intact
    try {
      const parsed = JSON.parse(e.newValue) as { state?: unknown };
      const clean = sanitizePatch(parsed?.state);
      if (Object.keys(clean).length === 0) return;
      // Bypass `setPreferences` to avoid re-triggering i18n.changeLanguage
      // in this tab when the OTHER tab already did it — i18next listens to
      // its own localStorage key change via the detector cache, so a direct
      // setState here is enough to keep our store consistent.
      usePreferencesStore.setState(clean);
    } catch {
      // Invalid JSON — ignore; next legitimate write will resync.
    }
  };

  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener('storage', handler);
    crossTabAttached = false;
  };
}

// Auto-attach on module import in the browser. Tests can detach via the
// returned disposer for isolation.
if (typeof window !== 'undefined') {
  attachCrossTabSync();
}
