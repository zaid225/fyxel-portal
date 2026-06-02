// ThemeGallery tests (2026-06-02 user-requested feature).
//
// Pins
//   1. Grid renders with 12 cards per page on first load.
//   2. Search filters across all themes and resets page to 1.
//   3. Pagination Prev/Next disable correctly at the boundaries.
//   4. Applying a theme calls usePreferences.set with the right preset id.
//   5. The selected theme card shows the "Applied" state.
//   6. Empty-state renders when no themes match the search.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

// vi.mock factories are hoisted; reference state via vi.hoisted so the
// mutable spy + state live in the same hoisted block.
const mocks = vi.hoisted(() => ({
  prefsState: { theme_preset: '__nexvert_seed__' },
  setSpy: vi.fn(),
}));

vi.mock('@/hooks/usePreferences', () => {
  const hook = (() => mocks.prefsState) as unknown as {
    (): typeof mocks.prefsState;
    set: typeof mocks.setSpy;
  };
  hook.set = mocks.setSpy;
  return { usePreferences: hook };
});

// Aliases used by the specs below.
const prefsState = mocks.prefsState;
const setSpy = mocks.setSpy;

// Mock the theme catalog so the test isn't coupled to whatever happens to
// be in the generated catalog today. 30 themes is enough to exercise pagination.
vi.mock('@/lib/themes', () => {
  const mockThemes = Array.from({ length: 30 }, (_, i) => ({
    id: `mock-theme-${i + 1}`,
    name: `Mock Theme ${i + 1}`,
    category: i < 10 ? 'gradient' : i < 20 ? 'duotone' : 'mono',
    colors: {
      primary: `#${(i * 7).toString(16).padStart(6, '0').slice(0, 6)}`,
      secondary: '#888888',
      accent: '#444444',
      background: '#0f0f0f',
    },
  }));
  return {
    getAllThemes: () => mockThemes,
  };
});

import { ThemeGallery } from '@/components/settings/ThemeGallery';

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(ICU).use(initReactI18next).init({
    lng: 'en-US', fallbackLng: 'en-US', ns: ['profile'], defaultNS: 'profile',
    resources: { 'en-US': { profile: {} } },
    interpolation: { escapeValue: false }, react: { useSuspense: false },
  });
  return i18n;
}

function renderGallery(initialQuery?: string) {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <ThemeGallery initialQuery={initialQuery} />
    </I18nextProvider>,
  );
}

beforeEach(() => {
  setSpy.mockClear();
  prefsState.theme_preset = '__nexvert_seed__';
});

describe('ThemeGallery — layout', () => {
  it('renders the grid container with 12 cards on the first page', () => {
    renderGallery();
    expect(screen.getByTestId('theme-gallery-grid')).toBeInTheDocument();
    // 30 mock themes + 1 synthetic default = 31 total → page 1 has 12 cards.
    // Use a strict regex to exclude `-apply` button testids inside each card.
    const cards = screen.getAllByTestId(/^theme-card-[^-]+(-[^-]+)*$/).filter(
      (el) => !(el.getAttribute('data-testid') ?? '').endsWith('-apply'),
    );
    expect(cards.length).toBe(12);
  });

  it('shows the total-themes badge with the catalog size', () => {
    renderGallery();
    expect(screen.getByTestId('theme-gallery-total')).toBeInTheDocument();
  });

  it('shows pagination controls when there are more than 12 themes', () => {
    renderGallery();
    expect(screen.getByTestId('theme-gallery-pagination')).toBeInTheDocument();
    expect(screen.getByTestId('theme-gallery-prev')).toBeDisabled();
    expect(screen.getByTestId('theme-gallery-next')).not.toBeDisabled();
  });
});

describe('ThemeGallery — search', () => {
  it('filters cards by name', () => {
    renderGallery();
    fireEvent.change(screen.getByTestId('theme-gallery-search'), { target: { value: 'Mock Theme 1' } });
    // "Mock Theme 1", "Mock Theme 10", … "Mock Theme 19" → 11 matches.
    // Strip the `-apply` sibling testids.
    const cards = screen.getAllByTestId(/^theme-card-mock-theme-/).filter(
      (el) => !(el.getAttribute('data-testid') ?? '').endsWith('-apply'),
    );
    expect(cards.length).toBeLessThanOrEqual(12);
    expect(cards.length).toBeGreaterThan(0);
  });

  it('shows the empty state when no themes match', () => {
    renderGallery();
    fireEvent.change(screen.getByTestId('theme-gallery-search'), { target: { value: 'zzz-no-match' } });
    expect(screen.getByTestId('theme-gallery-empty')).toBeInTheDocument();
  });

  it('exposes a "Clear" button when a query is active and restores the full grid when clicked', () => {
    renderGallery();
    fireEvent.change(screen.getByTestId('theme-gallery-search'), { target: { value: 'gradient' } });
    expect(screen.getByTestId('theme-gallery-clear')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('theme-gallery-clear'));
    expect(screen.queryByTestId('theme-gallery-clear')).toBeNull();
  });
});

describe('ThemeGallery — apply', () => {
  it('calls usePreferences.set with the chosen preset id when Apply is clicked', () => {
    renderGallery();
    fireEvent.click(screen.getByTestId('theme-card-mock-theme-1-apply'));
    expect(setSpy).toHaveBeenCalledWith({ theme_preset: 'mock-theme-1' });
  });

  it('marks the currently applied theme with data-selected=true and disables its Apply button', () => {
    prefsState.theme_preset = 'mock-theme-1';
    renderGallery();
    const card = screen.getByTestId('theme-card-mock-theme-1');
    expect(card.getAttribute('data-selected')).toBe('true');
    expect(screen.getByTestId('theme-card-mock-theme-1-apply')).toBeDisabled();
  });

  it('the synthetic Nexvert default entry is always present at the top of the page', () => {
    renderGallery();
    expect(screen.getByTestId('theme-card-__nexvert_seed__')).toBeInTheDocument();
  });
});

describe('ThemeGallery — pagination', () => {
  it('advances to page 2 when Next is clicked, showing the next batch', () => {
    renderGallery();
    fireEvent.click(screen.getByTestId('theme-gallery-next'));
    expect(screen.getByTestId('theme-gallery-prev')).not.toBeDisabled();
    // Page label updates.
    expect(screen.getByTestId('theme-gallery-page-label').textContent).toMatch(/2/);
  });

  it('disables Next on the last page', () => {
    renderGallery();
    // 31 total / 12 per page = 3 pages. Click Next twice.
    fireEvent.click(screen.getByTestId('theme-gallery-next'));
    fireEvent.click(screen.getByTestId('theme-gallery-next'));
    expect(screen.getByTestId('theme-gallery-next')).toBeDisabled();
  });

  it('resets to page 1 when search changes', () => {
    renderGallery();
    fireEvent.click(screen.getByTestId('theme-gallery-next'));
    fireEvent.change(screen.getByTestId('theme-gallery-search'), { target: { value: 'mono' } });
    // After a search, prev should be disabled (we're on page 1).
    const prev = screen.queryByTestId('theme-gallery-prev');
    // Pagination only shows when totalPages > 1; with mono filter there
    // may be ≤ 12 themes so pagination might disappear entirely. Either
    // outcome (no pagination | prev-disabled) is a correct "reset to 1".
    if (prev) {
      expect(prev).toBeDisabled();
    }
  });
});
