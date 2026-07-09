import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { PublicCategory } from '@/hooks/useToolsCatalog';

const catalog: PublicCategory[] = [
  {
    id: 'c-json', slug: 'json-data', name: 'JSON & Data', icon: 'Braces', description: null, sort_order: 0, is_active: true, metadata: null,
    tools: [
      { id: 't1', slug: 'json-to-csv', category_id: 'c-json', name: 'JSON to CSV', description_md: 'Convert.', input_type: 'json', output_type: 'csv', plan_gate: 'free', metadata: { keywords: ['convert'] }, sort_order: 0, is_active: true },
      { id: 't2', slug: 'json-minify', category_id: 'c-json', name: 'JSON Minify', description_md: 'Minify.', input_type: 'json', output_type: 'json', plan_gate: 'pro', metadata: { featured: true }, sort_order: 1, is_active: true },
    ],
  },
  {
    id: 'c-ai', slug: 'ai', name: 'AI Tools', icon: 'Sparkles', description: null, sort_order: 1, is_active: true, metadata: null,
    tools: [
      { id: 't3', slug: 'ai-json', category_id: 'c-ai', name: 'AI JSON Fixer', description_md: 'Fix JSON with AI.', input_type: 'json', output_type: 'json', plan_gate: 'free', metadata: null, sort_order: 0, is_active: true },
    ],
  },
];

vi.mock('@/hooks/useToolsCatalog', async (orig) => {
  const actual = await orig<typeof import('@/hooks/useToolsCatalog')>();
  return { ...actual, useToolsCatalog: vi.fn(() => ({ data: catalog, isLoading: false, isError: false, refetch: vi.fn() })) };
});

// `useToolSearchIndex` (used by `useGlobalSearch`) now reads region via
// `useRegion` (a useQuery). This spec renders provider-less, so stub the
// module: region unknown ⇒ fail-open, identity filter.
vi.mock('@/hooks/useRegion', () => ({
  useRegion: (): string | null => null,
  filterRegionGatedCategories: (categories: PublicCategory[]): PublicCategory[] => categories,
}));

import { useGlobalSearch } from '@/hooks/useGlobalSearch';
import { useRecentToolsStore } from '@/stores/recentToolsStore';

beforeEach(() => {
  vi.useRealTimers();
  localStorage.clear();
  useRecentToolsStore.setState({ recentToolIds: [] });
});

describe('useGlobalSearch', () => {
  it('empty query → empty-state sections (featured, ai, recent)', () => {
    useRecentToolsStore.setState({ recentToolIds: ['t1'] });
    const { result } = renderHook(() => useGlobalSearch());
    expect(result.current.isSearching).toBe(false);
    expect(result.current.empty.featured.map((t) => t.id)).toEqual(['t2']);
    expect(result.current.empty.ai.map((t) => t.id)).toEqual(['t3']);
    expect(result.current.empty.recent.map((t) => t.id)).toEqual(['t1']);
  });

  it('typing (debounced) produces category-grouped results', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useGlobalSearch());
    act(() => result.current.setQuery('json'));
    act(() => vi.advanceTimersByTime(160));
    expect(result.current.isSearching).toBe(true);
    const groupNames = result.current.groups.map((g) => g.categoryName);
    expect(groupNames).toContain('JSON & Data');
    const jsonGroup = result.current.groups.find((g) => g.categoryName === 'JSON & Data')!;
    expect(jsonGroup.tools.map((t) => t.id)).toContain('t1');
  });

  it('scope restricts results to one category', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useGlobalSearch());
    act(() => result.current.setScope('c-ai'));
    act(() => result.current.setQuery('json'));
    act(() => vi.advanceTimersByTime(160));
    const ids = result.current.groups.flatMap((g) => g.tools.map((t) => t.id));
    expect(ids).toEqual(['t3']);
  });

  it('zero matches → empty groups + suggestion categories', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useGlobalSearch());
    act(() => result.current.setQuery('zzzzzzz'));
    act(() => vi.advanceTimersByTime(160));
    expect(result.current.groups).toEqual([]);
    expect(result.current.suggestions.length).toBeGreaterThan(0);
  });
});
