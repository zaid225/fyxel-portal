// Admin activity-log viewer hook (LOG-01). GET /api/admin/analytics/activity.
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useAuth as useClerkAuth } from '@clerk/clerk-react';
import { api, ApiError } from '@/lib/api';

export interface ActivityRow {
  id: string;
  user_id: string | null;
  event: string;
  tool_slug: string | null;
  path: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}
export interface ActivityResponse {
  window_days: number;
  rows: ActivityRow[];
  by_event: { event: string; count: number }[];
}

export function useActivityLog(days: number, event?: string, user?: string): UseQueryResult<ActivityResponse, ApiError> {
  const { isSignedIn, getToken } = useClerkAuth();
  return useQuery<ActivityResponse, ApiError>({
    queryKey: ['admin-activity', days, event ?? '', user ?? ''],
    enabled: !!isSignedIn,
    staleTime: 20_000,
    retry: (n, err) => (err instanceof ApiError && (err.status === 401 || err.status === 403) ? false : n < 1),
    queryFn: async ({ signal }) => {
      const token = await getToken();
      const qs = new URLSearchParams({ days: String(days) });
      if (event) qs.set('event', event);
      if (user) qs.set('user', user);
      return api.get<ActivityResponse>(`/api/admin/analytics/activity?${qs.toString()}`, { token: token ?? undefined, signal });
    },
  });
}
