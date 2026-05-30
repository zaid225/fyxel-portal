// useGlobalSearch — the stateful search controller for the header.
//
// Owns the transient { query, scope } state, debounces the query (150ms),
// runs the memoized fuse index, scopes + groups + caps results, and derives
// the empty-state sections (recent/featured/ai) and zero-match suggestions.

import { useMemo, useState } from 'react';
import { useDebounce } from '@/hooks/useDebounce';
import { useToolSearchIndex } from '@/hooks/useToolSearchIndex';
import { useRecentToolsStore } from '@/stores/recentToolsStore';
import type { SearchableTool } from '@/lib/global-search-fuse';
import type { EmptyStateSections, ResultGroup, SearchScope } from '@/components/layout/header/GlobalSearch/types';

const SEARCH_DEBOUNCE_MS = 150;
const MAX_PER_GROUP = 8;
const MAX_EMPTY_SECTION = 5;
const MAX_SUGGESTIONS = 3;

export interface CategoryOption {
  id: string;
  name: string;
  icon: string | null;
  categorySlug: string;
}

export interface GlobalSearchResult {
  query: string;
  setQuery: (q: string) => void;
  scope: SearchScope;
  setScope: (s: SearchScope) => void;
  isSearching: boolean;
  isLoading: boolean;
  isError: boolean;
  refetch: () => void;
  categoryOptions: CategoryOption[];
  toolCount: number;
  groups: ResultGroup[];
  empty: EmptyStateSections;
  suggestions: CategoryOption[];
  reset: () => void;
}

export function useGlobalSearch(): GlobalSearchResult {
  const { tools, fuse, byId, isLoading, isError, refetch } = useToolSearchIndex();
  const recentToolIds = useRecentToolsStore((s) => s.recentToolIds);

  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<SearchScope>('all');
  const debouncedQuery = useDebounce(query, SEARCH_DEBOUNCE_MS);
  const normalized = debouncedQuery.trim();
  const isSearching = normalized.length > 0;

  const categoryOptions = useMemo<CategoryOption[]>(() => {
    const seen = new Map<string, CategoryOption>();
    for (const t of tools) {
      if (!seen.has(t.categoryId)) seen.set(t.categoryId, { id: t.categoryId, name: t.categoryName, icon: t.icon ?? null, categorySlug: t.categorySlug });
    }
    return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [tools]);

  const groups = useMemo<ResultGroup[]>(() => {
    if (!isSearching) return [];
    const ranked = fuse.search(normalized).map((r) => r.item);
    const scoped = scope === 'all' ? ranked : ranked.filter((t) => t.categoryId === scope);

    const byCategory = new Map<string, SearchableTool[]>();
    for (const t of scoped) {
      const arr = byCategory.get(t.categoryId) ?? [];
      arr.push(t);
      byCategory.set(t.categoryId, arr);
    }
    const out: ResultGroup[] = [];
    for (const [categoryId, all] of byCategory) {
      const head = all[0];
      if (!head) continue;
      out.push({
        categoryId,
        categorySlug: head.categorySlug,
        categoryName: head.categoryName,
        categoryIcon: head.icon ?? null,
        tools: all.slice(0, MAX_PER_GROUP),
        totalCount: all.length,
        truncated: all.length > MAX_PER_GROUP,
      });
    }
    return out;
  }, [fuse, isSearching, normalized, scope]);

  const empty = useMemo<EmptyStateSections>(() => {
    const recent = recentToolIds.map((id) => byId.get(id)).filter((t): t is SearchableTool => Boolean(t)).slice(0, MAX_EMPTY_SECTION);
    const featured = tools.filter((t) => t.featured).slice(0, MAX_EMPTY_SECTION);
    const ai = tools.filter((t) => t.isAi).slice(0, MAX_EMPTY_SECTION);
    return { recent, featured, ai };
  }, [recentToolIds, byId, tools]);

  const suggestions = useMemo<CategoryOption[]>(
    () => (isSearching && groups.length === 0 ? categoryOptions.slice(0, MAX_SUGGESTIONS) : []),
    [isSearching, groups.length, categoryOptions],
  );

  return {
    query,
    setQuery,
    scope,
    setScope,
    isSearching,
    isLoading,
    isError,
    refetch,
    categoryOptions,
    toolCount: tools.length,
    groups,
    empty,
    suggestions,
    reset: () => {
      setQuery('');
      setScope('all');
    },
  };
}
