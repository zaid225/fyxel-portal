// useEmailPreferences — portal slice of T-400 / PRD-17 §6.
//
// ──────────────────────────────────────────────────────────────────────────
// Public surface
// ──────────────────────────────────────────────────────────────────────────
//
//   useEmailPreferences()
//     TanStack Query wrapper around GET /api/me/email-preferences.
//     Returns { data, isLoading, isError, isFetching } with `data` shaped
//     per PRD-17 §6 ({ transactional, marketing, digest, system_alert }).
//     During the pre-T-400-backend window the endpoint may 404 — the
//     queryFn swallows the 404 and returns the legal-default shape
//     (transactional + system_alert ON, marketing + digest OFF) so the
//     `/settings/notifications` page renders sensibly without the
//     backend half of T-400 in place.
//
//   useUpdateEmailPreferences()
//     useMutation wrapper around PUT /api/me/email-preferences. On success
//     the cache for EMAIL_PREFERENCES_QUERY_KEY is set to the optimistic
//     value (the server echoes the canonical shape, which we also
//     trust). 404 from the backend during the pre-backend window is
//     bubbled to the caller as ApiError(404) so the page can render a
//     friendly "saved locally; backend rollout pending" notice without
//     misrepresenting persistence.
//
// ──────────────────────────────────────────────────────────────────────────
// Why TanStack Query + a single shared cache key
// ──────────────────────────────────────────────────────────────────────────
//
// The same response is consumed by (a) `/settings/notifications` page,
// (b) the future PRD-23 in-app notifications panel (when it lands —
// SHOW_NOTIFICATIONS flag is currently false), and (c) any place that
// wants to render "Marketing emails: On/Off" inline (none today, but
// reserved for an account-overview tile). A shared cache key keeps these
// in sync without prop-drilling.
//
// ──────────────────────────────────────────────────────────────────────────
// Retry + 401/403/404 policy (mirrors usePermissions / useFlag)
// ──────────────────────────────────────────────────────────────────────────
//
//   401 → emitted as session.expired by lib/api.ts; do NOT retry.
//   403 → user lacks permission (shouldn't happen — this is /me/* — but
//         defend); do NOT retry.
//   404 → endpoint not yet deployed; do NOT retry. The queryFn already
//         handles this branch and returns LEGAL_DEFAULTS so this is mostly
//         defensive.
//   5xx / network → retry once (matches the global retry: 1 default).

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth as useClerkAuth } from '@clerk/clerk-react';
import { api, ApiError } from '@/lib/api';

/**
 * Per PRD-17 §6: four email categories. Transactional + system_alert
 * cannot be disabled by the user (legal / security). The wire shape
 * still includes them as booleans so future admin overrides and
 * audit-log readers can read a uniform record — the FE simply locks the
 * Switches for these two categories in the UI.
 */
export interface EmailPreferences {
  transactional: boolean;
  marketing: boolean;
  digest: boolean;
  system_alert: boolean;
}

export interface EmailPreferencesResponse {
  success: true;
  preferences: EmailPreferences;
}

/**
 * Legal-floor defaults shown before the backend responds (or when the
 * endpoint 404s during the pre-T-400-backend window). Mirrors PRD-17 §6
 * "transactional + system_alert cannot be disabled by the user". The two
 * marketing categories default OFF so an unprovisioned user is never
 * opted into a marketing list by accident (GDPR / DPDPA double-opt-in
 * posture — see PRD-19 / PRD-17 §10 OQ on EU double-opt-in timing).
 */
export const LEGAL_DEFAULTS: EmailPreferences = Object.freeze({
  transactional: true,
  marketing: false,
  digest: false,
  system_alert: true,
});

export const EMAIL_PREFERENCES_QUERY_KEY = ['me', 'email-preferences'] as const;

export function useEmailPreferences() {
  const { getToken } = useClerkAuth();

  return useQuery<EmailPreferencesResponse, ApiError>({
    queryKey: EMAIL_PREFERENCES_QUERY_KEY,
    queryFn: async ({ signal }) => {
      const token = await getToken();
      try {
        return await api.get<EmailPreferencesResponse>('/api/me/email-preferences', { token, signal });
      } catch (err) {
        // Pre-T-400-backend window: the endpoint may not exist yet.
        // Return the legal-default shape so the page renders sensibly
        // and the (locked) transactional + system_alert rows show ON
        // out of the box. The mutation half stays disabled in this
        // window because PUT would also 404 — the page surfaces a
        // "backend rollout pending" banner via the `isError` branch
        // of `useUpdateEmailPreferences()`.
        if (err instanceof ApiError && err.status === 404) {
          return { success: true, preferences: { ...LEGAL_DEFAULTS } };
        }
        throw err;
      }
    },
    // 60s mirrors the typical user-prefs cache horizon used elsewhere in
    // the codebase (useFlag). The Switch component renders the optimistic
    // mutation result immediately via cache-set, so a longer staleTime
    // here doesn't cost UX continuity.
    staleTime: 60 * 1000,
    gcTime: 5 * 60 * 1000,
    retry: (failureCount, error) => {
      if (error.status === 401 || error.status === 403 || error.status === 404) return false;
      return failureCount < 1;
    },
    refetchOnWindowFocus: false,
  });
}

export function useUpdateEmailPreferences() {
  const { getToken } = useClerkAuth();
  const queryClient = useQueryClient();

  return useMutation<EmailPreferencesResponse, ApiError, EmailPreferences>({
    mutationFn: async (next) => {
      const token = await getToken();
      // PRD-17 §6: transactional + system_alert cannot be disabled.
      // The backend will enforce this server-side, but we force the
      // payload here too so a stale-state UI bug can never POST a
      // payload that lacks legal categories.
      const payload: EmailPreferences = {
        ...next,
        transactional: true,
        system_alert: true,
      };
      return api.put<EmailPreferencesResponse>('/api/me/email-preferences', payload, { token });
    },
    onSuccess: (res) => {
      queryClient.setQueryData(EMAIL_PREFERENCES_QUERY_KEY, res);
    },
  });
}
