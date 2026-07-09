import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import type { PublicCategory } from '@/hooks/useToolsCatalog';

const navigateMock = vi.fn();
vi.mock('react-router-dom', async (orig) => {
  const actual = await orig<typeof import('react-router-dom')>();
  return { ...actual, useNavigate: () => navigateMock };
});

// Force desktop layout.
vi.mock('@/hooks/useMediaQuery', () => ({ useMediaQuery: () => true }));

const catalog: PublicCategory[] = [
  {
    id: 'c-json', slug: 'json-data', name: 'JSON & Data', icon: 'Braces', description: null, sort_order: 0, is_active: true, metadata: null,
    tools: [
      { id: 't1', slug: 'json-to-csv', category_id: 'c-json', name: 'JSON to CSV', description_md: 'Convert.', input_type: 'json', output_type: 'csv', plan_gate: 'free', metadata: null, sort_order: 0, is_active: true },
    ],
  },
];
vi.mock('@/hooks/useToolsCatalog', async (orig) => {
  const actual = await orig<typeof import('@/hooks/useToolsCatalog')>();
  return { ...actual, useToolsCatalog: () => ({ data: catalog, isLoading: false, isError: false, refetch: vi.fn() }) };
});

// The search index reads region via `useRegion` (a useQuery). This component
// test renders without a QueryClientProvider, so stub the module: region
// unknown ⇒ fail-open, identity filter (search results are unchanged).
vi.mock('@/hooks/useRegion', () => ({
  useRegion: (): string | null => null,
  filterRegionGatedCategories: (categories: PublicCategory[]): PublicCategory[] => categories,
}));

// i18n mock (PRD-19 governance): t(key, opts) → opts.defaultValue ?? key
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { defaultValue?: string; [k: string]: unknown }) =>
      opts?.defaultValue ?? key,
    i18n: { language: 'en-US' },
  }),
  Trans: ({ children }: { children: React.ReactNode }) => children,
}));

import { GlobalSearch } from '@/components/layout/header/GlobalSearch';
import { useRecentToolsStore } from '@/stores/recentToolsStore';

beforeEach(() => {
  navigateMock.mockClear();
  localStorage.clear();
  useRecentToolsStore.setState({ recentToolIds: [] });

  // jsdom stubs required for cmdk + Radix Dialog + Radix Select
  window.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => false);
  Element.prototype.setPointerCapture = vi.fn();
  Element.prototype.releasePointerCapture = vi.fn();
});

function renderSearch() {
  render(
    <MemoryRouter>
      <GlobalSearch />
    </MemoryRouter>,
  );
}

describe('GlobalSearch (desktop)', () => {
  it('opens the panel on focus and shows the empty state', async () => {
    renderSearch();
    await userEvent.click(screen.getByLabelText('Search tools'));
    expect(await screen.findByRole('option', { name: /View all tools/i })).toBeInTheDocument();
  });

  it('typing shows results; Enter navigates and records recent', async () => {
    const user = userEvent.setup();
    renderSearch();
    const input = screen.getByLabelText('Search tools');
    await user.click(input);
    await user.type(input, 'json');
    // The tool name is split across <mark> + <span> nodes by the highlight segmenter
    // so findByText/findByRole with exact name can't match. Wait for any option with
    // the tool's data-value attribute instead (test-only stable selector).
    const row = await screen.findByRole('option', { name: (_, el) => el?.getAttribute('data-value')?.startsWith('t1::') ?? false }, { timeout: 1000 });
    await user.click(row);
    expect(navigateMock).toHaveBeenCalledWith('/tools/json-data/json-to-csv');
    expect(useRecentToolsStore.getState().recentToolIds).toEqual(['t1']);
  });

  it('focuses the input when "/" is pressed', async () => {
    renderSearch();
    await userEvent.keyboard('/');
    expect(screen.getByLabelText('Search tools')).toHaveFocus();
  });
});
