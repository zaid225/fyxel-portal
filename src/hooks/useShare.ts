// useShare / useCreateShare — hooks for the SHARING-01 share-link primitive.
//
// Backend contract:
//   POST /api/shares                  → 201 { success, data: ShareRecord }
//   GET  /api/shares/:shortCode       → 200 { success, data: ShareRecord }
//
// Anonymous-friendly for both create + read (anonymous tools support
// shares; the resolver is fully public).

import { useMutation, useQuery, type UseQueryResult, type UseMutationResult } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';

export interface ShareRecord {
  short_code: string;
  tool_slug: string;
  title: string;
  summary: string | null;
  input_snapshot: unknown;
  output_snapshot: unknown;
  privacy_mode: 'link-public' | 'link-unlisted' | 'link-private';
  view_count: number;
  created_at: string;
  expires_at: string | null;
}

export interface CreateShareInput {
  tool_slug: string;
  title: string;
  summary?: string;
  input_snapshot?: Record<string, unknown>;
  output_snapshot?: Record<string, unknown>;
  privacy_mode?: ShareRecord['privacy_mode'];
  metadata?: Record<string, unknown>;
}

export function useCreateShare(): UseMutationResult<ShareRecord, ApiError, CreateShareInput> {
  return useMutation<ShareRecord, ApiError, CreateShareInput>({
    mutationFn: async (input) => {
      const res = await api.post<{ success: true; data: ShareRecord }>('/api/shares', input);
      return res.data;
    },
  });
}

export function useShare(shortCode: string | null | undefined): UseQueryResult<ShareRecord, ApiError> {
  return useQuery<ShareRecord, ApiError>({
    queryKey: ['share', shortCode],
    enabled: typeof shortCode === 'string' && shortCode.length > 0,
    queryFn: async () => {
      const res = await api.get<{ success: true; data: ShareRecord }>(
        `/api/shares/${encodeURIComponent(shortCode as string)}`,
      );
      return res.data;
    },
    // Share data is immutable once created (until revoked/expired) — no
    // need to refetch on focus or stale-while-revalidate.
    staleTime: 5 * 60 * 1000,
    retry: (failureCount, err) => {
      // 404 / 410 are terminal — don't retry. Other transient errors get one retry.
      const status = (err as ApiError | undefined)?.status;
      if (status === 404 || status === 410) return false;
      return failureCount < 1;
    },
  });
}
