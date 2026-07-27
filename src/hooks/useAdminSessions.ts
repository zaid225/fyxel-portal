// Admin session-replay hooks (REC-01). List + per-session events for the rrweb player + delete.
import { useQuery, useMutation, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useAuth as useClerkAuth } from '@clerk/clerk-react';
import { api, ApiError } from '@/lib/api';

export interface SessionRow {
  id: string;
  session_id: string;
  user_id: string | null;
  chunk_count: number;
  event_count: number;
  started_at: string | null;
  last_at: string | null;
  created_at: string;
}
export interface SessionsResponse { rows: SessionRow[] }
export interface SessionEventsResponse { session_id: string; chunks: number; truncated?: boolean; events: unknown[] }

const noRetryOnAuth = (n: number, err: unknown) =>
  err instanceof ApiError && (err.status === 401 || err.status === 403) ? false : n < 1;

export function useSessions(): UseQueryResult<SessionsResponse, ApiError> {
  const { isSignedIn, getToken } = useClerkAuth();
  return useQuery<SessionsResponse, ApiError>({
    queryKey: ['admin-sessions'],
    enabled: !!isSignedIn,
    staleTime: 20_000,
    retry: noRetryOnAuth,
    queryFn: async ({ signal }) => {
      const token = await getToken();
      return api.get<SessionsResponse>('/api/admin/analytics/sessions', { token: token ?? undefined, signal });
    },
  });
}

export function useSessionEvents(sessionId: string | undefined): UseQueryResult<SessionEventsResponse, ApiError> {
  const { isSignedIn, getToken } = useClerkAuth();
  return useQuery<SessionEventsResponse, ApiError>({
    queryKey: ['admin-session-events', sessionId ?? ''],
    enabled: !!isSignedIn && !!sessionId,
    staleTime: 60_000,
    retry: noRetryOnAuth,
    queryFn: async ({ signal }) => {
      const token = await getToken();
      return api.get<SessionEventsResponse>(`/api/admin/analytics/sessions/${sessionId}/events`, { token: token ?? undefined, signal });
    },
  });
}

export interface DeleteSessionResult { success: boolean; session_id: string; deleted_chunks: number }

/** Purges a recording (R2 chunks + index row). Invalidates the list so the row disappears. */
export function useDeleteSession() {
  const { getToken } = useClerkAuth();
  const qc = useQueryClient();
  return useMutation<DeleteSessionResult, ApiError, string>({
    mutationFn: async (sessionId: string) => {
      const token = await getToken();
      return api.delete<DeleteSessionResult>(`/api/admin/analytics/sessions/${sessionId}`, { token: token ?? undefined });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-sessions'] }),
  });
}
