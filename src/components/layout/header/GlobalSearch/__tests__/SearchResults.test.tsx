import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Command, CommandList } from '@/components/ui/command';
import { SearchResults } from '@/components/layout/header/GlobalSearch/SearchResults';
import type { GlobalSearchResult } from '@/hooks/useGlobalSearch';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (_k: string, o?: any) => o?.defaultValue ?? _k }) }));

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async (orig) => {
  const actual = await orig<typeof import('react-router-dom')>();
  return { ...actual, useNavigate: () => mockNavigate };
});

beforeEach(() => {
  window.ResizeObserver = class { observe(){} unobserve(){} disconnect(){} };
  Element.prototype.scrollIntoView = vi.fn();
  mockNavigate.mockClear();
});

function baseState(over: Partial<GlobalSearchResult> = {}): GlobalSearchResult {
  return {
    query: '', setQuery: vi.fn(), scope: 'all', setScope: vi.fn(), isSearching: false,
    isLoading: false, isError: false, refetch: vi.fn(), categoryOptions: [], toolCount: 0,
    groups: [], empty: { recent: [], featured: [], ai: [] }, suggestions: [], reset: vi.fn(), ...over,
  };
}

function renderResults(state: GlobalSearchResult) {
  render(
    <MemoryRouter>
      <Command shouldFilter={false}>
        <CommandList>
          <SearchResults state={state} onSelect={vi.fn()} />
        </CommandList>
      </Command>
    </MemoryRouter>,
  );
}

describe('SearchResults', () => {
  it('shows the error state with a retry button', () => {
    renderResults(baseState({ isError: true }));
    expect(screen.getByText("Couldn't load tools.")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Retry/i })).toBeInTheDocument();
  });
  it('shows the loading state', () => {
    renderResults(baseState({ isLoading: true }));
    expect(screen.getByText('Loading tools…')).toBeInTheDocument();
  });
  it('shows the empty state when not searching', () => {
    renderResults(baseState({ isSearching: false }));
    expect(screen.getByRole('option', { name: /View all tools/i })).toBeInTheDocument();
  });
  it('shows the zero-match copy when searching with no groups', () => {
    renderResults(baseState({ isSearching: true, query: 'zzz', groups: [], suggestions: [{ id: 'c1', name: 'JSON & Data', icon: null, categorySlug: 'json-data' }] }));
    expect(screen.getByText(/No tools match/)).toBeInTheDocument();
    expect(screen.getByText('JSON & Data')).toBeInTheDocument();
  });
  it('suggestion chip navigates to the category route', () => {
    renderResults(baseState({ isSearching: true, query: 'zzz', groups: [], suggestions: [{ id: 'c1', name: 'JSON & Data', icon: null, categorySlug: 'json-data' }] }));
    fireEvent.click(screen.getByText('JSON & Data'));
    expect(mockNavigate).toHaveBeenCalledWith('/tools/json-data');
  });
});
