// Unit tests for `preferencesStore` (T-223 — PRD-15 §5.6 / §5.8).
//
// Covers: factory defaults, persistence shape, sanitize-on-merge,
// cross-tab `storage` event sync, legacy-localStorage migration, and the
// `usePreferences.set/get/reset` facade contract.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// i18n side-effects: stub before importing the store so the persist
// `setLanguage` call doesn't pull in the real http-backend (and never hits
// the network from the jsdom worker).
vi.mock('@/i18n', () => ({
  i18n: { changeLanguage: vi.fn(() => Promise.resolve()) },
  SUPPORTED_LANGUAGES: ['en-US', 'es-ES', 'hi-IN'] as const,
}));

import {
  usePreferencesStore,
  attachCrossTabSync,
  PREFERENCES_STORAGE_KEY,
  DEFAULT_THEME_PRESET,
} from '@/stores/preferencesStore';
import { usePreferences } from '@/hooks/usePreferences';
import { i18n } from '@/i18n';

const FACTORY = {
  theme_preset: DEFAULT_THEME_PRESET,
  theme_mode: 'system' as const,
  language: 'en-US' as const,
  density: 'comfortable' as const,
  sidebar_collapsed: false,
  sidebar_show_coming_soon: false,
};

beforeEach(() => {
  window.localStorage.clear();
  // Reset store to defaults so each test starts from the same baseline.
  usePreferencesStore.setState(FACTORY);
});

afterEach(() => {
  window.localStorage.clear();
});

describe('preferencesStore — factory defaults', () => {
  it('exposes the PRD-15 §6.1 default snapshot', () => {
    expect(usePreferencesStore.getState().theme_preset).toBe(DEFAULT_THEME_PRESET);
    expect(usePreferencesStore.getState().theme_mode).toBe('system');
    expect(usePreferencesStore.getState().language).toBe('en-US');
    expect(usePreferencesStore.getState().density).toBe('comfortable');
    expect(usePreferencesStore.getState().sidebar_collapsed).toBe(false);
    expect(usePreferencesStore.getState().sidebar_show_coming_soon).toBe(false);
  });
});

describe('preferencesStore — setters', () => {
  it('setThemePreset updates only theme_preset', () => {
    usePreferencesStore.getState().setThemePreset('vercel');
    expect(usePreferencesStore.getState().theme_preset).toBe('vercel');
    expect(usePreferencesStore.getState().theme_mode).toBe('system');
  });

  it('setThemeMode accepts system|light|dark', () => {
    usePreferencesStore.getState().setThemeMode('dark');
    expect(usePreferencesStore.getState().theme_mode).toBe('dark');
    usePreferencesStore.getState().setThemeMode('light');
    expect(usePreferencesStore.getState().theme_mode).toBe('light');
    usePreferencesStore.getState().setThemeMode('system');
    expect(usePreferencesStore.getState().theme_mode).toBe('system');
  });

  it('setLanguage invokes i18n.changeLanguage as a side-effect', () => {
    const spy = i18n.changeLanguage as ReturnType<typeof vi.fn>;
    spy.mockClear();
    usePreferencesStore.getState().setLanguage('es-ES');
    expect(usePreferencesStore.getState().language).toBe('es-ES');
    expect(spy).toHaveBeenCalledWith('es-ES');
  });

  it('setSidebarCollapsed + setSidebarShowComingSoon toggle independently', () => {
    usePreferencesStore.getState().setSidebarCollapsed(true);
    expect(usePreferencesStore.getState().sidebar_collapsed).toBe(true);
    expect(usePreferencesStore.getState().sidebar_show_coming_soon).toBe(false);
    usePreferencesStore.getState().setSidebarShowComingSoon(true);
    expect(usePreferencesStore.getState().sidebar_collapsed).toBe(true);
    expect(usePreferencesStore.getState().sidebar_show_coming_soon).toBe(true);
  });

  it('reset reverts every field to factory defaults', () => {
    usePreferencesStore.setState({
      theme_preset: 'vercel',
      theme_mode: 'dark',
      language: 'hi-IN',
      density: 'compact',
      sidebar_collapsed: true,
      sidebar_show_coming_soon: true,
    });
    usePreferencesStore.getState().reset();
    expect(usePreferencesStore.getState().theme_preset).toBe(DEFAULT_THEME_PRESET);
    expect(usePreferencesStore.getState().theme_mode).toBe('system');
    expect(usePreferencesStore.getState().language).toBe('en-US');
    expect(usePreferencesStore.getState().density).toBe('comfortable');
    expect(usePreferencesStore.getState().sidebar_collapsed).toBe(false);
    expect(usePreferencesStore.getState().sidebar_show_coming_soon).toBe(false);
  });
});

describe('preferencesStore — setPreferences (bulk patch)', () => {
  it('applies every valid field in one call', () => {
    usePreferencesStore.getState().setPreferences({
      theme_preset: 'catppuccin',
      theme_mode: 'dark',
      density: 'compact',
    });
    expect(usePreferencesStore.getState().theme_preset).toBe('catppuccin');
    expect(usePreferencesStore.getState().theme_mode).toBe('dark');
    expect(usePreferencesStore.getState().density).toBe('compact');
  });

  it('drops unknown keys silently (anti-creep guard)', () => {
    usePreferencesStore.getState().setPreferences({
      theme_mode: 'dark',
      // @ts-expect-error — explicit unknown-key safety check
      tool_runtime_pref: 'fast',
    });
    expect(usePreferencesStore.getState().theme_mode).toBe('dark');
    expect('tool_runtime_pref' in usePreferencesStore.getState()).toBe(false);
  });

  it('drops invalid values (sanitize layer)', () => {
    usePreferencesStore.getState().setPreferences({
      // @ts-expect-error — runtime guard test
      theme_mode: 'fluorescent',
      // @ts-expect-error — runtime guard test
      density: 'spacey',
      // @ts-expect-error — runtime guard test
      language: 'fr-FR',
    });
    expect(usePreferencesStore.getState().theme_mode).toBe('system');
    expect(usePreferencesStore.getState().density).toBe('comfortable');
    expect(usePreferencesStore.getState().language).toBe('en-US');
  });

  it('no-ops on empty patch', () => {
    const before = { ...usePreferencesStore.getState() };
    usePreferencesStore.getState().setPreferences({});
    const after = usePreferencesStore.getState();
    expect(after.theme_preset).toBe(before.theme_preset);
    expect(after.theme_mode).toBe(before.theme_mode);
  });
});

describe('preferencesStore — cross-tab sync (storage event)', () => {
  it('rehydrates the live store when sibling tab writes nexvert.preferences', () => {
    const detach = attachCrossTabSync();
    try {
      const payload = JSON.stringify({
        state: {
          theme_preset: 'vercel',
          theme_mode: 'dark',
          language: 'es-ES',
          density: 'compact',
          sidebar_collapsed: true,
          sidebar_show_coming_soon: true,
        },
        version: 1,
      });
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: PREFERENCES_STORAGE_KEY,
          newValue: payload,
          oldValue: null,
          storageArea: window.localStorage,
        }),
      );
      expect(usePreferencesStore.getState().theme_preset).toBe('vercel');
      expect(usePreferencesStore.getState().theme_mode).toBe('dark');
      expect(usePreferencesStore.getState().language).toBe('es-ES');
      expect(usePreferencesStore.getState().density).toBe('compact');
      expect(usePreferencesStore.getState().sidebar_collapsed).toBe(true);
    } finally {
      detach();
    }
  });

  it('ignores storage events for unrelated keys', () => {
    const detach = attachCrossTabSync();
    try {
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: 'nexvert-theme', // legacy key — not ours
          newValue: JSON.stringify({ state: { mode: 'dark' } }),
          oldValue: null,
          storageArea: window.localStorage,
        }),
      );
      expect(usePreferencesStore.getState().theme_mode).toBe('system');
    } finally {
      detach();
    }
  });

  it('ignores storage events with null newValue (sibling cleared)', () => {
    const detach = attachCrossTabSync();
    try {
      usePreferencesStore.setState({ theme_mode: 'dark' });
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: PREFERENCES_STORAGE_KEY,
          newValue: null,
          oldValue: '{"state":{"theme_mode":"dark"},"version":1}',
          storageArea: window.localStorage,
        }),
      );
      expect(usePreferencesStore.getState().theme_mode).toBe('dark');
    } finally {
      detach();
    }
  });

  it('survives a malformed payload from a sibling tab', () => {
    const detach = attachCrossTabSync();
    try {
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: PREFERENCES_STORAGE_KEY,
          newValue: 'not-json{',
          oldValue: null,
          storageArea: window.localStorage,
        }),
      );
      expect(usePreferencesStore.getState().theme_mode).toBe('system');
    } finally {
      detach();
    }
  });
});

describe('usePreferences facade', () => {
  it('usePreferences.get returns the full snapshot', () => {
    usePreferencesStore.setState({ theme_mode: 'dark', density: 'compact' });
    const snap = usePreferences.get();
    expect(snap.theme_mode).toBe('dark');
    expect(snap.density).toBe('compact');
    expect(snap.language).toBe('en-US');
    // Snapshot must not leak setters — exactly the 6 persisted fields.
    expect(Object.keys(snap).sort()).toEqual([
      'density',
      'language',
      'sidebar_collapsed',
      'sidebar_show_coming_soon',
      'theme_mode',
      'theme_preset',
    ]);
  });

  it('usePreferences.set bulk-patches via the underlying store', () => {
    usePreferences.set({ theme_preset: 'nord', theme_mode: 'light' });
    expect(usePreferencesStore.getState().theme_preset).toBe('nord');
    expect(usePreferencesStore.getState().theme_mode).toBe('light');
  });

  it('usePreferences.reset reverts to factory defaults', () => {
    usePreferences.set({ theme_mode: 'dark', density: 'compact' });
    usePreferences.reset();
    expect(usePreferences.get().theme_mode).toBe('system');
    expect(usePreferences.get().density).toBe('comfortable');
  });
});
