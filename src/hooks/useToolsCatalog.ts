// useToolsCatalog (T-68).
//
// TanStack Query hook over `GET /api/tools` — the single source of truth
// for the sidebar's category list and the (future) public catalog UI.
//
// Contract (planning/sidebar-navigation-prd.md v2 §10.2 + backend
// nexvert-backend/src/routes/tools/index.ts):
//   - Endpoint:   /api/tools?includeComingSoon=true
//   - Response:   { success: true, categories: PublicCategory[] }
//   - Cache:      backend sets `Cache-Control: max-age=60`; client mirrors
//                 with `staleTime: 60_000` so re-mounts within the window
//                 hit cache without revalidation.
//   - Key:        ['tools', 'public-catalog'] — stable; CatalogPrefetcher
//                 uses the same key to warm the cache on app mount.
//
// Field shape mirrors the wire payload from the Drizzle select (snake_case
// for DB-mirrored fields). When PRD-04 §6.10 ships `metadata.alsoIn`
// duplication and the camelCase renorm, this type evolves in lockstep.
//
// `gcTime: 5 * 60_000` matches the sidebar PRD §10.2 cache window. No
// `refetchOnWindowFocus` — the catalog is essentially static; admin
// `is_active` toggles propagate within the 60s `staleTime` boundary, which
// matches the PRD's stated acceptable freshness window (PRD §2 goal 1 +
// §10.4).

import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { api } from '@/lib/api';

export interface PublicTool {
  id: string;
  slug: string;
  category_id: string;
  name: string;
  description_md: string | null;
  input_type: string;
  output_type: string;
  /** `'free'` or a paid plan key. Sidebar shows a `Pro` badge when not `'free'`. */
  plan_gate: string;
  metadata: Record<string, unknown> | null;
  sort_order: number;
  is_active: boolean;
}

export interface PublicCategory {
  id: string;
  slug: string;
  name: string;
  icon: string | null;
  description: string | null;
  sort_order: number;
  is_active: boolean;
  metadata: Record<string, unknown> | null;
  tools: PublicTool[];
}

export interface PublicCategoriesResponse {
  success: true;
  categories: PublicCategory[];
}

export const TOOLS_CATALOG_QUERY_KEY = ['tools', 'public-catalog'] as const;
export const TOOLS_CATALOG_PATH = '/api/tools?includeComingSoon=true';
export const TOOLS_CATALOG_STALE_TIME = 60_000;
const TOOLS_CATALOG_GC_TIME = 5 * 60_000;

/**
 * Shared fetcher used by both the hook and the CatalogPrefetcher so that
 * the prefetched payload is byte-identical to what the hook would resolve.
 */
export async function fetchToolsCatalog({
  signal,
}: { signal?: AbortSignal } = {}): Promise<PublicCategory[]> {
  const res = await api.get<PublicCategoriesResponse>(TOOLS_CATALOG_PATH, { signal });
  return res.categories;
}

export function useToolsCatalog(): UseQueryResult<PublicCategory[], Error> {
  return useQuery({
    queryKey: TOOLS_CATALOG_QUERY_KEY,
    queryFn: ({ signal }) => fetchToolsCatalog({ signal }),
    staleTime: TOOLS_CATALOG_STALE_TIME,
    gcTime: TOOLS_CATALOG_GC_TIME,
    refetchOnWindowFocus: false,
  });
}
