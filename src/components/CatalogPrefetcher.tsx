// CatalogPrefetcher (T-68).
//
// Warms the `['tools', 'public-catalog']` cache on app mount so the
// sidebar has data on first paint of any route (planning/sidebar-
// navigation-prd.md v2 §10.2 + §12.1 — "first paint <300ms p50 via
// prefetching").
//
// Renders nothing. Mount inside the React Query provider tree exactly
// once (App-level). Calling `prefetchQuery` is fire-and-forget: failures
// don't surface here — the sidebar's own `useToolsCatalog` hook will
// observe them when it subscribes and render the error state defined in
// the sidebar PRD §12.3.

import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  TOOLS_CATALOG_QUERY_KEY,
  TOOLS_CATALOG_STALE_TIME,
  fetchToolsCatalog,
} from '@/hooks/useToolsCatalog';

export function CatalogPrefetcher(): null {
  const queryClient = useQueryClient();

  useEffect(() => {
    void queryClient.prefetchQuery({
      queryKey: TOOLS_CATALOG_QUERY_KEY,
      queryFn: ({ signal }) => fetchToolsCatalog({ signal }),
      staleTime: TOOLS_CATALOG_STALE_TIME,
    });
  }, [queryClient]);

  return null;
}
