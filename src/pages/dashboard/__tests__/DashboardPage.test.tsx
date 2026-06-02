// Smoke tests for the /dashboard page (T-248 / PRD-14 §5.5).
//
// Pins
//   1. Page renders the four widgets (favorites + recent + trending + quick-actions).
//   2. Each data widget surfaces an empty-state block when its hook
//      returns an empty array (anonymous users skip the queries entirely,
//      so we mock the hooks to return empty `data` envelopes).
//   3. QuickActions renders all 4 deep-links pointing at the right routes.
//   4. Locale parity — all keys the page reads exist.
//
// We mock @/hooks/useFavorites at the module level so the page renders
// deterministically without a network mock or QueryClient provider.

import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

// Mock Clerk so QuickActionsWidget / future auth-aware widgets don't crash.
vi.mock('@clerk/clerk-react', () => ({
  useAuth: () => ({ isSignedIn: true, isLoaded: true, userId: 'user_test', getToken: async () => 'tok' }),
  useUser: () => ({ isSignedIn: true, isLoaded: true, user: { id: 'user_test' } }),
}));

// Mock the data hooks — controls happy-path / empty / loading / error from tests.
const favoritesState = { data: undefined as { success: true; data: unknown[] } | undefined, isLoading: false, isError: false };
const recentState = { data: undefined as { success: true; data: unknown[] } | undefined, isLoading: false, isError: false };
const trendingState = { data: undefined as { success: true; data: unknown[] } | undefined, isLoading: false, isError: false };

vi.mock('@/hooks/useFavorites', () => ({
  useFavoritesList: () => favoritesState,
  useRecentTools: () => recentState,
  useTrendingTools: () => trendingState,
}));

import DashboardPage from '@/pages/dashboard';
import dashboardEn from '../../../../public/locales/en-US/dashboard.json';

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(ICU).use(initReactI18next).init({
    lng: 'en-US', fallbackLng: 'en-US', ns: ['dashboard'], defaultNS: 'dashboard',
    resources: { 'en-US': { dashboard: dashboardEn } },
    interpolation: { escapeValue: false }, react: { useSuspense: false },
  });
  return i18n;
}

function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/dashboard']}>
        <DashboardPage />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

describe('DashboardPage — layout', () => {
  it('renders the page heading', async () => {
    favoritesState.data = { success: true, data: [] };
    recentState.data = { success: true, data: [] };
    trendingState.data = { success: true, data: [] };
    renderPage();
    expect(await screen.findByRole('heading', { name: /Dashboard/i, level: 1 })).toBeInTheDocument();
  });

  it('renders all four widgets', () => {
    favoritesState.data = { success: true, data: [] };
    recentState.data = { success: true, data: [] };
    trendingState.data = { success: true, data: [] };
    renderPage();
    expect(screen.getByTestId('dashboard-widget-favorites')).toBeInTheDocument();
    expect(screen.getByTestId('dashboard-widget-recent')).toBeInTheDocument();
    expect(screen.getByTestId('dashboard-widget-trending')).toBeInTheDocument();
    expect(screen.getByTestId('dashboard-widget-quick-actions')).toBeInTheDocument();
  });
});

describe('DashboardPage — empty states', () => {
  it('renders empty-state blocks when all hooks return empty arrays', () => {
    favoritesState.data = { success: true, data: [] };
    recentState.data = { success: true, data: [] };
    trendingState.data = { success: true, data: [] };
    renderPage();
    expect(screen.getByTestId('dashboard-favorites-empty')).toBeInTheDocument();
    expect(screen.getByTestId('dashboard-recent-empty')).toBeInTheDocument();
    expect(screen.getByTestId('dashboard-trending-empty')).toBeInTheDocument();
  });
});

describe('DashboardPage — populated lists', () => {
  it('renders top-6 rows for favorites + recent + trending', () => {
    favoritesState.data = {
      success: true, data: Array.from({ length: 10 }, (_, i) => ({
        tool_id: `t${i}`, tool_slug: `tool-${i}`, category_slug: 'text', tool_name: `Tool ${i}`, created_at: new Date(Date.now() - i * 60000).toISOString(),
      })),
    };
    recentState.data = {
      success: true, data: Array.from({ length: 4 }, (_, i) => ({
        tool_id: `r${i}`, tool_slug: `recent-${i}`, category_slug: 'json-data', tool_name: `Recent ${i}`, last_used_at: new Date(Date.now() - i * 3600000).toISOString(),
      })),
    };
    trendingState.data = {
      success: true, data: Array.from({ length: 6 }, (_, i) => ({
        tool_id: `tr${i}`, tool_slug: `trending-${i}`, category_slug: 'code', tool_name: `Trending ${i}`, trending_score: 100 - i, view_count_7d: 1000 - i * 10, favorite_count: 50,
      })),
    };
    renderPage();
    // Favorites: capped at WIDGET_LIMIT (6).
    expect(within(screen.getByTestId('dashboard-favorites-list')).getAllByRole('listitem').length).toBe(6);
    // Recent: 4 entries (less than limit).
    expect(within(screen.getByTestId('dashboard-recent-list')).getAllByRole('listitem').length).toBe(4);
    // Trending: 6 entries.
    expect(within(screen.getByTestId('dashboard-trending-list')).getAllByRole('listitem').length).toBe(6);
  });
});

describe('DashboardPage — loading states', () => {
  it('renders skeletons while hooks are loading', () => {
    favoritesState.data = undefined;
    favoritesState.isLoading = true;
    recentState.data = undefined;
    recentState.isLoading = true;
    trendingState.data = undefined;
    trendingState.isLoading = true;
    renderPage();
    expect(screen.getAllByTestId('dashboard-skeleton').length).toBeGreaterThanOrEqual(3);
    // Reset for subsequent tests.
    favoritesState.isLoading = false;
    recentState.isLoading = false;
    trendingState.isLoading = false;
  });
});

describe('DashboardPage — quick actions', () => {
  it('renders 4 deep-links pointing at the right routes', () => {
    favoritesState.data = { success: true, data: [] };
    recentState.data = { success: true, data: [] };
    trendingState.data = { success: true, data: [] };
    renderPage();
    expect(screen.getByTestId('dashboard-qa-tools').getAttribute('href')).toBe('/tools');
    expect(screen.getByTestId('dashboard-qa-favorites').getAttribute('href')).toBe('/favorites');
    expect(screen.getByTestId('dashboard-qa-history').getAttribute('href')).toBe('/history');
    expect(screen.getByTestId('dashboard-qa-settings').getAttribute('href')).toBe('/settings/account');
  });
});

describe('DashboardPage — locale parity', () => {
  it('exposes all keys the page reads', () => {
    const block = dashboardEn as Record<string, unknown>;
    expect(block).toHaveProperty('page.title');
    expect(block).toHaveProperty('page.subtitle');
    for (const w of ['favorites', 'recent', 'trending']) {
      const widget = (block as Record<string, Record<string, unknown>>)[w];
      expect(widget).toBeDefined();
      for (const k of ['title', 'description', 'empty', 'empty_cta', 'error']) {
        expect(widget).toHaveProperty(k);
      }
    }
    const actions = (block as Record<string, Record<string, unknown>>).actions;
    expect(actions).toBeDefined();
    for (const k of [
      'title', 'description',
      'tools_label', 'tools_desc',
      'favorites_label', 'favorites_desc',
      'history_label', 'history_desc',
      'settings_label', 'settings_desc',
    ]) {
      expect(actions).toHaveProperty(k);
    }
  });
});
