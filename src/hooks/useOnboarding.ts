// useOnboarding (T-407 — signup → first value onboarding wizard).
//
// TanStack Query wrappers around the onboarding contract:
//   - GET   /api/me/onboarding  → { completed, step, useCase }
//   - PATCH /api/me/onboarding  → body { step?, useCase?, completed? }
//                                 → updated { completed, step, useCase }
//
// The wizard PATCHes `step` on each advance (+ `useCase` on step 2) and
// PATCHes `completed:true` on finish or skip. Once `completed:true` the
// gate never re-prompts (see OnboardingGate).
//
// Auth: every call pulls a Clerk JWT via `useAuth().getToken()`. The gate
// only mounts the query for signed-in users (`enabled: isSignedIn`), so
// anonymous visitors never hit this hook.
//
// Retry contract (lib/api.ts header): never retry 401/403 or the
// session-expiry recovery double-fires.

import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useAuth as useClerkAuth } from '@clerk/clerk-react';
import { api, ApiError } from '@/lib/api';

/** Canonical onboarding state mirrored from the backend (T-407 contract). */
export interface OnboardingState {
  completed: boolean;
  step: number;
  /** The use-case the user picked on step 2, or `null` until chosen. */
  useCase: string | null;
}

/**
 * PATCH body — every field optional; only changed fields are sent.
 * The backend returns the full updated `OnboardingState`.
 */
export interface OnboardingPatchBody {
  step?: number;
  useCase?: string;
  completed?: boolean;
}

// The backend envelope is `{ success: true, ...OnboardingState }` per the
// portal's inline-data convention (see api.ts header). We tolerate either
// the fields inlined on the envelope OR nested under `onboarding`, since the
// exact shape is being finalised backend-side — normalise to OnboardingState.
interface OnboardingEnvelope {
  success: true;
  completed?: boolean;
  step?: number;
  useCase?: string | null;
  onboarding?: OnboardingState;
  requestId?: string;
}

function normalize(res: OnboardingEnvelope): OnboardingState {
  const src = res.onboarding ?? res;
  return {
    completed: src.completed ?? false,
    step: typeof src.step === 'number' ? src.step : 0,
    useCase: src.useCase ?? null,
  };
}

export const ONBOARDING_QUERY_KEY = ['me', 'onboarding'] as const;

/**
 * Read the signed-in user's onboarding state. Gated on `isSignedIn` so the
 * query never fires for anonymous visitors (returns `undefined` data then).
 */
export function useOnboarding(): UseQueryResult<OnboardingState, ApiError> {
  const { isSignedIn, getToken } = useClerkAuth();
  return useQuery<OnboardingState, ApiError>({
    queryKey: ONBOARDING_QUERY_KEY,
    enabled: !!isSignedIn,
    queryFn: async ({ signal }) => {
      const token = await getToken();
      const res = await api.get<OnboardingEnvelope>('/api/me/onboarding', { token, signal });
      return normalize(res);
    },
    // Onboarding state mutates only through this hook's own mutation; a
    // modest staleTime avoids refetch thrash across route changes.
    staleTime: 60_000,
    retry: (failureCount, error) =>
      error instanceof ApiError && (error.status === 401 || error.status === 403)
        ? false
        : failureCount < 1,
  });
}

/**
 * Persist onboarding progress. Optimistically seeds the cache with the
 * server's canonical post-write shape so the wizard re-reads truth without a
 * second round-trip.
 */
export function useUpdateOnboarding() {
  const { getToken } = useClerkAuth();
  const queryClient = useQueryClient();
  return useMutation<OnboardingState, ApiError, OnboardingPatchBody>({
    mutationFn: async (body) => {
      const token = await getToken();
      const res = await api.patch<OnboardingEnvelope>('/api/me/onboarding', body, { token });
      return normalize(res);
    },
    onSuccess: (state) => {
      queryClient.setQueryData(ONBOARDING_QUERY_KEY, state);
    },
  });
}
