// useSidebarSearch (sidebar PRD §6.3 — in-sidebar tool search).
//
// Builds a memoized search index over the tools catalog and filters it by a
// debounced query. Designed to stay sub-10ms for ~200 tools: the per-tool
// haystack (name + slug + keywords + aliases, lowercased) is precomputed
// once per catalog change, and each keystroke does a single linear scan.
//
// The hook is intentionally pure — it does NOT touch the sidebar store. The
// caller (ToolsNav) decides how to reflect `matchingCategorySlugs` in the
// accordion's open set (transient during search) vs the persisted store
// state (restored on clear).

import { useMemo } from 'react';
import { useDebounce } from '@/hooks/useDebounce';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const SEARCH_DEBOUNCE_MS = 150;

interface ToolIndexEntry {
  toolId: string;
  haystack: string;
}

/**
 * One run of text produced by {@link SidebarSearchResult.highlight}. `match`
 * flags whether the run should be wrapped in `<mark>`. Named alias (rather
 * than an inline `Array<{…}>`) so the type is reused across the sidebar tree
 * and so the i18n lint's JSX-text heuristic doesn't misread `Array<…>`.
 */
export type HighlightSegment = { text: string; match: boolean };

export interface SidebarSearchResult {
  /** The raw, un-debounced query (mirrors the controlled input value). */
  query: string;
  /** The debounced query actually used for filtering. */
  debouncedQuery: string;
  /** True when the (debounced) query is non-empty. */
  isSearching: boolean;
  /** Slugs of categories that contain at least one matching tool. */
  matchingCategorySlugs: Set<string>;
  /** Categories filtered to only their matching tools (empty cats dropped). */
  filteredCategories: PublicCategory[];
  /** O(1) check: does this tool id match the current query? */
  matchesTool: (toolId: string) => boolean;
  /**
   * Split `text` into segments for highlighting the matched substring.
   * Returns the segments and whether each is a match, so callers can wrap
   * matched runs in `<mark>` without dangerouslySetInnerHTML.
   */
  highlight: (text: string) => HighlightSegment[];
}

function buildHaystack(tool: PublicTool): string {
  const meta = (tool.metadata ?? {}) as {
    keywords?: unknown;
    aliases?: unknown;
  };
  const keywords = Array.isArray(meta.keywords)
    ? meta.keywords.filter((k): k is string => typeof k === 'string')
    : [];
  const aliases = Array.isArray(meta.aliases)
    ? meta.aliases.filter((a): a is string => typeof a === 'string')
    : [];
  return [tool.name, tool.slug, ...keywords, ...aliases].join(' ').toLowerCase();
}

export function useSidebarSearch(
  categories: PublicCategory[] | undefined,
  query: string,
): SidebarSearchResult {
  const debouncedQuery = useDebounce(query, SEARCH_DEBOUNCE_MS);
  const normalizedQuery = debouncedQuery.trim().toLowerCase();
  const isSearching = normalizedQuery.length > 0;

  // Index is rebuilt only when the catalog identity changes — not on every
  // keystroke. Map gives O(1) `matchesTool` and per-category filtering.
  const index = useMemo(() => {
    const byCategory = new Map<string, ToolIndexEntry[]>();
    if (!categories) return byCategory;
    for (const category of categories) {
      byCategory.set(
        category.slug,
        category.tools.map((tool) => ({ toolId: tool.id, haystack: buildHaystack(tool) })),
      );
    }
    return byCategory;
  }, [categories]);

  return useMemo<SidebarSearchResult>(() => {
    const empty: SidebarSearchResult = {
      query,
      debouncedQuery,
      isSearching,
      matchingCategorySlugs: new Set<string>(),
      filteredCategories: categories ?? [],
      matchesTool: () => false,
      highlight: (text) => [{ text, match: false }],
    };

    if (!categories || !isSearching) {
      // When not searching, every tool "passes" — keep callers simple.
      return {
        ...empty,
        matchesTool: () => true,
        matchingCategorySlugs: new Set(categories?.map((c) => c.slug) ?? []),
      };
    }

    const matchedToolIds = new Set<string>();
    const matchingCategorySlugs = new Set<string>();
    const filteredCategories: PublicCategory[] = [];

    for (const category of categories) {
      const entries = index.get(category.slug) ?? [];
      const matchingToolIds = new Set<string>();
      for (const entry of entries) {
        if (entry.haystack.includes(normalizedQuery)) {
          matchingToolIds.add(entry.toolId);
          matchedToolIds.add(entry.toolId);
        }
      }
      if (matchingToolIds.size > 0) {
        matchingCategorySlugs.add(category.slug);
        filteredCategories.push({
          ...category,
          tools: category.tools.filter((t) => matchingToolIds.has(t.id)),
        });
      }
    }

    return {
      query,
      debouncedQuery,
      isSearching,
      matchingCategorySlugs,
      filteredCategories,
      matchesTool: (toolId) => matchedToolIds.has(toolId),
      highlight: (text) => {
        const lower = text.toLowerCase();
        const idx = lower.indexOf(normalizedQuery);
        if (idx === -1) return [{ text, match: false }];
        const segments: HighlightSegment[] = [];
        if (idx > 0) segments.push({ text: text.slice(0, idx), match: false });
        segments.push({ text: text.slice(idx, idx + normalizedQuery.length), match: true });
        if (idx + normalizedQuery.length < text.length) {
          segments.push({ text: text.slice(idx + normalizedQuery.length), match: false });
        }
        return segments;
      },
    };
  }, [categories, index, isSearching, normalizedQuery, query, debouncedQuery]);
}
