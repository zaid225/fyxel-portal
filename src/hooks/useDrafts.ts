// useDrafts (T-130; PRD-08 §6.1 + §6.4).
//
// TanStack Query + Mutation wrappers around `GET /api/drafts` and
// `DELETE /api/drafts/:id`. The backend route lives at
// `nexvert-backend/src/routes/drafts.ts` (T-106) and is owner-scoped
// (Clerk token required).
//
// Surface today:
//   - useDraftsList(opts) — paginated list query keyed by (limit, offset,
//     tool_slug?). Cache key is stable on the same params so React Router
//     navigation between /drafts and a tool runner doesn't refetch.
//   - useDeleteDraft() — soft-delete mutation; invalidates the list on
//     success so the row disappears from the table immediately.
//
// Restore + share-link generation are intentionally NOT included here:
//   - "Restore" is a route navigation (`/tools/:category/:slug?draftId=…`)
//     not an API call; the runner page (Batch 04 / PRD-12) consumes the
//     query param.
//   - Share-link generate/revoke endpoints land with SHARING-01 (phase-2c
//     universal share-link primitive). The drafts schema reserves the
//     `share_token` / `share_expires_at` / `share_visibility` columns so
//     today's UI can render read-only state (copy link if present) without
//     a backend round-trip.
//
// Auth: every call pulls a Clerk JWT via `useAuth().getToken()`. The
// `/drafts` route is mounted under `<ProtectedRoute />` so unauthenticated
// callers bounce to `/login?from=/drafts` before this hook ever fires.

import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useAuth as useClerkAuth } from '@clerk/clerk-react';
import { api, ApiError } from '@/lib/api';

export type ShareVisibility = 'private' | 'unlisted' | 'public';

export interface DraftRow {
  id: string;
  tool_id: string;
  title: string;
  byte_size_input: number;
  byte_size_output: number;
  share_token: string | null;
  share_expires_at: string | null;
  share_visibility: ShareVisibility | null;
  created_at: string;
  updated_at: string;
}

export interface DraftsListResponse {
  success: true;
  data: DraftRow[];
  pagination: { limit: number; offset: number; total: number };
}

export interface UseDraftsListParams {
  limit?: number;
  offset?: number;
  toolSlug?: string;
}

export const DRAFTS_QUERY_KEY = ['drafts'] as const;

function buildPath({ limit, offset, toolSlug }: UseDraftsListParams): string {
  const qs = new URLSearchParams();
  if (limit !== undefined) qs.set('limit', String(limit));
  if (offset !== undefined) qs.set('offset', String(offset));
  if (toolSlug) qs.set('tool_slug', toolSlug);
  const suffix = qs.toString();
  return `/api/drafts${suffix ? `?${suffix}` : ''}`;
}

export function useDraftsList(params: UseDraftsListParams = {}): UseQueryResult<DraftsListResponse, ApiError> {
  const { getToken } = useClerkAuth();
  const { limit = 20, offset = 0, toolSlug } = params;
  return useQuery<DraftsListResponse, ApiError>({
    queryKey: [...DRAFTS_QUERY_KEY, 'list', { limit, offset, toolSlug: toolSlug ?? null }],
    queryFn: async ({ signal }) => {
      const token = await getToken();
      return api.get<DraftsListResponse>(buildPath({ limit, offset, toolSlug }), { token, signal });
    },
    // Drafts are user-private and mutate via this hook's own delete mutation;
    // a short staleTime keeps the list responsive without thrashing the API.
    staleTime: 15_000,
    retry: (failureCount, error) =>
      error instanceof ApiError && (error.status === 401 || error.status === 403) ? false : failureCount < 1,
  });
}

export function useDeleteDraft() {
  const { getToken } = useClerkAuth();
  const queryClient = useQueryClient();
  return useMutation<void, ApiError, string>({
    mutationFn: async (id: string) => {
      const token = await getToken();
      await api.delete<void>(`/api/drafts/${id}`, { token });
    },
    onSuccess: () => {
      // Invalidate ALL list queries (any limit/offset/toolSlug combo).
      void queryClient.invalidateQueries({ queryKey: DRAFTS_QUERY_KEY });
    },
  });
}

// ---------------------------------------------------------------------------
// Helpers consumed by the /drafts page.
// ---------------------------------------------------------------------------

/** Format byte count for the table size column. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB'];
  let value = bytes;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i += 1;
  }
  return `${value < 10 && i > 0 ? value.toFixed(1) : Math.round(value)} ${units[i]}`;
}

/** Format an ISO timestamp into a human-readable relative + absolute label. */
export function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const now = Date.now();
  const diffMs = now - date.getTime();
  const minutes = Math.round(diffMs / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}
