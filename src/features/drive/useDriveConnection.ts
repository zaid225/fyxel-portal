// Drive connection hooks (Google Drive Phase 1 — Connect).
//
// Surface:
//   useDriveConnection()  — TanStack Query around GET /api/drive/status.
//                           Unwraps the { success, data } envelope to a
//                           DriveStatus. staleTime keeps the settings card
//                           from refetching on every focus.
//   startDriveConnect()   — asks the backend for the Google consent URL, then
//                           navigates the top frame there.
//   useDriveDisconnect()  — useMutation around POST /api/drive/disconnect;
//                           invalidates the ['drive'] cache on success.
//
// ──────────────────────────────────────────────────────────────────────────
// Why startDriveConnect fetches a URL instead of letting the backend 302:
//
// The backend `/api/drive/connect/start` route is behind `clerkAuth`, which
// is BEARER-ONLY (nexvert-backend/src/middleware/auth.ts reads
// `Authorization: Bearer <token>` and calls verifyToken(); it does NOT read
// a Clerk session cookie). A full-page navigation cannot attach a bearer
// header, and a `fetch(redirect:'manual')` returns an *opaqueredirect* whose
// `Location` header is unreadable to JS (even same-origin). So the backend
// returns the Google consent URL as JSON (`{ success, data: { url } }`) and
// we navigate to it ourselves with `window.location.assign(data.url)`.
// ──────────────────────────────────────────────────────────────────────────

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@clerk/clerk-react';
import { api, ApiError } from '@/lib/api';

export interface DriveStatus {
  connected: boolean;
  accountEmail?: string;
  scopes?: string[];
  connectedAt?: string;
  status?: string;
}

interface StatusEnvelope {
  success: true;
  data: DriveStatus;
}

interface DisconnectEnvelope {
  success: true;
  data: { disconnected: boolean };
}

/** Root cache key for every Drive query — invalidate `['drive']` to refetch all. */
export const DRIVE_KEY = ['drive'] as const;
export const DRIVE_STATUS_KEY = ['drive', 'status'] as const;

interface ConnectStartEnvelope {
  success: true;
  data: { url: string };
}

export function useDriveConnection() {
  const { getToken } = useAuth();
  return useQuery<DriveStatus, ApiError>({
    queryKey: DRIVE_STATUS_KEY,
    queryFn: async ({ signal }) => {
      const token = await getToken();
      const res = await api.get<StatusEnvelope>('/api/drive/status', {
        token: token ?? undefined,
        signal,
      });
      return res.data;
    },
    staleTime: 30_000,
    // Mirror the repo's 401/403 policy (usePermissions / useEmailPreferences):
    // a 401 is already surfaced as session.expired by lib/api.ts — never retry it.
    retry: (failureCount, error) =>
      error.status === 401 || error.status === 403 ? false : failureCount < 1,
  });
}

/**
 * Asks the backend for the Google consent URL (bearer-authenticated), then
 * navigates the top frame to it. Resolves only if the request fails before
 * navigation (so callers can surface an error); on success the page is
 * already unloading. Throws a typed `ApiError` on 401/403/503/
 * DRIVE_NOT_CONFIGURED so the card can render localized copy.
 */
export async function startDriveConnect(token: string | null | undefined): Promise<void> {
  const res = await api.get<ConnectStartEnvelope>('/api/drive/connect/start', {
    token: token ?? undefined,
  });
  window.location.assign(res.data.url);
}

interface ScopeUpgradeEnvelope {
  success: true;
  data: { url: string; added: string[] };
}

/**
 * POST /api/drive/scope-upgrade → an incremental-consent Google authorize URL
 * for the requested `scopes`, plus the subset actually `added` (scopes the
 * grant didn't already cover). On success the caller navigates the top frame
 * to `data.url` (same rationale as `startDriveConnect` — a bearer-authed JSON
 * fetch, not a backend 302). Throws a typed `ApiError`; notably
 * `DRIVE_SCOPE_ALREADY_GRANTED` (409) when every requested scope is already
 * present — callers treat that as a no-op success.
 */
export function useDriveScopeUpgrade() {
  const { getToken } = useAuth();
  return useMutation<ScopeUpgradeEnvelope['data'], ApiError, string[]>({
    mutationFn: async (scopes) => {
      const token = await getToken();
      const res = await api.post<ScopeUpgradeEnvelope>(
        '/api/drive/scope-upgrade',
        { scopes },
        { token: token ?? undefined },
      );
      return res.data;
    },
  });
}

export function useDriveDisconnect() {
  const { getToken } = useAuth();
  const qc = useQueryClient();
  return useMutation<DisconnectEnvelope, ApiError, void>({
    mutationFn: async () => {
      const token = await getToken();
      return api.post<DisconnectEnvelope>(
        '/api/drive/disconnect',
        {},
        { token: token ?? undefined },
      );
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: DRIVE_KEY }),
  });
}
