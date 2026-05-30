// useMeProfile (PRD-10 §6.2 / §6.5–§6.7).
//
// TanStack Query wrappers around the already-shipped backend routes:
//   - GET   /api/me/profile  → the canonical profile shape (Clerk identity
//                              fields + Nexvert-DB bio/timezone/preferences).
//   - PATCH /api/me/profile  → partial update of { firstName, lastName, bio,
//                              timezone }; backend syncs name → Clerk, stores
//                              bio/timezone in the DB, and writes the audit
//                              row. Empty body is a documented no-op.
//
// Avatar is intentionally NOT here — it is mutated browser-direct via Clerk's
// `user.setProfileImage()` in AvatarEditor (same pattern as PasswordChangeForm's
// `user.updatePassword()`), so there is no backend image route to wrap.
//
// Auth: every call pulls a Clerk JWT via `useAuth().getToken()`. The
// /settings/profile route is mounted under <ProtectedRoute> so anonymous
// callers never reach this hook.

import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useAuth as useClerkAuth } from '@clerk/clerk-react';
import { api, ApiError } from '@/lib/api';
import { ME_QUERY_KEY } from '@/hooks/usePermissions';

// Mirrors backend `Profile` (services/users/profile.ts). `plan` is a
// forward-compat slot (null until PRD-07 subscriptions land).
export interface MeProfile {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  displayName: string | null;
  imageUrl: string | null;
  hasImage: boolean;
  bio: string | null;
  timezone: string;
  preferences: Record<string, unknown>;
  plan: null;
  internalRole: 'user' | 'support' | 'admin' | 'super_admin';
  joinedAt: string | null;
}

interface ProfileResponse {
  success: true;
  profile: MeProfile;
  requestId?: string;
}

/** PATCH body — every field optional; only changed fields are sent. */
export interface ProfilePatchBody {
  firstName?: string;
  /** `null` clears the last name. */
  lastName?: string | null;
  /** `null` clears the bio. */
  bio?: string | null;
  timezone?: string;
}

export const ME_PROFILE_QUERY_KEY = ['me', 'profile'] as const;

export function useMeProfile(): UseQueryResult<MeProfile, ApiError> {
  const { getToken } = useClerkAuth();
  return useQuery<MeProfile, ApiError>({
    queryKey: ME_PROFILE_QUERY_KEY,
    queryFn: async ({ signal }) => {
      const token = await getToken();
      const res = await api.get<ProfileResponse>('/api/me/profile', { token, signal });
      return res.profile;
    },
    // Profile is user-private and mutates only through this hook's own
    // mutation; a modest staleTime keeps the form seed fresh without thrash.
    staleTime: 30_000,
    // Canonical retry contract (lib/api.ts header): never retry 401/403 or the
    // session-expiry recovery double-fires.
    retry: (failureCount, error) =>
      error instanceof ApiError && (error.status === 401 || error.status === 403)
        ? false
        : failureCount < 1,
  });
}

export function useUpdateProfile() {
  const { getToken } = useClerkAuth();
  const queryClient = useQueryClient();
  return useMutation<MeProfile, ApiError, ProfilePatchBody>({
    mutationFn: async (body) => {
      const token = await getToken();
      const res = await api.patch<ProfileResponse>('/api/me/profile', body, { token });
      return res.profile;
    },
    onSuccess: (profile) => {
      // Seed the profile cache with the canonical post-write shape so the
      // form re-reads the server's truth (e.g. derived displayName) without
      // a second round-trip…
      queryClient.setQueryData(ME_PROFILE_QUERY_KEY, profile);
      // …and invalidate the whole ['me'] subtree so /api/me-backed surfaces
      // (permissions/identity mirror) refetch. The Clerk-backed topbar name
      // is refreshed separately via user.reload() in the caller, since it
      // reads useUser(), not /api/me (see CLAUDE.md "Auth read order").
      void queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY });
    },
  });
}
