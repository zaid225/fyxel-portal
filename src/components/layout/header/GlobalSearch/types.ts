// Global tool search — shared view types.
//
// `SearchScope` is the category-scope dropdown value ('all' or a category id).
// `ResultGroup` is one category's slice of fuzzy results (capped + truncation
// flag). `EmptyStateSections` is the focused/no-query content.

import type { SearchableTool } from '@/lib/global-search-fuse';

/** 'all' searches every category; otherwise the selected category id. */
export type SearchScope = 'all' | string;

/** Results for one category, capped + flagged when truncated. */
export interface ResultGroup {
  categoryId: string;
  categorySlug: string;
  categoryName: string;
  categoryIcon: string | null;
  tools: SearchableTool[];
  totalCount: number;
  truncated: boolean;
}

/** Empty-state (no query) content. */
export interface EmptyStateSections {
  recent: SearchableTool[];
  featured: SearchableTool[];
  ai: SearchableTool[];
}
