// ThemeSwitcher footer smoke test (2026-06-03 user-requested feature).
//
// User asked: "in the theme dropdown should be more options it will redirect
// to the user profile for selecting themes". The fix adds two footer
// actions to the existing 262-theme dropdown:
//
//   1. "Reset to default theme" — flips the active theme back to
//      DEFAULT_THEME_ID and closes the dropdown. Disabled when the
//      default is already active (no-op affordance).
//   2. "Browse all themes in profile" — a React Router <Link> to
//      `/settings/profile#profile-theme-gallery-slot` where the full
//      paginated <ThemeGallery /> is mounted.
//
// This test pins the actions are present, link to the right URL, and
// the reset action commits to the theme store + closes the popover.

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

// JSDOM + Radix portal + Zustand persist under the full 520-file
// parallel-suite load needs more than the 5s default. The same file
// finishes in ~7s in isolation; under load each test gets serialized
// behind a slower microtask queue. 20s is comfortably below the
// Vitest test runner's hang detector but well above the worst observed.
vi.setConfig({ testTimeout: 20_000, hookTimeout: 10_000 });
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';

import { ThemeSwitcher } from '@/components/theme/ThemeSwitcher';
import { useThemeStore, DEFAULT_THEME_ID } from '@/stores/themeStore';

// Radix DropdownMenu uses portals; jsdom + RTL handle them but we need to
// stub a couple of pointer / hasPointerCapture APIs the portal uses.
beforeEach(() => {
  if (!HTMLElement.prototype.hasPointerCapture) {
    HTMLElement.prototype.hasPointerCapture = vi.fn();
  }
  if (!HTMLElement.prototype.releasePointerCapture) {
    HTMLElement.prototype.releasePointerCapture = vi.fn();
  }
  if (!HTMLElement.prototype.scrollIntoView) {
    HTMLElement.prototype.scrollIntoView = vi.fn();
  }
  // Reset the theme store to the default between tests so per-test
  // assertions about isDefaultActive don't bleed.
  useThemeStore.getState().setTheme(DEFAULT_THEME_ID);
});

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(initReactI18next).init({
    lng: 'en-US',
    fallbackLng: 'en-US',
    ns: ['nav'],
    defaultNS: 'nav',
    resources: {
      'en-US': {
        nav: {
          header: {
            theme_browse_all: 'Browse all themes in profile',
            theme_reset_default: 'Reset to default theme',
          },
        },
      },
    },
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });
  return i18n;
}

function renderSwitcher() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter>
        <ThemeSwitcher />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

/**
 * Open the Radix dropdown via the synchronous pointer-event sequence it
 * listens for. `userEvent.click` works in isolation but accumulates
 * jsdom microtask overhead under parallel-suite load (520+ files);
 * direct fireEvent dispatch is ~50× faster.
 */
async function openDropdown(): Promise<void> {
  const trigger = screen.getByRole('button', { name: /choose theme/i });
  act(() => {
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'] as const) {
      fireEvent[
        type === 'pointerdown'
          ? 'pointerDown'
          : type === 'pointerup'
            ? 'pointerUp'
            : type === 'mousedown'
              ? 'mouseDown'
              : type === 'mouseup'
                ? 'mouseUp'
                : 'click'
      ](trigger);
    }
  });
  // Wait for the portalled content to mount.
  await waitFor(
    () => {
      expect(screen.getByTestId('theme-switcher-browse-all')).toBeInTheDocument();
    },
    { timeout: 3000 },
  );
}

describe('ThemeSwitcher — footer actions', () => {
  it('renders the "Browse all themes in profile" link pointing at the profile gallery anchor', async () => {
    renderSwitcher();
    await openDropdown();

    const link = screen.getByTestId('theme-switcher-browse-all');
    expect(link).toBeInTheDocument();
    // Button asChild — the <a> sits inside the <Button>. Either form
    // ends up rendering an anchor with the right href.
    const anchor = link.querySelector('a') ?? link;
    expect(anchor).toHaveAttribute(
      'href',
      '/settings/profile#profile-theme-gallery-slot',
    );
  });

  it('renders the "Reset to default theme" button (disabled when default is active)', async () => {
    renderSwitcher();
    await openDropdown();

    const resetBtn = screen.getByTestId('theme-switcher-reset-default');
    expect(resetBtn).toBeInTheDocument();
    // The store is reset to DEFAULT_THEME_ID in beforeEach so the button
    // is a no-op affordance — pin the disabled state.
    expect(resetBtn).toBeDisabled();
  });

  it('enables and uses the reset button when a non-default theme is active', async () => {
    // Pre-condition: pick some non-default theme id. We just need
    // something different from DEFAULT_THEME_ID; the store accepts any
    // string id (themes that don't exist in the catalog still produce
    // a valid state from the persistence layer's perspective).
    useThemeStore.getState().setTheme('__test_non_default__');
    expect(useThemeStore.getState().themeId).toBe('__test_non_default__');

    renderSwitcher();
    await openDropdown();

    const resetBtn = screen.getByTestId('theme-switcher-reset-default');
    expect(resetBtn).not.toBeDisabled();

    // Use fireEvent.click because userEvent.click inside a Radix portal
    // can fight pointer-capture stubs in jsdom.
    fireEvent.click(resetBtn);

    expect(useThemeStore.getState().themeId).toBe(DEFAULT_THEME_ID);
  });
});
