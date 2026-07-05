// useDrafts (T-130; PRD-08 §6.1 + §6.4).
//
// TanStack Query + Mutation wrappers around the `/api/drafts` CRUD. The
// backend route lives at `nexvert-backend/src/routes/drafts.ts` (T-106) and
// is owner-scoped (Clerk token required).
//
// Surface today:
//   - useDraftsList(opts) — paginated list query keyed by (limit, offset,
//     tool_slug?). Cache key is stable on the same params so React Router
//     navigation between /drafts and a tool runner doesn't refetch.
//   - useDeleteDraft() — soft-delete mutation; invalidates the list on
//     success so the row disappears from the table immediately.
//   - useDraftDetail(id) — one draft WITH its inline payloads; consumed by
//     the `?draftId=` restore path in <ToolDraftMount>.
//   - useSaveDraft() — create (POST) or update (PATCH when a draftId is
//     supplied). The backend POST is a plain insert — repeated creates make
//     duplicate rows — so the save UI passes the id from its previous save
//     and this hook PATCHes it; a PATCH whose draft vanished (deleted from
//     /drafts in another tab, or purged by the retention cron) falls back
//     to POST so "Save draft" never dead-ends on NOT_FOUND.
//
// Share-link generation is intentionally NOT included here: generate/revoke
// endpoints land with SHARING-01 (phase-2c universal share-link primitive).
// The drafts schema reserves the `share_token` / `share_expires_at` /
// `share_visibility` columns so today's UI can render read-only state.
//
// Auth: every call pulls a Clerk JWT via `useAuth().getToken()`. The
// `/drafts` route is mounted under `<ProtectedRoute />` so unauthenticated
// callers bounce to `/login?from=/drafts` before this hook ever fires;
// <ToolDraftMount> renders on public tool pages and gates on `isSignedIn`
// before invoking either mutation.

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
// Draft detail (GET /api/drafts/:id) — full row including inline payloads.
// ---------------------------------------------------------------------------

/** Full draft row as returned by GET /api/drafts/:id (and POST/PATCH). */
export interface DraftDetail extends DraftRow {
  user_id: string;
  input_inline: Record<string, unknown> | null;
  input_r2_key: string | null;
  output_inline: Record<string, unknown> | null;
  output_r2_key: string | null;
  plan_at_save: string | null;
  organization_id: string | null;
  deleted_at: string | null;
  metadata: Record<string, unknown> | null;
}

interface DraftDetailResponse {
  success: true;
  data: DraftDetail;
}

/**
 * Fetch one draft with its payloads. Pass `null` to disable (no `?draftId=`
 * in the URL, or the viewer is signed out — the endpoint 401s without a
 * token, so callers gate on `isSignedIn` via the `id` they pass).
 */
export function useDraftDetail(id: string | null): UseQueryResult<DraftDetail, ApiError> {
  const { getToken } = useClerkAuth();
  return useQuery<DraftDetail, ApiError>({
    queryKey: [...DRAFTS_QUERY_KEY, 'detail', id],
    enabled: id !== null && id.length > 0,
    queryFn: async ({ signal }) => {
      const token = await getToken();
      const res = await api.get<DraftDetailResponse>(`/api/drafts/${id}`, { token, signal });
      return res.data;
    },
    staleTime: 15_000,
    retry: (failureCount, error) =>
      error instanceof ApiError && (error.status === 401 || error.status === 403 || error.status === 404)
        ? false
        : failureCount < 1,
  });
}

// ---------------------------------------------------------------------------
// Save draft (POST /api/drafts, or PATCH /api/drafts/:id when updating).
// ---------------------------------------------------------------------------

export interface SaveDraftInput {
  /** Draft to update; omit/null to create a new one. */
  draftId?: string | null;
  tool_slug: string;
  title: string;
  input_inline?: Record<string, unknown>;
  output_inline?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

export function useSaveDraft() {
  const { getToken } = useClerkAuth();
  const queryClient = useQueryClient();
  return useMutation<DraftDetail, ApiError, SaveDraftInput>({
    mutationFn: async ({ draftId, tool_slug, title, input_inline, output_inline, metadata }) => {
      const token = await getToken();
      // Both backend schemas are .strict() — send only their allowed fields
      // (notably PATCH must NOT carry tool_slug).
      const createBody = {
        tool_slug,
        title,
        ...(input_inline !== undefined ? { input_inline } : {}),
        ...(output_inline !== undefined ? { output_inline } : {}),
        ...(metadata !== undefined ? { metadata } : {}),
      };
      if (draftId) {
        try {
          const res = await api.patch<DraftDetailResponse>(
            `/api/drafts/${draftId}`,
            {
              title,
              ...(input_inline !== undefined ? { input_inline } : {}),
              ...(output_inline !== undefined ? { output_inline } : {}),
              ...(metadata !== undefined ? { metadata } : {}),
            },
            { token },
          );
          return res.data;
        } catch (err) {
          // Draft deleted elsewhere (other tab, retention cron) → recreate.
          if (!(err instanceof ApiError && err.status === 404)) throw err;
        }
      }
      const res = await api.post<DraftDetailResponse>('/api/drafts', createBody, { token });
      return res.data;
    },
    onSuccess: () => {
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
