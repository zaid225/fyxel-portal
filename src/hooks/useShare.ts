// useShare / useCreateShare / useMyShares / useRevokeShare — hooks for the
// SHARING-01 share-link primitive + the owner-management slice.
//
// Backend contract:
//   POST /api/shares                  → 201 { success, data: ShareRecord }     (anon-friendly)
//   GET  /api/shares/:shortCode       → 200 { success, data: ShareRecord }     (anon-friendly)
//   POST /api/shares/:shortCode/revoke→ 200 { success, data: ShareRecord }     (clerkAuth)
//   GET  /api/me/shares               → 200 { success, data: MyShareRow[],
//                                              pagination: { limit, offset, count } } (clerkAuth)
//
// Create + read are anonymous-friendly (the resolver is fully public). The
// owner surfaces (my-shares list + revoke) REQUIRE a Clerk token — mirrored on
// the useMyReports pattern: read the token via Clerk `getToken()` and forward
// it through the api client; short-circuit retries on 401/403.

import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryResult,
  type UseMutationResult,
} from '@tanstack/react-query';
import { useAuth as useClerkAuth } from '@clerk/clerk-react';
import { api, ApiError } from '@/lib/api';

export interface ShareRecord {
  short_code: string;
  tool_slug: string;
  title: string;
  summary: string | null;
  input_snapshot: unknown;
  output_snapshot: unknown;
  privacy_mode: 'link-public' | 'link-unlisted' | 'link-private';
  view_count: number;
  created_at: string;
  expires_at: string | null;
}

export interface CreateShareInput {
  tool_slug: string;
  title: string;
  summary?: string;
  input_snapshot?: Record<string, unknown>;
  output_snapshot?: Record<string, unknown>;
  privacy_mode?: ShareRecord['privacy_mode'];
  metadata?: Record<string, unknown>;
}

export function useCreateShare(): UseMutationResult<ShareRecord, ApiError, CreateShareInput> {
  return useMutation<ShareRecord, ApiError, CreateShareInput>({
    mutationFn: async (input) => {
      const res = await api.post<{ success: true; data: ShareRecord }>('/api/shares', input);
      return res.data;
    },
  });
}

export function useShare(shortCode: string | null | undefined): UseQueryResult<ShareRecord, ApiError> {
  return useQuery<ShareRecord, ApiError>({
    queryKey: ['share', shortCode],
    enabled: typeof shortCode === 'string' && shortCode.length > 0,
    queryFn: async () => {
      const res = await api.get<{ success: true; data: ShareRecord }>(
        `/api/shares/${encodeURIComponent(shortCode as string)}`,
      );
      return res.data;
    },
    // Share data is immutable once created (until revoked/expired) — no
    // need to refetch on focus or stale-while-revalidate.
    staleTime: 5 * 60 * 1000,
    retry: (failureCount, err) => {
      // 404 / 410 are terminal — don't retry. Other transient errors get one retry.
      const status = (err as ApiError | undefined)?.status;
      if (status === 404 || status === 410) return false;
      return failureCount < 1;
    },
  });
}

// ──────────────────────────────────────────────────────────────────────────
// Owner-management: my-shares list + revoke
// ──────────────────────────────────────────────────────────────────────────

/**
 * Richer owner-only row shape returned by GET /api/me/shares. Adds
 * `last_viewed_at` + `revoked_at` (owner telemetry) over the public
 * `ShareRecord` and OMITS the snapshot blobs (the list never needs them).
 * Mirror of the projection in nexvert-backend/src/routes/me/shares.ts —
 * adding a column there requires updating this interface in the same PR.
 */
export interface MyShareRow {
  short_code: string;
  tool_slug: string;
  title: string;
  summary: string | null;
  privacy_mode: ShareRecord['privacy_mode'];
  view_count: number;
  last_viewed_at: string | null;
  created_at: string;
  expires_at: string | null;
  revoked_at: string | null;
}

/**
 * Pagination envelope returned by GET /api/me/shares. The backend emits
 * offset-based `{ limit, offset, count }` (count = rows in THIS page) — it
 * does NOT send `total` or `hasMore`. We derive `hasMore` FE-side as
 * `count === limit` (a full page implies there may be more). This is the
 * standard offset-pagination heuristic and matches the backend's bounded
 * projection (no COUNT(*) on the hot path).
 */
export interface MySharesPagination {
  limit: number;
  offset: number;
  count: number;
}

export interface MySharesResponse {
  success: true;
  data: MyShareRow[];
  pagination: MySharesPagination;
}

export interface MySharesQuery {
  limit?: number;
  offset?: number;
}

export const MY_SHARES_QUERY_KEY = ['my-shares'] as const;

/** Derived lifecycle status for a row — revoked wins over expired wins over
 *  active. Pure so the page + tests can share one source of truth. */
export type ShareStatus = 'active' | 'revoked' | 'expired';

export function deriveShareStatus(
  row: Pick<MyShareRow, 'revoked_at' | 'expires_at'>,
  now: Date = new Date(),
): ShareStatus {
  if (row.revoked_at !== null) return 'revoked';
  if (row.expires_at !== null && new Date(row.expires_at) <= now) return 'expired';
  return 'active';
}

/** Whether a full page came back — implies there may be a next page. */
export function hasMoreShares(pagination: MySharesPagination | undefined): boolean {
  if (!pagination) return false;
  return pagination.count === pagination.limit;
}

function buildMySharesQueryString(q: MySharesQuery): string {
  const params = new URLSearchParams();
  if (q.limit !== undefined) params.set('limit', String(q.limit));
  if (q.offset !== undefined) params.set('offset', String(q.offset));
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

/**
 * Paginated list of the signed-in user's own shares (GET /api/me/shares).
 * Skips the query entirely when anonymous (no token → backend 401). Mirrors
 * the useMyReports auth + retry posture: forward the Clerk token, never retry
 * a 401/403.
 */
export function useMyShares(
  query: MySharesQuery = {},
): UseQueryResult<MySharesResponse, ApiError> {
  const { isSignedIn, getToken } = useClerkAuth();
  return useQuery<MySharesResponse, ApiError>({
    queryKey: [...MY_SHARES_QUERY_KEY, query],
    enabled: !!isSignedIn,
    queryFn: async ({ signal }) => {
      const token = await getToken();
      return api.get<MySharesResponse>(
        `/api/me/shares${buildMySharesQueryString(query)}`,
        { token, signal },
      );
    },
    staleTime: 30_000,
    retry: (failureCount, error) =>
      error instanceof ApiError && (error.status === 401 || error.status === 403)
        ? false
        : failureCount < 1,
  });
}

export interface RevokeShareInput {
  shortCode: string;
  /** Optional free-text reason (≤280 chars), persisted server-side. */
  reason?: string;
}

/**
 * Revoke a share the caller owns (POST /api/shares/:shortCode/revoke). On
 * success, invalidates BOTH the my-shares list (so the row flips to "revoked")
 * and the public `useShare(code)` cache (so an open viewer tab re-resolves to
 * the 410 state). The mutation surfaces the canonical ApiError so the caller
 * can render `t('errors.<CODE>')`; 409 CONFLICT means "already revoked".
 */
export function useRevokeShare(): UseMutationResult<ShareRecord, ApiError, RevokeShareInput> {
  const { getToken } = useClerkAuth();
  const queryClient = useQueryClient();
  return useMutation<ShareRecord, ApiError, RevokeShareInput>({
    mutationFn: async ({ shortCode, reason }) => {
      const token = await getToken();
      const res = await api.post<{ success: true; data: ShareRecord }>(
        `/api/shares/${encodeURIComponent(shortCode)}/revoke`,
        reason ? { reason } : {},
        { token },
      );
      return res.data;
    },
    onSuccess: (_data, { shortCode }) => {
      void queryClient.invalidateQueries({ queryKey: MY_SHARES_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: ['share', shortCode] });
    },
  });
}
