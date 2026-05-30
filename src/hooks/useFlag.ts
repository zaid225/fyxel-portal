// useFlag + useFlags — feature-flag client SDK (T-413, PRD-30 §5).
//
// ──────────────────────────────────────────────────────────────────────────
// Public surface
// ──────────────────────────────────────────────────────────────────────────
//
//   useFlag(key, defaultValue?)
//     Returns the resolved boolean for a single flag. Sync return — safe to
//     call inline in JSX or render-time conditionals. No Suspense boundary
//     required.
//
//   useFlags()
//     Returns the bulk flag map + TanStack Query metadata
//     ({ data, isLoading, isError }). Useful for prefetch, dashboards, or
//     boot-time hydration that wants to inspect more than one key at once.
//
// Both hooks share a single TanStack Query under the `FLAGS_QUERY_KEY` cache
// key, so calling `useFlag('a')` and `useFlag('b')` on the same page issues
// at most one network request per `staleTime` window — never N requests.
//
// ──────────────────────────────────────────────────────────────────────────
// Resolution order (per call site)
// ──────────────────────────────────────────────────────────────────────────
//
//   1. Runtime evaluator answer for `key` if `/api/me/flags` returned it.
//   2. Static `FLAG_DEFAULTS[key]` (compile-time registry — every known
//      FE flag has an entry; satisfies-clause in `lib/feature-flags.ts`
//      enforces).
//   3. Caller-supplied `defaultValue` (last-ditch fallback for flags added
//      to the registry mid-deploy, before the bundle the user has is rebuilt).
//
// ──────────────────────────────────────────────────────────────────────────
// Anonymous + degraded modes
// ──────────────────────────────────────────────────────────────────────────
//
// The bulk query is gated on `clerkLoaded && isAuthenticated`. Anonymous
// visitors skip the network entirely — `useFlag` resolves through
// `FLAG_DEFAULTS` only. This is intentional: PRD-30 §6 reserves
// `/api/me/flags` for signed-in users; anonymous flag-gating is served via
// the per-key `/api/flags/:key` endpoint, which is not consumed here
// (anonymous users in the Nexvert portal do not currently see flagged UI —
// every flagged surface is itself signed-in-only).
//
// When `/api/me/flags` returns 404 (e.g. before the PRD-30 backend lands)
// the query treats it as "no flags published yet" and falls through to
// `FLAG_DEFAULTS`. The 404 is NOT retried (`retry: false` for 404) and is
// NOT surfaced via `eventBus.session.expired` (the api wrapper only emits
// for 401 / `UNAUTHORIZED`).
//
// ──────────────────────────────────────────────────────────────────────────
// Why both hooks live in one file
// ──────────────────────────────────────────────────────────────────────────
//
// `useFlag` is a thin selector over `useFlags`. Splitting into two files
// invites a circular import (a future `<FeatureGate>` would need to import
// both). One file keeps the closure tight and lets future call-sites pick
// the right granularity without an extra hop.

import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { api, ApiError } from '@/lib/api';
import { FLAG_DEFAULTS, type FeatureFlagKey } from '@/lib/feature-flags';

/**
 * Wire-shape of `GET /api/me/flags`.
 *
 * `flags` is a sparse map of flag-key → resolved boolean. Keys not present
 * in the response indicate "the backend evaluator has no opinion" — call
 * sites fall through to `FLAG_DEFAULTS`.
 *
 * The envelope (`success: true`) is unwrapped by `lib/api.ts`; this type
 * describes the post-unwrap shape.
 */
export interface MeFlagsResponse {
  success: true;
  flags: Record<string, boolean>;
}

export const FLAGS_QUERY_KEY = ['me', 'flags'] as const;

/** Empty constant — reused as the "no answer yet" sentinel so the
 * `useFlag` resolution chain never sees `undefined` flag-map. */
const EMPTY_FLAGS: Record<string, boolean> = Object.freeze({});

/**
 * Bulk flag reader. Issues a single `/api/me/flags` request per
 * `staleTime` window (60s — matches PRD-30 §5 cache horizon).
 *
 * Returns `{ data, isLoading, isError }` where `data` is the resolved
 * flag map (or `EMPTY_FLAGS` while loading / on error). The `data` is
 * always a non-null object so call sites can safely `data[key]` without
 * an undefined guard.
 *
 * Anonymous users get `{ data: EMPTY_FLAGS, isLoading: false, isError:
 * false }` — the query is `enabled: false` so no network request fires.
 */
export function useFlags(): {
  data: Record<string, boolean>;
  isLoading: boolean;
  isError: boolean;
} {
  const { getAuthToken, isAuthenticated, clerkLoaded } = useAuth();

  const query = useQuery<MeFlagsResponse, ApiError>({
    queryKey: FLAGS_QUERY_KEY,
    queryFn: async () => {
      const token = await getAuthToken();
      if (!token) {
        // Should not happen because `enabled` already gates on
        // `isAuthenticated`, but defend against the race where the
        // Clerk session expires mid-fetch — return an empty-flags
        // envelope rather than throwing so call sites stay quiet.
        return { success: true, flags: {} };
      }
      try {
        return await api.get<MeFlagsResponse>('/api/me/flags', { token });
      } catch (err) {
        // Pre-PRD-30-backend window: the endpoint may not exist yet.
        // Treat 404 as "no flags published" so UI gracefully falls
        // through to `FLAG_DEFAULTS`. The 404 is NOT logged via
        // session.expired (the api wrapper only emits on 401 /
        // UNAUTHORIZED), so this is silent.
        if (err instanceof ApiError && err.status === 404) {
          return { success: true, flags: {} };
        }
        throw err;
      }
    },
    enabled: clerkLoaded && isAuthenticated,
    // 60s matches PRD-30 §5 ("KV cached 60s"); a stale window longer
    // than the server-side cache would risk showing a different value
    // than a concurrent server-side flag check (e.g. a server-rendered
    // upgrade prompt vs the FE button).
    staleTime: 60 * 1000,
    gcTime: 5 * 60 * 1000,
    // Same retry policy as `usePermissions`: don't retry 401/403/404.
    // 401/403 = auth issue (Clerk webhook hasn't provisioned yet — user
    // should reload); 404 = endpoint missing (handled above by returning
    // empty flags, so this branch is mostly defensive).
    retry: (failureCount, error) => {
      if (error.status === 401 || error.status === 403 || error.status === 404) return false;
      return failureCount < 1;
    },
    // Don't refetch on window focus — flags are deliberately sticky for
    // UX continuity. The 60s staleTime is the only refresh trigger.
    refetchOnWindowFocus: false,
  });

  return {
    data: query.data?.flags ?? EMPTY_FLAGS,
    isLoading: query.isLoading,
    isError: query.isError,
  };
}

/**
 * Reads the current value of a Nexvert feature flag.
 *
 * Sync return — safe to call inline in JSX without a Suspense boundary.
 *
 * Resolution order (first answer wins):
 *   1. Runtime evaluator (`/api/me/flags`) value for `key`
 *   2. Static `FLAG_DEFAULTS[key]` from `lib/feature-flags.ts`
 *   3. Caller-supplied `defaultValue` (defaults to `false`)
 *
 * `key` MUST be a `FeatureFlagKey` literal — the compile-time union catches
 * typos and locks call sites against the typed registry. The future
 * `pnpm lint:flags` script (PRD-30 §8 acceptance) will additionally diff
 * every `useFlag('foo')` reference against the backend `feature_flags`
 * table to catch registry drift.
 *
 * @param key - one of the keys from `FEATURE_FLAGS` in `lib/feature-flags.ts`
 * @param defaultValue - last-ditch fallback for flags added to the registry
 *   mid-deploy, before the FE bundle the user has is rebuilt. Currently
 *   redundant with `FLAG_DEFAULTS` (every key has an entry), but kept in
 *   the signature for forward-compat.
 */
export function useFlag(key: FeatureFlagKey, defaultValue = false): boolean {
  const { data } = useFlags();
  const evaluated = data[key];
  if (typeof evaluated === 'boolean') return evaluated;
  return FLAG_DEFAULTS[key] ?? defaultValue;
}
