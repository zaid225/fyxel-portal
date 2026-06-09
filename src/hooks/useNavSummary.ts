// useNavSummary — polled HeaderBell + sidebar badge counts (T-278).
//
// Polling interval is intentionally generous (60s) — these counts drive
// passive badge UI, not realtime alerts. CLAUDE.md hard-forbids Supabase
// realtime; the platform alternative is exactly this kind of cheap poll.
//
// Caller contract:
//   - Only fires when isSignedIn === true. Anonymous viewers get a stable
//     `null` data shape so the bell renders the empty state.
//   - The query is staleTime'd to 30s so two components subscribing on the
//     same page share one fetch.

import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useAuth as useClerkAuth } from '@clerk/clerk-react';
import { api, ApiError } from '@/lib/api';

export interface NavSummary {
  open_user_reports: number;
  pending_invitations: number;
  total_badge_count: number;
}

export const NAV_SUMMARY_POLL_MS = 60_000;

export function useNavSummary(): UseQueryResult<NavSummary, ApiError> {
  const { isSignedIn, isLoaded, getToken } = useClerkAuth();
  return useQuery<NavSummary, ApiError>({
    queryKey: ['me', 'nav-summary'],
    enabled: isLoaded && isSignedIn === true,
    queryFn: async () => {
      // `/api/me/nav-summary` is auth-gated (clerkAuth middleware). Without a
      // Bearer token the backend returns 401, which the global api.ts layer
      // turns into a `session.expired` event → spurious "session expired"
      // sign-out on every poll. Attach the Clerk token like usePermissions.
      const token = await getToken();
      if (!token) throw new ApiError(401, 'UNAUTHORIZED', 'No Clerk token available');
      const res = await api.get<{ success: true; data: NavSummary }>('/api/me/nav-summary', { token });
      return res.data;
    },
    staleTime: 30_000,
    refetchInterval: NAV_SUMMARY_POLL_MS,
    refetchOnWindowFocus: true,
    retry: (failureCount, err) => {
      // 401 means session expired — don't keep retrying; the auth listener
      // will handle the redirect. Other errors get one retry.
      const status = (err as ApiError | undefined)?.status;
      if (status === 401) return false;
      return failureCount < 1;
    },
  });
}
