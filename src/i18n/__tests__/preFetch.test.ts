// Unit tests for first-paint hydration + legacy migration (T-224 — PRD-15 §6.3 / §16.1).
//
// Covers the canonical TS twin of the `index.html` head-script:
//   - Unified key read path
//   - Legacy-key migration (theme + lang)
//   - Idempotence (no overwrite when unified key exists)
//   - 'system' mode resolution via matchMedia
//   - DOM application (class="dark", data-theme, lang)
//   - Exception safety when localStorage is unavailable
//
// The inline IIFE in `index.html` is intentionally a hand-mirror of this logic;
// the contract it depends on is exercised here.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// i18n side-effects: stub before importing anything that pulls in the i18n
// barrel — otherwise `i18n-http-backend` tries to load JSON over the network
// from the jsdom worker.
vi.mock('@/i18n', () => ({
  i18n: { changeLanguage: vi.fn(() => Promise.resolve()) },
  SUPPORTED_LANGUAGES: ['en-US', 'es-ES', 'hi-IN'] as const,
  FALLBACK_LANGUAGE: 'en-US' as const,
}));

import {
  applyFirstPaintHydration,
  migrateLegacy,
  readLegacyDefaults,
  readPersistedPreferences,
  resolveColorMode,
} from '@/i18n/preFetch';
import {
  PREFERENCES_STORAGE_KEY,
  DEFAULT_THEME_PRESET,
} from '@/stores/preferencesStore';

const LEGACY_THEME = 'nexvert-theme';
const LEGACY_LANG = 'nexvert.lang';

function writeUnified(state: Record<string, unknown>): void {
  window.localStorage.setItem(
    PREFERENCES_STORAGE_KEY,
    JSON.stringify({ state, version: 1 }),
  );
}

function writeLegacyTheme(state: Record<string, unknown>): void {
  window.localStorage.setItem(LEGACY_THEME, JSON.stringify({ state, version: 2 }));
}

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.className = '';
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('lang');
});

afterEach(() => {
  window.localStorage.clear();
});

describe('readPersistedPreferences', () => {
  it('returns null when the unified key is absent', () => {
    expect(readPersistedPreferences()).toBeNull();
  });

  it('returns sanitized state when the unified key is present', () => {
    writeUnified({
      theme_preset: 'vercel',
      theme_mode: 'dark',
      language: 'es-ES',
      density: 'compact',
      sidebar_collapsed: true,
      sidebar_show_coming_soon: true,
    });
    expect(readPersistedPreferences()).toEqual({
      theme_preset: 'vercel',
      theme_mode: 'dark',
      language: 'es-ES',
      density: 'compact',
      sidebar_collapsed: true,
      sidebar_show_coming_soon: true,
    });
  });

  it('returns null when the envelope JSON is malformed', () => {
    window.localStorage.setItem(PREFERENCES_STORAGE_KEY, 'not-json{{');
    expect(readPersistedPreferences()).toBeNull();
  });

  it('drops unknown / wrong-type fields rather than failing', () => {
    writeUnified({
      theme_preset: 'vercel',
      theme_mode: 'mauve', // invalid — not in VALID_MODES
      language: 'fr-FR', // unsupported
      density: 'comfortable',
      sidebar_collapsed: 'yes' as unknown as boolean, // wrong type
      extras: { foo: 1 }, // unknown top-level
    });
    expect(readPersistedPreferences()).toEqual({
      theme_preset: 'vercel',
      density: 'comfortable',
    });
  });
});

describe('readLegacyDefaults', () => {
  it('extracts mode + themeId from legacy nexvert-theme envelope', () => {
    writeLegacyTheme({ mode: 'dark', themeId: 'vercel' });
    expect(readLegacyDefaults()).toEqual({ theme_mode: 'dark', theme_preset: 'vercel' });
  });

  it('extracts language from legacy nexvert.lang plain string', () => {
    window.localStorage.setItem(LEGACY_LANG, 'hi-IN');
    expect(readLegacyDefaults()).toEqual({ language: 'hi-IN' });
  });

  it('merges values across both legacy keys', () => {
    writeLegacyTheme({ mode: 'light', themeId: 'twitter' });
    window.localStorage.setItem(LEGACY_LANG, 'es-ES');
    expect(readLegacyDefaults()).toEqual({
      theme_mode: 'light',
      theme_preset: 'twitter',
      language: 'es-ES',
    });
  });

  it('rejects malformed legacy payloads silently', () => {
    window.localStorage.setItem(LEGACY_THEME, 'not-json{');
    window.localStorage.setItem(LEGACY_LANG, 'klingon');
    expect(readLegacyDefaults()).toEqual({});
  });

  it('drops legacy mode if it is "system" (legacy v2 only persisted light|dark)', () => {
    writeLegacyTheme({ mode: 'system', themeId: 'vercel' });
    // 'system' is not part of the legacy contract — only themeId survives.
    expect(readLegacyDefaults()).toEqual({ theme_preset: 'vercel' });
  });

  it('returns {} when no legacy keys exist', () => {
    expect(readLegacyDefaults()).toEqual({});
  });
});

describe('migrateLegacy', () => {
  it('writes the unified key from legacy values when unified is absent', () => {
    writeLegacyTheme({ mode: 'dark', themeId: 'vercel' });
    window.localStorage.setItem(LEGACY_LANG, 'es-ES');

    const result = migrateLegacy();
    expect(result).toEqual({
      theme_mode: 'dark',
      theme_preset: 'vercel',
      language: 'es-ES',
    });

    // Unified key now exists with the migrated values folded onto factory defaults.
    const persisted = readPersistedPreferences();
    expect(persisted).toMatchObject({
      theme_mode: 'dark',
      theme_preset: 'vercel',
      language: 'es-ES',
      density: 'comfortable', // factory default
      sidebar_collapsed: false, // factory default
    });
  });

  it('is a no-op when the unified key already exists (preserves user edits)', () => {
    writeUnified({ theme_mode: 'light', language: 'en-US', theme_preset: 'twitter' });
    writeLegacyTheme({ mode: 'dark', themeId: 'vercel' });

    expect(migrateLegacy()).toBeNull();
    // Unified key was NOT clobbered.
    expect(readPersistedPreferences()).toMatchObject({
      theme_mode: 'light',
      theme_preset: 'twitter',
    });
  });

  it('does NOT delete the legacy keys (handover to follow-up pass)', () => {
    writeLegacyTheme({ mode: 'dark', themeId: 'vercel' });
    window.localStorage.setItem(LEGACY_LANG, 'es-ES');

    migrateLegacy();

    expect(window.localStorage.getItem(LEGACY_THEME)).not.toBeNull();
    expect(window.localStorage.getItem(LEGACY_LANG)).toBe('es-ES');
  });

  it('returns null when no legacy data is present', () => {
    expect(migrateLegacy()).toBeNull();
    expect(window.localStorage.getItem(PREFERENCES_STORAGE_KEY)).toBeNull();
  });
});

// jsdom does not implement matchMedia. Patch it onto `window` for the duration
// of a test, then restore (delete + reassign undefined) so other tests see the
// original "missing" state and exercise the catch path.
function stubMatchMedia(matches: (query: string) => boolean): () => void {
  const original = (window as unknown as { matchMedia?: typeof window.matchMedia }).matchMedia;
  (window as unknown as { matchMedia: (q: string) => MediaQueryList }).matchMedia = (
    query: string,
  ) =>
    ({
      matches: matches(query),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
      onchange: null,
    }) as unknown as MediaQueryList;
  return () => {
    if (original === undefined) {
      delete (window as unknown as { matchMedia?: typeof window.matchMedia }).matchMedia;
    } else {
      (window as unknown as { matchMedia: typeof window.matchMedia }).matchMedia = original;
    }
  };
}

describe('resolveColorMode', () => {
  it('returns light/dark unchanged', () => {
    expect(resolveColorMode('light')).toBe('light');
    expect(resolveColorMode('dark')).toBe('dark');
  });

  it("falls back to 'light' when matchMedia is missing (jsdom default)", () => {
    expect(resolveColorMode('system')).toBe('light');
  });

  it("resolves 'system' to 'dark' when prefers-color-scheme matches", () => {
    const restore = stubMatchMedia((q) => q === '(prefers-color-scheme: dark)');
    try {
      expect(resolveColorMode('system')).toBe('dark');
    } finally {
      restore();
    }
  });

  it("resolves 'system' to 'light' when prefers-color-scheme does not match", () => {
    const restore = stubMatchMedia(() => false);
    try {
      expect(resolveColorMode('system')).toBe('light');
    } finally {
      restore();
    }
  });
});

describe('applyFirstPaintHydration', () => {
  it('seeds factory defaults when nothing is persisted', () => {
    const result = applyFirstPaintHydration();

    expect(result.applied.language).toBe('en-US');
    expect(result.applied.theme_preset).toBe(DEFAULT_THEME_PRESET);
    expect(result.migrated).toBe(false);
    expect(result.hadUnifiedKey).toBe(false);

    expect(document.documentElement.getAttribute('lang')).toBe('en-US');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(document.documentElement.getAttribute('data-theme')).toBeNull();
  });

  it('applies dark class when persisted mode is dark', () => {
    writeUnified({ theme_mode: 'dark', theme_preset: 'vercel', language: 'es-ES' });
    const result = applyFirstPaintHydration();

    expect(result.effectiveMode).toBe('dark');
    expect(result.hadUnifiedKey).toBe(true);
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.getAttribute('data-theme')).toBe('vercel');
    expect(document.documentElement.getAttribute('lang')).toBe('es-ES');
  });

  it('removes data-theme when preset is the default sentinel', () => {
    writeUnified({ theme_preset: DEFAULT_THEME_PRESET, theme_mode: 'light' });
    // Pre-set a stale data-theme to verify removal.
    document.documentElement.setAttribute('data-theme', 'stale');

    applyFirstPaintHydration();
    expect(document.documentElement.getAttribute('data-theme')).toBeNull();
  });

  it('removes dark class when persisted mode is light', () => {
    document.documentElement.classList.add('dark');
    writeUnified({ theme_mode: 'light' });
    applyFirstPaintHydration();
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('migrates legacy keys then applies the merged state', () => {
    writeLegacyTheme({ mode: 'dark', themeId: 'vercel' });
    window.localStorage.setItem(LEGACY_LANG, 'hi-IN');

    const result = applyFirstPaintHydration();

    expect(result.migrated).toBe(true);
    expect(result.hadUnifiedKey).toBe(false);
    expect(result.applied.theme_mode).toBe('dark');
    expect(result.applied.theme_preset).toBe('vercel');
    expect(result.applied.language).toBe('hi-IN');

    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.getAttribute('data-theme')).toBe('vercel');
    expect(document.documentElement.getAttribute('lang')).toBe('hi-IN');

    // Subsequent calls should see hadUnifiedKey=true and migrated=false.
    const second = applyFirstPaintHydration();
    expect(second.hadUnifiedKey).toBe(true);
    expect(second.migrated).toBe(false);
  });

  it("resolves 'system' mode via matchMedia and respects prefers-color-scheme: dark", () => {
    writeUnified({ theme_mode: 'system' });
    const restore = stubMatchMedia((q) => q === '(prefers-color-scheme: dark)');
    try {
      const result = applyFirstPaintHydration();
      expect(result.effectiveMode).toBe('dark');
      expect(document.documentElement.classList.contains('dark')).toBe(true);
    } finally {
      restore();
    }
  });

  it('is idempotent — repeat calls do not re-migrate', () => {
    writeLegacyTheme({ mode: 'dark', themeId: 'vercel' });
    const first = applyFirstPaintHydration();
    const second = applyFirstPaintHydration();
    const third = applyFirstPaintHydration();
    expect(first.migrated).toBe(true);
    expect(second.migrated).toBe(false);
    expect(third.migrated).toBe(false);
    // DOM state is consistent across calls.
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.getAttribute('data-theme')).toBe('vercel');
  });
});
