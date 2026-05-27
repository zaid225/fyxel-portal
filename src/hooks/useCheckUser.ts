// useCheckUser (T-32).
//
// Adapted from sketch-portal/src/hooks/useCheckUser.ts. Lightweight check
// for "does this Clerk user have a row in our DB?" — used by the SSO
// callback / post-signup screens to know when the Clerk webhook (T-22)
// has finished provisioning the user.
//
// Pings the same /api/me endpoint as usePermissions; returns a normalized
// {exists, user} shape.

import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { api, ApiError } from '@/lib/api';
import type { MeResponse } from '@/hooks/usePermissions';

interface CheckUserResponse {
  exists: boolean;
  user?: MeResponse['user'];
}

export function useCheckUser(clerkUserId: string | undefined) {
  const { getAuthToken } = useAuth();

  return useQuery<CheckUserResponse, ApiError>({
    queryKey: ['check-user', clerkUserId],
    queryFn: async () => {
      const token = await getAuthToken();
      if (!token) return { exists: false };

      try {
        const me = await api.get<MeResponse>('/api/me', { token });
        return { exists: true, user: me.user };
      } catch (err) {
        if (err instanceof ApiError && (err.status === 401 || err.status === 404)) {
          return { exists: false };
        }
        throw err;
      }
    },
    enabled: !!clerkUserId,
    // Don't retry 401/404 — the user simply isn't provisioned yet.
    retry: (failureCount, err) => {
      if (err instanceof ApiError && (err.status === 401 || err.status === 404)) return false;
      return failureCount < 1;
    },
    // No caching — this is a freshness probe.
    staleTime: 0,
    gcTime: 0,
  });
}
