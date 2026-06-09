// useDriveEntitlement — is the signed-in user's plan allowed to use Google
// Drive? (Pro / Pro+ / Team → yes; Free / Starter → no).
//
// Google Drive is a paid feature: the backend gates connect/import/export and
// returns `403 DRIVE_PLAN_REQUIRED` to non-entitled callers. This hook is the
// FE half — every Drive surface reads `driveEnabled` and swaps its primary
// action for an "Upgrade to Pro" CTA when it's false.
//
// REUSE, don't double-fetch
// ──────────────────────────────────────────────────────────────────────────
// The signed-in user's entitlements are already fetched by the pricing
// (`src/pages/pricing/index.tsx`) and billing (`src/pages/billing/index.tsx`)
// pages via the `['me', 'entitlements']` TanStack Query key + the billing
// client's `getEntitlements(token)`. This hook subscribes to that SAME query
// key, so when a Drive surface and the billing page coexist (or the user has
// already visited billing) the cache is shared and no extra request fires.
// `staleTime` mirrors those call sites (60s).
//
// `driveEnabled` is OPTIONAL on the `Entitlements` interface (older cached
// payloads may predate the backend field) — we coerce a missing value to
// `false` so the UI fails CLOSED (gated) rather than leaking the action.

import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { getEntitlements } from '@/lib/billingApi';

/** Shared with pricing/billing pages — keep in sync so the cache is reused. */
export const ENTITLEMENTS_QUERY_KEY = ['me', 'entitlements'] as const;

export interface DriveEntitlement {
  /** True only for Pro / Pro+ / Team. Coerced to false while loading / on miss. */
  driveEnabled: boolean;
  /** True until the entitlements query has resolved (or is disabled). */
  isLoading: boolean;
}

export function useDriveEntitlement(): DriveEntitlement {
  const { getAuthToken, isAuthenticated, clerkLoaded } = useAuth();

  const query = useQuery({
    queryKey: ENTITLEMENTS_QUERY_KEY,
    queryFn: async () => {
      const token = await getAuthToken();
      if (!token) throw new Error('no token');
      return getEntitlements(token);
    },
    enabled: clerkLoaded && isAuthenticated,
    staleTime: 60 * 1000,
  });

  return {
    driveEnabled: query.data?.entitlements.driveEnabled === true,
    // `isLoading` is only true for an *enabled, un-resolved* query; an
    // anonymous user (query disabled) reports not-loading + not-entitled,
    // which is the correct gated default.
    isLoading: query.isLoading && query.fetchStatus !== 'idle',
  };
}
