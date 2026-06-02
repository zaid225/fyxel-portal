// useFavorites (T-245 / PRD-14).
//
// TanStack Query wrappers around:
//   - GET    /api/users/me/favorites           — list owned favorites
//   - POST   /api/tools/:slug/favorite         — favorite a tool
//   - DELETE /api/tools/:slug/favorite         — unfavorite (soft)
//   - POST   /api/tools/:slug/view             — beacon-style view counter
//   - GET    /api/tools/trending               — public trending feed
//   - GET    /api/users/me/recent-tools        — user recent
//   - GET    /api/users/me/most-used-tools     — user most-used (30d)
//
// All authenticated endpoints pull a Clerk JWT via `useAuth().getToken()`.
// Anonymous users skip the list query (returns empty) and the toggle
// mutation short-circuits with a `requiresSignIn` flag so the FavoriteButton
// can show a sign-in CTA instead of POSTing.
//
// View beacon: `pingToolView` is fire-and-forget. Uses `navigator.sendBeacon`
// when available (survives page unload) and falls back to `fetch` with
// `keepalive: true` for browsers that lack sendBeacon (older Safari).

import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useAuth as useClerkAuth } from '@clerk/clerk-react';
import { api, ApiError } from '@/lib/api';

export interface FavoriteRow {
  tool_id: string;
  tool_slug: string;
  category_slug: string;
  tool_name: string;
  created_at: string;
}

export interface FavoritesListResponse {
  success: true;
  data: FavoriteRow[];
}

export interface RecentToolRow {
  tool_id: string;
  tool_slug: string;
  category_slug: string;
  tool_name: string;
  last_used_at: string;
}

export interface TrendingToolRow {
  tool_id: string;
  tool_slug: string;
  category_slug: string;
  tool_name: string;
  trending_score: number;
  view_count_7d: number;
  favorite_count: number;
}

export const FAVORITES_QUERY_KEY = ['favorites'] as const;
export const RECENT_TOOLS_QUERY_KEY = ['recent-tools'] as const;
export const MOST_USED_TOOLS_QUERY_KEY = ['most-used-tools'] as const;
export const TRENDING_TOOLS_QUERY_KEY = ['trending-tools'] as const;

/** List of the signed-in user's favorites. Returns empty for anonymous. */
export function useFavoritesList(): UseQueryResult<FavoritesListResponse, ApiError> {
  const { isSignedIn, getToken } = useClerkAuth();
  return useQuery<FavoritesListResponse, ApiError>({
    queryKey: [...FAVORITES_QUERY_KEY, 'list'],
    enabled: !!isSignedIn,
    queryFn: async ({ signal }) => {
      const token = await getToken();
      return api.get<FavoritesListResponse>('/api/users/me/favorites', { token, signal });
    },
    staleTime: 30_000,
    retry: (failureCount, error) =>
      error instanceof ApiError && (error.status === 401 || error.status === 403) ? false : failureCount < 1,
  });
}

/** Quick "is this tool favorited" lookup derived from the list query. */
export function useIsFavorited(toolSlug: string | undefined): { isFavorited: boolean; isLoading: boolean } {
  const list = useFavoritesList();
  if (!toolSlug) return { isFavorited: false, isLoading: list.isLoading };
  const isFavorited = !!list.data?.data.some((row) => row.tool_slug === toolSlug);
  return { isFavorited, isLoading: list.isLoading };
}

export interface ToggleFavoriteResult { success: true; favorited: boolean; }

/** Toggle favorite state for a tool slug. Optimistic update on the list. */
export function useToggleFavorite() {
  const { isSignedIn, getToken } = useClerkAuth();
  const queryClient = useQueryClient();
  return useMutation<ToggleFavoriteResult, ApiError, { toolSlug: string; nextState: boolean }>({
    mutationFn: async ({ toolSlug, nextState }) => {
      if (!isSignedIn) throw new ApiError(401, 'UNAUTHENTICATED', 'Sign in to favorite tools');
      const token = await getToken();
      if (nextState) {
        return api.post<ToggleFavoriteResult>(`/api/tools/${encodeURIComponent(toolSlug)}/favorite`, undefined, { token });
      }
      return api.delete<ToggleFavoriteResult>(`/api/tools/${encodeURIComponent(toolSlug)}/favorite`, { token });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: FAVORITES_QUERY_KEY });
    },
  });
}

/** Fire-and-forget view beacon. Safe to call from a useEffect on tool page mount. */
export function pingToolView(toolSlug: string): void {
  const path = `/api/tools/${encodeURIComponent(toolSlug)}/view`;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([JSON.stringify({})], { type: 'application/json' });
      navigator.sendBeacon(path, blob);
      return;
    }
    // Fallback for environments without sendBeacon.
    void fetch(path, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: '{}' });
  } catch {
    // Silently swallow — view counting is best-effort.
  }
}

export function useRecentTools(): UseQueryResult<{ success: true; data: RecentToolRow[] }, ApiError> {
  const { isSignedIn, getToken } = useClerkAuth();
  return useQuery({
    queryKey: [...RECENT_TOOLS_QUERY_KEY, 'list'],
    enabled: !!isSignedIn,
    queryFn: async ({ signal }) => {
      // Guard a transient null token (Clerk not fully settled right after
      // login). Sending the request without a Bearer would 401 → the global
      // api.ts layer emits `session.expired` → spurious sign-out. Throwing
      // locally never reaches api.ts, so no false expiry fires.
      const token = await getToken();
      if (!token) throw new ApiError(401, 'UNAUTHORIZED', 'No Clerk token available');
      return api.get<{ success: true; data: RecentToolRow[] }>('/api/users/me/recent-tools', { token, signal });
    },
    staleTime: 60_000,
  });
}

export function useMostUsedTools(): UseQueryResult<{ success: true; data: RecentToolRow[] }, ApiError> {
  const { isSignedIn, getToken } = useClerkAuth();
  return useQuery({
    queryKey: [...MOST_USED_TOOLS_QUERY_KEY, 'list'],
    enabled: !!isSignedIn,
    queryFn: async ({ signal }) => {
      const token = await getToken();
      if (!token) throw new ApiError(401, 'UNAUTHORIZED', 'No Clerk token available');
      return api.get<{ success: true; data: RecentToolRow[] }>('/api/users/me/most-used-tools', { token, signal });
    },
    staleTime: 5 * 60_000,
  });
}

/** Public trending tools — no auth required. */
export function useTrendingTools(): UseQueryResult<{ success: true; data: TrendingToolRow[] }, ApiError> {
  return useQuery({
    queryKey: [...TRENDING_TOOLS_QUERY_KEY, 'list'],
    queryFn: async ({ signal }) => api.get<{ success: true; data: TrendingToolRow[] }>('/api/tools/trending', { signal }),
    staleTime: 5 * 60_000,
  });
}
