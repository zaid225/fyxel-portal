// useConsentSync (T-402 — PRD-19 §5.2 + §5.3).
//
// Reconciles the browser-side consentStore with the authoritative backend
// state for SIGNED-IN users, and exposes a `withdraw` mutation that drives
// the per-category revoke buttons on /settings/privacy/consent.
//
// Contract (PRD-19 §5.2 fail-CLOSED):
//   - On sign-in, GET /api/me/consent is the authoritative read. We mirror
//     it into the store via `hydrateFromServer` so the banner/preferences
//     reflect server truth.
//   - If the GET 5xxs, we DO NOT widen consent — the store keeps its
//     privacy-default-deny / last-known state, so non-essential cookies stay
//     off. (No artificial widening here; the store never grants on error.)
//   - Anonymous users skip the network entirely — the store is the truth.
//
// Auth: pulls a Clerk JWT via `useAuth().getToken()`. Disabled when signed
// out, so anonymous visitors never hit the protected endpoint.

import { useCallback } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth as useClerkAuth } from '@clerk/clerk-react';
import { ApiError } from '@/lib/api';
import { getConsent, withdrawConsent, type ServerConsentCurrent } from '@/lib/consentApi';
import {
  useConsentStore,
  CONSENT_CATEGORIES,
  type ConsentCategory,
  type ConsentChoice,
} from '@/stores/consentStore';

export const CONSENT_QUERY_KEY = ['me', 'consent'] as const;

/** Map the server `current` map to the store's non-essential choice shape. */
function serverToChoice(current: ServerConsentCurrent): Partial<ConsentChoice> {
  return {
    analytics: current.analytics,
    marketing: current.marketing,
    ai_training: current.ai_training,
    sharing: current.sharing,
  };
}

/**
 * Drives consent reconciliation for signed-in users. Mount once (e.g. in the
 * ConsentManager at the app root). Safe to call when signed out — the query
 * is disabled and no network happens.
 */
export function useConsentSync() {
  const { isSignedIn, getToken } = useClerkAuth();
  const queryClient = useQueryClient();
  const hydrateFromServer = useConsentStore((s) => s.hydrateFromServer);

  const query = useQuery({
    queryKey: CONSENT_QUERY_KEY,
    enabled: Boolean(isSignedIn),
    // Consent is a decision input; don't aggressively refetch, but never
    // serve a widened state from cache — the store stays authoritative for
    // the privacy default.
    staleTime: 60_000,
    // Per lib/api.ts guidance: never re-fire a 401/403; one failure only.
    retry: (failureCount, err) => {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) return false;
      return failureCount < 1;
    },
    queryFn: async ({ signal }) => {
      const token = await getToken();
      const res = await getConsent(token, signal);
      // Reflect server truth into the store. fail-CLOSED is implicit: on a
      // thrown error we never reach here, so the store keeps its deny state.
      hydrateFromServer(serverToChoice(res.data.current));
      return res.data;
    },
  });

  const withdrawMutation = useMutation<
    { withdrawnCategories: ConsentCategory[] },
    ApiError,
    ConsentCategory[]
  >({
    mutationFn: async (categories) => {
      const token = await getToken();
      const res = await withdrawConsent(categories, token);
      return { withdrawnCategories: res.data.withdrawnCategories };
    },
    onSuccess: ({ withdrawnCategories }) => {
      // Optimistically reflect the withdrawal locally, then refetch the
      // authoritative state.
      const patch: Partial<ConsentChoice> = {};
      for (const cat of withdrawnCategories) patch[cat] = false;
      hydrateFromServer(patch);
      void queryClient.invalidateQueries({ queryKey: CONSENT_QUERY_KEY });
    },
  });

  /**
   * Persist a granular choice for a signed-in user. Because the backend has
   * NO authenticated grant endpoint (only `/withdraw`), we can only push
   * categories being turned OFF to the server. Categories turned ON are
   * reflected locally (the store is updated by the caller) and will reconcile
   * when the public grant route lands. See consentApi.ts gap note.
   */
  const persistChoice = useCallback(
    async (next: ConsentChoice, previous: ConsentChoice): Promise<void> => {
      const toWithdraw = CONSENT_CATEGORIES.filter(
        (cat) => previous[cat] === true && next[cat] === false,
      );
      if (toWithdraw.length === 0) return;
      await withdrawMutation.mutateAsync(toWithdraw);
    },
    [withdrawMutation],
  );

  return {
    /** Authoritative server consent payload (undefined until first fetch). */
    serverConsent: query.data,
    isLoading: query.isLoading,
    isError: query.isError,
    /** Withdraw categories directly (revoke buttons). */
    withdraw: withdrawMutation.mutateAsync,
    isWithdrawing: withdrawMutation.isPending,
    /** Persist a granular choice (drives the preferences dialog Save). */
    persistChoice,
  };
}
