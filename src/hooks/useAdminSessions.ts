// Admin session-replay hooks (REC-01). List + per-session events for the rrweb player.
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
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
export interface SessionEventsResponse { session_id: string; chunks: number; events: unknown[] }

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
