// Accept-invitation hooks (AUTH-INIT-10).
//
// Drives the two-mode POST /api/invitations/accept endpoint:
//
//   useInvitationProbe(params)  — TanStack Query around the PRE-AUTH probe.
//     Sends { invitation_code, email } with NO Authorization header. The
//     backend returns a `next` directive ('register' | 'login') telling the
//     FE whether the invitee needs to sign up or sign in before claiming,
//     plus a best-effort org preview ({ organization_name, slug }).
//
//   useClaimInvitation()        — useMutation around the AUTHENTICATED claim.
//     Sends the SAME body WITH the Clerk bearer token. The backend matches
//     the session email against the invitation email and inserts the
//     membership. Returns { joined: true, organization_id, role, ... }.
//
// Both paths hit the same route; the only difference is whether the bearer
// token is attached. The page decides which to run based on Clerk auth
// state (see pages/accept-invitation).
//
// Error mapping: the backend returns distinct HTTP statuses we surface to
// the page via ApiError.status — 404 (not found), 409 (already accepted /
// revoked), 410 (expired), 403 (session email mismatch). The page renders a
// precise surface per status; see resolveInvitationError() below.

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@clerk/clerk-react';
import { api, ApiError } from '@/lib/api';

/** Parsed, validated invitation params lifted from the query string. */
export interface InvitationParams {
  invitationCode: string;
  email: string;
}

/** Pre-auth probe response payload (unwrapped from the { success, data } envelope). */
export interface InvitationProbe {
  next: 'register' | 'login';
  invitation_code: string;
  email: string;
  organization_id: string;
  organization_name: string | null;
  organization_slug: string | null;
}

/** Authenticated-claim response payload (unwrapped). */
export interface InvitationClaim {
  joined: true;
  already_member: boolean;
  organization_id: string;
  role: 'owner' | 'admin' | 'member';
  invitation_id: string;
}

interface ProbeEnvelope {
  success: true;
  data: InvitationProbe;
}

interface ClaimEnvelope {
  success: true;
  data: InvitationClaim;
}

/** Root cache key for invitation queries. */
export const INVITATION_KEY = ['invitation'] as const;

const ACCEPT_PATH = '/api/invitations/accept';

/**
 * Map an ApiError from the accept endpoint to a stable, FE-renderable error
 * kind. Drives which `invitations.errors.*` copy block the page shows.
 *
 * The endpoint uses HTTP status as the primary signal (404/409/410/403);
 * the error `code` is a secondary cross-check (INVITATION_EXPIRED for 410).
 */
export type InvitationErrorKind =
  | 'not_found' // 404 — code+email don't match a pending invitation
  | 'conflict' // 409 — already accepted or revoked
  | 'expired' // 410 — past expires_at
  | 'forbidden' // 403 — signed-in email ≠ invitation email
  | 'generic'; // network / 5xx / anything else

export function resolveInvitationError(error: unknown): InvitationErrorKind {
  if (!(error instanceof ApiError)) return 'generic';
  // Prefer the explicit code where the backend sets one; fall back to status.
  if (error.code === 'INVITATION_EXPIRED' || error.status === 410) return 'expired';
  switch (error.status) {
    case 404:
      return 'not_found';
    case 409:
      return 'conflict';
    case 403:
      return 'forbidden';
    default:
      return 'generic';
  }
}

/**
 * Pre-auth probe. Enabled only when params are present AND the caller is not
 * yet authenticated (the page passes `enabled` based on Clerk state — the
 * authenticated path uses useClaimInvitation instead).
 *
 * No bearer token is attached, so the backend takes the pre-auth branch and
 * returns the `next` directive rather than attempting the claim.
 */
export function useInvitationProbe(params: InvitationParams | null, enabled: boolean) {
  return useQuery<InvitationProbe, ApiError>({
    queryKey: [...INVITATION_KEY, 'probe', params?.invitationCode, params?.email],
    enabled: enabled && params !== null,
    queryFn: async ({ signal }) => {
      // `enabled` guards null, but TS can't see that — assert via the guard.
      if (!params) throw new ApiError(0, 'MISSING_PARAMS', 'Missing invitation params');
      const res = await api.post<ProbeEnvelope>(
        ACCEPT_PATH,
        { invitation_code: params.invitationCode, email: params.email },
        { signal },
      );
      return res.data;
    },
    // Terminal invitation states (404/409/410) and the 403 mismatch are not
    // transient — never retry them. Mirrors the repo's 401/403 policy.
    retry: (failureCount, error) => {
      if ([403, 404, 409, 410].includes(error.status)) return false;
      return failureCount < 1;
    },
    staleTime: 30_000,
  });
}

/**
 * Authenticated claim. The page fires this once Clerk reports a signed-in
 * session whose email matches the invitation; it attaches the bearer token
 * so the backend takes the claim branch.
 */
export function useClaimInvitation() {
  const { getToken } = useAuth();
  const qc = useQueryClient();
  return useMutation<InvitationClaim, ApiError, InvitationParams>({
    mutationFn: async (params) => {
      const token = await getToken();
      const res = await api.post<ClaimEnvelope>(
        ACCEPT_PATH,
        { invitation_code: params.invitationCode, email: params.email },
        { token: token ?? undefined },
      );
      return res.data;
    },
    // Joining changes org membership; drop any cached invitation/me state so
    // downstream surfaces refetch fresh membership.
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: INVITATION_KEY });
    },
  });
}
