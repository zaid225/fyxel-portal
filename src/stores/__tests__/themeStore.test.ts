// Unit tests for the T-225 themeStore facade over preferencesStore.
//
// PRD-15 §5.3 mandates that the legacy `useThemeStore` API stays stable so
// no existing call site (ModeToggle / ThemeSwitcher / ThemeInlineGroup /
// MobileUserMenu / main.tsx / clerk-appearance.ts) breaks. These tests
// cover that contract:
//
//   1. Reading `mode` and `themeId` reflects preferencesStore state.
//   2. `setMode` / `toggleMode` / `setTheme` mutate preferencesStore.
//   3. `theme_mode: 'system'` resolves to light|dark via matchMedia.
//   4. preferencesStore changes propagate to the facade subscribers.
//   5. `initializeMode` re-applies DOM idempotently.
//
// Why vi.hoisted for the matchMedia shim
// ---------------------------------------
// jsdom does not implement `window.matchMedia`. The themeStore module
// registers a `matchMedia('(prefers-color-scheme: dark)')` listener at
// import time, so the shim MUST be installed before any module evaluates.
// `vi.hoisted` is the only thing that runs before the import phase — a
// plain top-level `installMatchMedia()` call would fire AFTER the themeStore
// module body, by which point the `typeof window.matchMedia === 'function'`
// guard has already failed and the listener was never registered.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// ---------------------------------------------------------------------------
// Hoisted matchMedia shim — runs before imports.
// ---------------------------------------------------------------------------

interface FakeMql {
  matches: boolean;
  listeners: Array<(ev: MediaQueryListEvent) => void>;
  addEventListener(event: string, cb: (ev: MediaQueryListEvent) => void): void;
  removeEventListener(event: string, cb: (ev: MediaQueryListEvent) => void): void;
  trigger(matches: boolean): void;
}

const matchMediaShim = vi.hoisted(() => {
  const fake = {
    matches: false,
    listeners: [] as Array<(ev: MediaQueryListEvent) => void>,
    addEventListener(event: string, cb: (ev: MediaQueryListEvent) => void) {
      if (event === 'change') fake.listeners.push(cb);
    },
    removeEventListener(event: string, cb: (ev: MediaQueryListEvent) => void) {
      if (event === 'change') {
        fake.listeners = fake.listeners.filter((l) => l !== cb);
      }
    },
    trigger(matches: boolean) {
      fake.matches = matches;
      const ev = { matches } as MediaQueryListEvent;
      [...fake.listeners].forEach((l) => l(ev));
    },
  };
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: () => fake,
  });
  return fake;
});

const fakeMql: FakeMql = matchMediaShim;

// ---------------------------------------------------------------------------
// Module mocks.
// ---------------------------------------------------------------------------

vi.mock('@/i18n', () => ({
  i18n: { changeLanguage: vi.fn(() => Promise.resolve()) },
  SUPPORTED_LANGUAGES: ['en-US', 'es-ES', 'hi-IN'] as const,
}));

// Spy-able theme catalog so we don't pull in the ~5700-line tweakcn data
// module on every test run and so we can assert applyTheme / getTheme calls.
const applyThemeSpy = vi.fn();
const getThemeSpy = vi.fn((id: string) => {
  if (id === 'mock-theme') {
    return { id: 'mock-theme', name: 'Mock', cssVars: { light: {}, dark: {} } };
  }
  return undefined;
});
vi.mock('@/lib/themes', () => ({
  applyTheme: (...args: unknown[]) => applyThemeSpy(...args),
  getTheme: (id: string) => getThemeSpy(id),
}));

// ---------------------------------------------------------------------------
// Imports — after the shim is hoisted into place.
// ---------------------------------------------------------------------------

import { usePreferencesStore, DEFAULT_THEME_PRESET } from '@/stores/preferencesStore';
import { useThemeStore, DEFAULT_THEME_ID } from '@/stores/themeStore';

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
  fakeMql.matches = false;
  // Reset preferencesStore to factory. The facade's module-level subscriber
  // fires from this setState and re-derives the legacy store + DOM.
  usePreferencesStore.setState(FACTORY);
  // Re-run initializeMode so the facade store + DOM are in a known shape
  // independent of subscriber ordering quirks.
  useThemeStore.getState().initializeMode();
  applyThemeSpy.mockClear();
  getThemeSpy.mockClear();
  document.documentElement.className = '';
  document.documentElement.removeAttribute('style');
});

afterEach(() => {
  window.localStorage.clear();
  document.documentElement.className = '';
  document.documentElement.removeAttribute('style');
});

describe('themeStore facade — DEFAULT_THEME_ID re-export', () => {
  it('matches preferencesStore.DEFAULT_THEME_PRESET (back-compat sentinel)', () => {
    expect(DEFAULT_THEME_ID).toBe(DEFAULT_THEME_PRESET);
  });
});

describe('themeStore facade — derive from preferencesStore', () => {
  it('exposes `themeId` as preferencesStore.theme_preset', () => {
    usePreferencesStore.setState({ theme_preset: 'mock-theme' });
    expect(useThemeStore.getState().themeId).toBe('mock-theme');
  });

  it('exposes `mode` as preferencesStore.theme_mode when explicit (light)', () => {
    usePreferencesStore.setState({ theme_mode: 'light' });
    expect(useThemeStore.getState().mode).toBe('light');
  });

  it('exposes `mode` as preferencesStore.theme_mode when explicit (dark)', () => {
    usePreferencesStore.setState({ theme_mode: 'dark' });
    expect(useThemeStore.getState().mode).toBe('dark');
  });

  it("resolves theme_mode='system' to light when matchMedia.matches === false", () => {
    fakeMql.matches = false;
    // Toggling away then back forces the subscriber to re-derive against
    // the current matchMedia value.
    usePreferencesStore.setState({ theme_mode: 'dark' });
    usePreferencesStore.setState({ theme_mode: 'system' });
    expect(useThemeStore.getState().mode).toBe('light');
  });

  it("resolves theme_mode='system' to dark when matchMedia.matches === true", () => {
    fakeMql.matches = true;
    usePreferencesStore.setState({ theme_mode: 'light' });
    usePreferencesStore.setState({ theme_mode: 'system' });
    expect(useThemeStore.getState().mode).toBe('dark');
  });
});

describe('themeStore facade — setters delegate to preferencesStore', () => {
  it('setMode writes preferencesStore.theme_mode', () => {
    useThemeStore.getState().setMode('dark');
    expect(usePreferencesStore.getState().theme_mode).toBe('dark');
    expect(useThemeStore.getState().mode).toBe('dark');
  });

  it('setTheme writes preferencesStore.theme_preset', () => {
    useThemeStore.getState().setTheme('mock-theme');
    expect(usePreferencesStore.getState().theme_preset).toBe('mock-theme');
    expect(useThemeStore.getState().themeId).toBe('mock-theme');
  });

  it('toggleMode flips light → dark', () => {
    usePreferencesStore.setState({ theme_mode: 'light' });
    useThemeStore.getState().toggleMode();
    expect(usePreferencesStore.getState().theme_mode).toBe('dark');
    expect(useThemeStore.getState().mode).toBe('dark');
  });

  it('toggleMode flips dark → light', () => {
    usePreferencesStore.setState({ theme_mode: 'dark' });
    useThemeStore.getState().toggleMode();
    expect(usePreferencesStore.getState().theme_mode).toBe('light');
    expect(useThemeStore.getState().mode).toBe('light');
  });

  it('toggleMode from system resolves first, then flips (light system → dark)', () => {
    fakeMql.matches = false; // system = light
    usePreferencesStore.setState({ theme_mode: 'light' });
    usePreferencesStore.setState({ theme_mode: 'system' });
    useThemeStore.getState().toggleMode();
    expect(usePreferencesStore.getState().theme_mode).toBe('dark');
  });
});

describe('themeStore facade — DOM apply on preferencesStore changes', () => {
  it('adds html.dark class on theme_mode = "dark"', () => {
    usePreferencesStore.setState({ theme_mode: 'dark' });
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('removes html.dark class on theme_mode = "light"', () => {
    usePreferencesStore.setState({ theme_mode: 'dark' });
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    usePreferencesStore.setState({ theme_mode: 'light' });
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('calls applyTheme with the catalog entry on a known preset id', () => {
    usePreferencesStore.setState({ theme_preset: 'mock-theme', theme_mode: 'light' });
    expect(getThemeSpy).toHaveBeenCalledWith('mock-theme');
    expect(applyThemeSpy).toHaveBeenCalled();
    const [theme, mode] = applyThemeSpy.mock.calls[applyThemeSpy.mock.calls.length - 1] ?? [];
    expect(theme).toEqual(expect.objectContaining({ id: 'mock-theme' }));
    expect(mode).toBe('light');
  });

  it('does NOT call applyTheme when theme_preset is DEFAULT_THEME_ID', () => {
    usePreferencesStore.setState({ theme_preset: 'mock-theme' });
    applyThemeSpy.mockClear();
    usePreferencesStore.setState({ theme_preset: DEFAULT_THEME_ID });
    expect(applyThemeSpy).not.toHaveBeenCalled();
  });

  it('clears previously applied CSS vars when switching back to DEFAULT_THEME_ID', () => {
    usePreferencesStore.setState({ theme_preset: 'mock-theme' });
    document.documentElement.style.setProperty('--background', '#fff');
    expect(document.documentElement.style.getPropertyValue('--background')).toBe('#fff');

    usePreferencesStore.setState({ theme_preset: DEFAULT_THEME_ID });
    expect(document.documentElement.style.getPropertyValue('--background')).toBe('');
  });
});

describe('themeStore facade — matchMedia subscription (system mode)', () => {
  it("propagates OS dark-mode toggle when theme_mode === 'system'", () => {
    fakeMql.matches = false;
    // Force preferencesStore to 'system' AFTER setting matchMedia=false so
    // the subscriber derives mode='light'.
    usePreferencesStore.setState({ theme_mode: 'light' });
    usePreferencesStore.setState({ theme_mode: 'system' });
    expect(useThemeStore.getState().mode).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    fakeMql.trigger(true);
    expect(useThemeStore.getState().mode).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('IGNORES OS dark-mode toggle when user has explicit light', () => {
    fakeMql.matches = false;
    usePreferencesStore.setState({ theme_mode: 'light' });
    expect(useThemeStore.getState().mode).toBe('light');

    fakeMql.trigger(true);
    expect(useThemeStore.getState().mode).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('IGNORES OS dark-mode toggle when user has explicit dark', () => {
    fakeMql.matches = true;
    usePreferencesStore.setState({ theme_mode: 'dark' });
    expect(useThemeStore.getState().mode).toBe('dark');

    fakeMql.trigger(false);
    expect(useThemeStore.getState().mode).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });
});

describe('themeStore facade — initializeMode idempotence', () => {
  it('re-applies DOM safely on repeated calls', () => {
    usePreferencesStore.setState({ theme_preset: 'mock-theme', theme_mode: 'dark' });
    applyThemeSpy.mockClear();
    useThemeStore.getState().initializeMode();
    useThemeStore.getState().initializeMode();
    useThemeStore.getState().initializeMode();
    expect(applyThemeSpy).toHaveBeenCalled();
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });
});
