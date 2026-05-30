// First-paint hydration + legacy localStorage migration (T-224 — PRD-15 §6.3 / §16.1).
//
// This module is the **canonical, testable source of truth** for the FOUC-prevention
// logic that runs before React mounts. The same logic is duplicated as an inline
// `<script>` IIFE inside `index.html` so it can execute synchronously in the document
// head *before* any module import resolves. Keeping a TypeScript twin lets us:
//
//   1. Unit-test the migration + DOM-apply behavior under jsdom.
//   2. Re-run the same logic from the React entry-point as a safety net (e.g. after
//      legacy stores write back to disk during their own hydrate path, we re-derive
//      the unified shape so a follow-up reload picks up the latest values).
//
// **Scope owned by T-224 (this file):**
//   - Read unified `nexvert.preferences` key (zustand persist envelope shape).
//   - On absence, migrate from three legacy localStorage keys:
//       `nexvert-theme`  — zustand persist for `useThemeStore` ({state:{mode,themeId}})
//       `nexvert.lang`   — i18next-browser-languagedetector cache (raw BCP-47 string)
//       `nexvert-sidebar`— zustand persist for `useSidebarStore` (no field maps to
//                          `sidebar_collapsed`; left at default so this key is
//                          merely *read* — never deleted — until follow-up T-22x
//                          folds the legacy store into a selector)
//   - Resolve `theme_mode = 'system'` against `matchMedia('(prefers-color-scheme: dark)')`.
//   - Apply to `<html>`:
//       - `class="dark"` toggled for dark mode
//       - `data-theme="<preset>"` when preset !== DEFAULT_THEME_PRESET
//       - `lang="<language>"` always (default 'en-US')
//   - Idempotent: rerunning after the first call is a no-op for migration; DOM apply
//     re-derives every time so the function is safe to call from React mount too.
//
// **NOT owned by T-224 (deliberately deferred):**
//   - Removing legacy localStorage keys. PRD-15 §16.1 shows the eventual removeItem
//     calls, but `useThemeStore` and `useSidebarStore` still depend on those keys
//     today. Removing them here would break their hydrate path. The follow-up that
//     folds those stores into thin selectors over `preferencesStore` (planned with
//     T-225/T-226/T-227) owns the deletion.
//   - DB-sourced preference hydration. The `/api/me` response writes through to the
//     store inside React-Query land — that's the React-side path (already wired by
//     T-223 via the cross-tab `storage` event for free).

import {
  DEFAULT_THEME_PRESET,
  PREFERENCES_STORAGE_KEY,
  type Preferences,
  type ThemeMode,
  type Density,
} from '@/stores/preferencesStore';
import { SUPPORTED_LANGUAGES, FALLBACK_LANGUAGE, type SupportedLanguage } from '@/i18n';

// ---------------------------------------------------------------------------
// Constants — kept in sync with `preferencesStore` factory defaults
// ---------------------------------------------------------------------------

const FACTORY_DEFAULTS: Preferences = {
  theme_preset: DEFAULT_THEME_PRESET,
  theme_mode: 'system',
  language: FALLBACK_LANGUAGE,
  density: 'comfortable',
  sidebar_collapsed: false,
  sidebar_show_coming_soon: false,
};

const LEGACY_THEME_KEY = 'nexvert-theme';
const LEGACY_LANG_KEY = 'nexvert.lang';
// `nexvert-sidebar` (useSidebarStore) is intentionally not read — its sole field
// (`expandedCategorySlugs`) does not map onto any unified preference field. We
// reserve the key name here for documentation completeness only.

const PERSIST_ENVELOPE_VERSION = 1;

const VALID_MODES: readonly ThemeMode[] = ['light', 'dark', 'system'];
const VALID_DENSITY: readonly Density[] = ['comfortable', 'compact'];

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface HydrationResult {
  /** The fully-resolved preferences object that was applied to the DOM. */
  applied: Preferences;
  /** Effective color mode after resolving 'system' (only ever 'light' | 'dark'). */
  effectiveMode: 'light' | 'dark';
  /** True iff a legacy-key migration ran during this call (false on warm boots). */
  migrated: boolean;
  /** True iff the unified `nexvert.preferences` key already existed before this call. */
  hadUnifiedKey: boolean;
}

// ---------------------------------------------------------------------------
// Internals
// ---------------------------------------------------------------------------

function safeGetItem(storage: Storage | undefined, key: string): string | null {
  if (!storage) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetItem(storage: Storage | undefined, key: string, value: string): void {
  if (!storage) return;
  try {
    storage.setItem(key, value);
  } catch {
    // Quota exceeded, private mode, etc. — swallow; head-script must never throw.
  }
}

function isSupportedLanguage(v: unknown): v is SupportedLanguage {
  return typeof v === 'string' && (SUPPORTED_LANGUAGES as readonly string[]).includes(v);
}

function sanitizePreferences(input: unknown): Partial<Preferences> {
  if (!input || typeof input !== 'object') return {};
  const raw = input as Record<string, unknown>;
  const out: Partial<Preferences> = {};

  if (typeof raw.theme_preset === 'string' && raw.theme_preset.length > 0 && raw.theme_preset.length <= 64) {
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
// readPersistedPreferences — pull the unified key from localStorage if present
// ---------------------------------------------------------------------------

/**
 * Read the unified `nexvert.preferences` localStorage entry written by Zustand's
 * `persist` middleware. Returns `null` if the key is missing or unparseable —
 * never throws.
 *
 * Zustand persist envelope shape: `{ state: <partialized>, version: <number> }`.
 */
export function readPersistedPreferences(win?: Window | null): Partial<Preferences> | null {
  const w = win ?? (typeof window !== 'undefined' ? window : undefined);
  const raw = safeGetItem(w?.localStorage, PREFERENCES_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { state?: unknown };
    const clean = sanitizePreferences(parsed?.state);
    if (Object.keys(clean).length === 0) return null;
    return clean;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// migrateLegacy — read legacy keys, write unified key (does NOT delete legacy)
// ---------------------------------------------------------------------------

interface LegacyThemeEnvelope {
  state?: { mode?: unknown; themeId?: unknown };
}

/**
 * Best-effort one-shot read of the pre-T-223 localStorage keys, producing a
 * partial Preferences object suitable for seeding the unified store.
 *
 * Legacy → unified field mapping:
 *   - `nexvert-theme` .state.mode      → theme_mode (only 'light'|'dark'; 'system' never persisted in v2)
 *   - `nexvert-theme` .state.themeId   → theme_preset
 *   - `nexvert.lang`                    → language (raw BCP-47 string)
 *
 * Returns `{}` when no legacy data is present or every entry is malformed.
 */
export function readLegacyDefaults(win?: Window | null): Partial<Preferences> {
  const w = win ?? (typeof window !== 'undefined' ? window : undefined);
  const storage = w?.localStorage;
  if (!storage) return {};

  const out: Partial<Preferences> = {};

  const themeRaw = safeGetItem(storage, LEGACY_THEME_KEY);
  if (themeRaw) {
    try {
      const parsed = JSON.parse(themeRaw) as LegacyThemeEnvelope;
      const mode = parsed?.state?.mode;
      if (mode === 'light' || mode === 'dark') {
        out.theme_mode = mode;
      }
      const themeId = parsed?.state?.themeId;
      if (typeof themeId === 'string' && themeId.length > 0 && themeId.length <= 64) {
        out.theme_preset = themeId;
      }
    } catch {
      // Malformed envelope — ignore.
    }
  }

  const langRaw = safeGetItem(storage, LEGACY_LANG_KEY);
  if (isSupportedLanguage(langRaw)) {
    out.language = langRaw;
  }

  return out;
}

/**
 * Migrate from legacy keys into the unified `nexvert.preferences` key when the
 * unified key is absent. Idempotent: returns `null` if the unified key already
 * exists (no rewrite happens — preserves any user edits that came in via the
 * new code path).
 *
 * **Does not delete the legacy keys.** The active `useThemeStore` /
 * `useSidebarStore` still hydrate from them; deletion is owned by the follow-up
 * pass that folds those stores into selectors over `preferencesStore`.
 */
export function migrateLegacy(win?: Window | null): Partial<Preferences> | null {
  const w = win ?? (typeof window !== 'undefined' ? window : undefined);
  const storage = w?.localStorage;
  if (!storage) return null;

  // Bail early when the unified key is present — preserve any user edits.
  if (safeGetItem(storage, PREFERENCES_STORAGE_KEY) !== null) return null;

  const legacy = readLegacyDefaults(w);
  if (Object.keys(legacy).length === 0) return null;

  const merged: Preferences = { ...FACTORY_DEFAULTS, ...legacy };
  const envelope = JSON.stringify({ state: merged, version: PERSIST_ENVELOPE_VERSION });
  safeSetItem(storage, PREFERENCES_STORAGE_KEY, envelope);
  return legacy;
}

// ---------------------------------------------------------------------------
// resolveColorMode — resolve 'system' against the OS preference
// ---------------------------------------------------------------------------

export function resolveColorMode(mode: ThemeMode, win?: Window | null): 'light' | 'dark' {
  if (mode === 'light' || mode === 'dark') return mode;
  const w = win ?? (typeof window !== 'undefined' ? window : undefined);
  try {
    if (w?.matchMedia?.('(prefers-color-scheme: dark)').matches) return 'dark';
  } catch {
    // matchMedia missing or threw — fall through to light.
  }
  return 'light';
}

// ---------------------------------------------------------------------------
// applyFirstPaintHydration — read prefs (migrating if needed) and write the DOM
// ---------------------------------------------------------------------------

/**
 * Synchronous, exception-safe entry-point intended to run *before* React mount
 * (or as a defensive re-run from `main.tsx`). Performs:
 *
 *   1. Read unified key. If absent, run `migrateLegacy()` to seed it.
 *   2. Resolve `theme_mode === 'system'` via `matchMedia`.
 *   3. Set `<html class="dark">` / remove based on effective mode.
 *   4. Set `<html data-theme="<preset>">` (removed when preset === default).
 *   5. Set `<html lang="<language>">`.
 *
 * Returns a `HydrationResult` describing what was applied so the React layer
 * can keep stores in lock-step without re-reading localStorage.
 *
 * Always returns a valid result — never throws. Safe in SSR (no-op when
 * `document` is undefined).
 */
export function applyFirstPaintHydration(
  win?: Window | null,
  doc?: Document | null,
): HydrationResult {
  const w = win ?? (typeof window !== 'undefined' ? window : undefined);
  const d = doc ?? (typeof document !== 'undefined' ? document : undefined);

  const hadUnifiedKey = readPersistedPreferences(w) !== null;
  const migratedPatch = hadUnifiedKey ? null : migrateLegacy(w);

  // Re-read after any migration so we work from a single canonical view.
  const persisted = readPersistedPreferences(w) ?? {};
  const applied: Preferences = { ...FACTORY_DEFAULTS, ...persisted };
  const effectiveMode = resolveColorMode(applied.theme_mode, w);

  // Apply to <html>. Skip silently when document is missing (SSR / tests).
  if (d?.documentElement) {
    const root = d.documentElement;
    if (effectiveMode === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    if (applied.theme_preset && applied.theme_preset !== DEFAULT_THEME_PRESET) {
      root.setAttribute('data-theme', applied.theme_preset);
    } else {
      root.removeAttribute('data-theme');
    }
    if (applied.language) {
      root.setAttribute('lang', applied.language);
    }
  }

  return {
    applied,
    effectiveMode,
    migrated: migratedPatch !== null,
    hadUnifiedKey,
  };
}
