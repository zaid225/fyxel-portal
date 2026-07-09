// useToolSearchIndex — bridges useToolsCatalog → a memoized search index.
//
// Builds the flat SearchableTool[] + fuse.js instance + an id→tool Map once
// per catalog identity (NOT per keystroke). Also surfaces query
// loading/error so the search UI can render the right state.

import { useMemo } from 'react';
import { useToolsCatalog } from '@/hooks/useToolsCatalog';
import { useRegion, filterRegionGatedCategories } from '@/hooks/useRegion';
import { flattenCatalog, createToolFuse, type SearchableTool } from '@/lib/global-search-fuse';
import type Fuse from 'fuse.js';

export interface ToolSearchIndex {
  tools: SearchableTool[];
  fuse: Fuse<SearchableTool>;
  byId: Map<string, SearchableTool>;
  isLoading: boolean;
  isError: boolean;
  refetch: () => void;
}

export function useToolSearchIndex(): ToolSearchIndex {
  const query = useToolsCatalog();
  const region = useRegion();

  // Keep search discovery consistent with the sidebar + catalog page: hide
  // region-gated `india.*` tools when gating applies. Fail-open + flag OFF by
  // default ⇒ the index is byte-identical to before until the flag is flipped.
  const categories = useMemo(
    () => filterRegionGatedCategories(query.data ?? [], region),
    [query.data, region],
  );

  const { tools, fuse, byId } = useMemo(() => {
    const flat = flattenCatalog(categories);
    return {
      tools: flat,
      fuse: createToolFuse(flat),
      byId: new Map(flat.map((t) => [t.id, t])),
    };
  }, [categories]);

  return {
    tools,
    fuse,
    byId,
    isLoading: query.isLoading,
    isError: query.isError,
    refetch: () => void query.refetch(),
  };
}
