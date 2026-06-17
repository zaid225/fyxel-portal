// useSessions (T-SEC-07).
//
// Data hooks for the multi-device sessions list rendered by
// `<SessionsList />` inside /settings/account?tab=sessions. The backend
// contract lives in PRD-15 §8.1–§8.3 (planning/002-batch-02-core-platform/
// prds/prd-15-password-recovery-and-sessions.md) and the cross-repo
// implementation lands in T-SEC-03..T-SEC-05 (nexvert-backend).
//
// Wire diagram:
//
//   GET    /api/me/sessions          → useSessions()                (list + refetchOnWindowFocus)
//   DELETE /api/me/sessions/:id      → useRevokeSession()           (per-row revoke)
//   DELETE /api/me/sessions          → useRevokeAllOtherSessions()  (revoke-all-others)
//
// Notes:
//   - Cache strategy per §8.5: 30 s staleTime; refetchOnWindowFocus: true
//     (sessions don't change often but freshness matters when the user
//     opens the page from another tab or returns from another device).
//   - Mutations invalidate the list query on success so the next render
//     reflects truth. Per-row optimism is handled in the COMPONENT (it
//     owns the in-flight Set) — keeping it out of the hook means the hook
//     stays a thin envelope and the same hook can power admin sessions
//     in PRD-11 by parametrising the base path in a future iteration.
//   - 401/403 short-circuits retry; the global retry behaviour in
//     usePermissions is the precedent we follow for any auth-gated query
//     (see src/hooks/usePermissions.ts comments).
//   - The sessions endpoint is auth-only (no public/anon path); callers
//     should mount this hook behind <ProtectedRoute> (which Account.tsx
//     already is, via its /settings/account route registration in App.tsx).
//
// IMPORTANT: this hook does NOT live in stores/ — sessions are server
// state, not client state. The auth store stays minimal (id/email/
// firstName/lastName mirror) per the T-32 / T-33 separation of concerns.

import { useCallback } from 'react';
import {
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { api, ApiError } from '@/lib/api';

// ----- Contract types (PRD-15 §8.1) -----

export interface SessionClientInfo {
  /** May be null when the upstream session activity lacks browser info. */
  browser: string | null;
  /** Clerk's session activity does NOT expose an OS field, so this is frequently null. */
  os: string | null;
  /** 'desktop' | 'mobile' | 'tablet' | 'unknown' — backend may emit other strings; FE treats unknown as desktop chrome. May be null. */
  device_type: string | null;
}

export interface SessionGeoInfo {
  country: string | null;
  city: string | null;
  /** sha256 of (daily-rotating salt || ip). Never raw IP. Display-only — opaque to FE. */
  approx_ip_hash: string;
}

export interface UserSession {
  id: string;
  is_current: boolean;
  /** 'active' is the only displayable state; backend may emit others for debugging. */
  status: string;
  /** ISO timestamps. */
  last_active_at: string;
  created_at: string;
  expire_at: string;
  client: SessionClientInfo;
  geo: SessionGeoInfo;
}

interface SessionsEnvelope {
  success: true;
  sessions: UserSession[];
}

interface RevokeAllEnvelope {
  success: true;
  /** Number of OTHER sessions revoked (excludes current). */
  count: number;
}

export const SESSIONS_QUERY_KEY = ['me', 'sessions'] as const;

/**
 * List all active sessions for the signed-in user.
 *
 * Behaviour:
 *  - Sorted current-first by the backend (§8.1).
 *  - 30 s staleTime + refetchOnWindowFocus: true (§8.5).
 *  - Disabled while Clerk is still loading or unauthenticated.
 *  - 401/403 do not retry (auth-gated endpoint, retries just amplify recovery noise).
 */
export function useSessions() {
  const { getAuthToken, isAuthenticated, clerkLoaded } = useAuth();

  return useQuery<UserSession[], ApiError>({
    queryKey: SESSIONS_QUERY_KEY,
    queryFn: async () => {
      const token = await getAuthToken();
      if (!token) throw new ApiError(401, 'UNAUTHORIZED', 'No Clerk token available');
      const res = await api.get<SessionsEnvelope>('/api/me/sessions', { token });
      return res.sessions;
    },
    enabled: clerkLoaded && isAuthenticated,
    staleTime: 30_000,
    gcTime: 5 * 60_000,
    refetchOnWindowFocus: true,
    retry: (failureCount, error) => {
      if (error.status === 401 || error.status === 403) return false;
      return failureCount < 1;
    },
  });
}

/**
 * Revoke a single session by id.
 *
 * The component owns optimistic UI (per-row spinner + provisional removal)
 * because the hook can't see the click-target row. On success we invalidate
 * the list query so any stale state (e.g. an OTHER session that just
 * silently expired) reconciles.
 *
 * Backend (§8.2) rejects revoking the CURRENT session with a 400; FE
 * already hides the [Revoke] button on the current row, but if a caller
 * somehow gets here with the current id the surfaced error code is
 * propagated unchanged so the component can show the spec'd toast.
 */
export function useRevokeSession() {
  const { getAuthToken } = useAuth();
  const queryClient = useQueryClient();

  return useMutation<void, ApiError, string>({
    mutationFn: async (sessionId) => {
      const token = await getAuthToken();
      if (!token) throw new ApiError(401, 'UNAUTHORIZED', 'No Clerk token available');
      await api.delete<void>(`/api/me/sessions/${sessionId}`, { token });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: SESSIONS_QUERY_KEY });
    },
  });
}

/**
 * Revoke ALL sessions other than the current one.
 *
 * Returns the count revoked so the toast can say "Signed out of N other
 * sessions." per the §8.4 success copy. Invalidates the list query on
 * success — the next refetch should return only the current session.
 */
export function useRevokeAllOtherSessions() {
  const { getAuthToken } = useAuth();
  const queryClient = useQueryClient();

  return useMutation<number, ApiError, void>({
    mutationFn: async () => {
      const token = await getAuthToken();
      if (!token) throw new ApiError(401, 'UNAUTHORIZED', 'No Clerk token available');
      const res = await api.delete<RevokeAllEnvelope>('/api/me/sessions', { token });
      return res.count;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: SESSIONS_QUERY_KEY });
    },
  });
}

/**
 * Helper: explicit-refresh callback for the "Try again" button on the
 * error state. Exposed as a hook so consumers don't duplicate the
 * `queryClient.invalidateQueries` shape across files.
 */
export function useRefetchSessions() {
  const queryClient = useQueryClient();
  return useCallback(() => {
    queryClient.invalidateQueries({ queryKey: SESSIONS_QUERY_KEY });
  }, [queryClient]);
}
