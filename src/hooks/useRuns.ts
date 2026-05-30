// useRuns (T-131; PRD-08 §6.2 + §6.5).
//
// TanStack Query wrapper around `GET /api/runs/mine` (backend route at
// `nexvert-backend/src/routes/runs.ts`, mounted at `/api/runs` in
// `index.ts:148`, owner-scoped via Clerk JWT).
//
// Surface today:
//   - useRunsList(opts) — paginated list query keyed by every filter input.
//     Sends `tool_slug`, `status`, `since`, `until`, `limit`, `offset`
//     query params matching the backend Zod schema (`runs.ts:37-74`).
//   - useRunDetail(id) — single-row detail; reserved for the row-click side
//     sheet (PRD-08 §6.6) but not wired into the list page yet.
//
// Writes (re-run / download / delete) are intentionally NOT in this hook:
//   - DELETE `/api/runs/:id` is not exposed by the backend yet (PRD-08 §6.5
//     declares it but `routes/runs.ts` only mounts GET endpoints today).
//   - Output downloads require an R2-presigned URL surface that lands when
//     the runner SDK ships (Batch 04 / PRD-12). The list response carries
//     enough metadata (`output_expires_at`, `status`) to render the expired
//     state correctly per the T-131 acceptance criterion.
//   - "Re-run" is a route navigation (`/tools/:category/:slug?fromRun=…`)
//     not an API call; the runner page consumes the query param.
//
// Auth: every call pulls a Clerk JWT via `useAuth().getToken()`. The
// `/history` route is mounted under `<ProtectedRoute />` so unauthenticated
// callers bounce to `/login?from=/history` before this hook ever fires.

import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useAuth as useClerkAuth } from '@clerk/clerk-react';
import { api, ApiError } from '@/lib/api';

/** Mirrors `tool_run_status` pgEnum in `nexvert-backend/src/db/schema.ts:184`. */
export type RunStatus = 'pending' | 'running' | 'succeeded' | 'failed' | 'expired';

export const RUN_STATUSES: ReadonlyArray<RunStatus> = [
  'pending',
  'running',
  'succeeded',
  'failed',
  'expired',
];

/**
 * Row shape returned by `GET /api/runs/mine`. Tracks the SELECT projection
 * in `nexvert-backend/src/routes/runs.ts:80-92` 1:1. Detail (`GET /:id`)
 * returns the full schema row; the list omits payloads to keep responses
 * small (the page never needs `input_payload` / `output_payload`).
 */
export interface RunRow {
  id: string;
  tool_id: string;
  status: RunStatus;
  error_code: string | null;
  error_message: string | null;
  byte_size_input: number | null;
  byte_size_output: number | null;
  duration_ms: number | null;
  started_at: string | null;
  completed_at: string | null;
  output_expires_at: string | null;
  created_at: string;
}

export interface RunsListResponse {
  success: true;
  data: RunRow[];
  pagination: { limit: number; offset: number; total: number };
}

export interface UseRunsListParams {
  limit?: number;
  offset?: number;
  toolSlug?: string;
  status?: RunStatus;
  /** ISO date (yyyy-mm-dd or full ISO). Backend parses via `new Date(value)`. */
  since?: string;
  /** ISO date (yyyy-mm-dd or full ISO). */
  until?: string;
}

export const RUNS_QUERY_KEY = ['runs'] as const;

function buildPath({ limit, offset, toolSlug, status, since, until }: UseRunsListParams): string {
  const qs = new URLSearchParams();
  if (limit !== undefined) qs.set('limit', String(limit));
  if (offset !== undefined) qs.set('offset', String(offset));
  if (toolSlug) qs.set('tool_slug', toolSlug);
  if (status) qs.set('status', status);
  if (since) qs.set('since', since);
  if (until) qs.set('until', until);
  const suffix = qs.toString();
  return `/api/runs/mine${suffix ? `?${suffix}` : ''}`;
}

export function useRunsList(params: UseRunsListParams = {}): UseQueryResult<RunsListResponse, ApiError> {
  const { getToken } = useClerkAuth();
  const { limit = 20, offset = 0, toolSlug, status, since, until } = params;
  return useQuery<RunsListResponse, ApiError>({
    queryKey: [
      ...RUNS_QUERY_KEY,
      'list',
      {
        limit,
        offset,
        toolSlug: toolSlug ?? null,
        status: status ?? null,
        since: since ?? null,
        until: until ?? null,
      },
    ],
    queryFn: async ({ signal }) => {
      const token = await getToken();
      return api.get<RunsListResponse>(buildPath({ limit, offset, toolSlug, status, since, until }), {
        token,
        signal,
      });
    },
    // Runs are append-only history — they don't change once written.
    // A short staleTime keeps recent runs visible without thrashing the API
    // when the user paginates back and forth (matches the drafts page).
    staleTime: 15_000,
    // Mirrors useDrafts: protected endpoint, never retry on 401/403 — the
    // global SessionExpiryListener owns recovery (api.ts §T-AUTH-10 audit).
    retry: (failureCount, error) =>
      error instanceof ApiError && (error.status === 401 || error.status === 403) ? false : failureCount < 1,
  });
}

/**
 * Single-run detail. Not wired into the list page yet; reserved for the
 * row-click side sheet (PRD-08 §6.6) and re-run input restoration. The
 * row shape is wider than {@link RunRow} (includes input/output payloads)
 * so this returns `unknown` until a consumer pins the contract.
 */
export interface RunDetailResponse {
  success: true;
  data: RunRow & {
    input_payload: unknown;
    output_payload: unknown;
    input_r2_key: string | null;
    output_r2_key: string | null;
    metadata: Record<string, unknown> | null;
  };
}

export function useRunDetail(id: string | null): UseQueryResult<RunDetailResponse, ApiError> {
  const { getToken } = useClerkAuth();
  return useQuery<RunDetailResponse, ApiError>({
    queryKey: [...RUNS_QUERY_KEY, 'detail', id ?? null],
    enabled: typeof id === 'string' && id.length > 0,
    queryFn: async ({ signal }) => {
      const token = await getToken();
      return api.get<RunDetailResponse>(`/api/runs/${id}`, { token, signal });
    },
    staleTime: 60_000,
    retry: (failureCount, error) =>
      error instanceof ApiError && (error.status === 401 || error.status === 403 || error.status === 404)
        ? false
        : failureCount < 1,
  });
}

/**
 * Reserved for the day backend ships `DELETE /api/runs/:id` (PRD-08 §6.5).
 * Today the surface is documented but not mounted — the hook is exported
 * so the consumer page can wire the CTA in a zero-rewrite follow-up.
 */
export function useDeleteRun() {
  const { getToken } = useClerkAuth();
  const queryClient = useQueryClient();
  return useMutation<void, ApiError, string>({
    mutationFn: async (id: string) => {
      const token = await getToken();
      await api.delete<void>(`/api/runs/${id}`, { token });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: RUNS_QUERY_KEY });
    },
  });
}

// ---------------------------------------------------------------------------
// Helpers consumed by the /history page.
// ---------------------------------------------------------------------------

/** Format byte count for the table size column. Null → em-dash. */
export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes <= 0) return '—';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i += 1;
  }
  return `${value < 10 && i > 0 ? value.toFixed(1) : Math.round(value)} ${units[i]}`;
}

/** Format milliseconds → "1.2s" / "350ms" / "1m 12s". Null → em-dash. */
export function formatDuration(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return '—';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)}s`;
  const minutes = Math.floor(seconds / 60);
  const remSeconds = Math.round(seconds - minutes * 60);
  return `${minutes}m ${remSeconds}s`;
}

/** Same shape as the drafts page — kept inline pending a second consumer. */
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

/** True if `output_expires_at` is set and already in the past. */
export function isOutputExpired(row: Pick<RunRow, 'output_expires_at'>): boolean {
  if (!row.output_expires_at) return false;
  const t = new Date(row.output_expires_at).getTime();
  return Number.isFinite(t) && t < Date.now();
}
