import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { UseQueryResult } from '@tanstack/react-query';
import type { PublicCategory } from '@/hooks/useToolsCatalog';

const catalog: PublicCategory[] = [
  {
    id: 'c1', slug: 'text', name: 'Text', icon: null, description: null, sort_order: 0, is_active: true, metadata: null,
    tools: [
      { id: 't1', slug: 'slugify', category_id: 'c1', name: 'Text to Slug', description_md: 'Slugify.', input_type: 'text', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 0, is_active: true },
    ],
  },
];

vi.mock('@/hooks/useToolsCatalog', async (orig) => {
  const actual = await orig<typeof import('@/hooks/useToolsCatalog')>();
  return { ...actual, useToolsCatalog: vi.fn() };
});

// `useToolSearchIndex` now reads region via `useRegion` (a useQuery). These
// specs render provider-less, so stub the module: region unknown ⇒ fail-open,
// identity filter — the index stays exactly what the mocked catalog provides.
vi.mock('@/hooks/useRegion', () => ({
  useRegion: (): string | null => null,
  filterRegionGatedCategories: (categories: PublicCategory[]): PublicCategory[] => categories,
}));

import { useToolsCatalog } from '@/hooks/useToolsCatalog';
import { useToolSearchIndex } from '@/hooks/useToolSearchIndex';

function asResult(data: PublicCategory[] | undefined): UseQueryResult<PublicCategory[], Error> {
  return { data, isLoading: false, isError: false } as unknown as UseQueryResult<PublicCategory[], Error>;
}

describe('useToolSearchIndex', () => {
  it('returns flattened tools + a working fuse instance', () => {
    vi.mocked(useToolsCatalog).mockReturnValue(asResult(catalog));
    const { result } = renderHook(() => useToolSearchIndex());
    expect(result.current.tools).toHaveLength(1);
    expect(result.current.fuse.search('slug').map((r) => r.item.id)).toContain('t1');
    expect(result.current.byId.get('t1')?.name).toBe('Text to Slug');
  });
  it('returns an empty index when the catalog is undefined', () => {
    vi.mocked(useToolsCatalog).mockReturnValue(asResult(undefined));
    const { result } = renderHook(() => useToolSearchIndex());
    expect(result.current.tools).toEqual([]);
    expect(result.current.fuse.search('x')).toEqual([]);
  });
  it('memoizes the fuse instance across re-renders with the same catalog', () => {
    vi.mocked(useToolsCatalog).mockReturnValue(asResult(catalog));
    const { result, rerender } = renderHook(() => useToolSearchIndex());
    const first = result.current.fuse;
    rerender();
    expect(result.current.fuse).toBe(first);
  });
});
