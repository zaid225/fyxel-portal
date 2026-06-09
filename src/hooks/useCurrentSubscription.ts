// useCurrentSubscription — read the user's active subscription from the
// authoritative `/api/me` cache.
//
// Mirrors `useIsTeamsPlan`: a thin, fetch-free selector over the `/api/me`
// response (`current_subscription`) that `usePermissions` already populates for
// signed-in routes. The seat manager needs the subscription `id` to POST
// `/api/billing/subscriptions/:id/seats`; the billing agent will also expose
// that id on `/api/me/entitlements`, so this is the FALLBACK source — read it
// when entitlements don't (yet) carry `activeSubscriptionId`.
//
// We narrow `current_subscription` structurally (the same way `useIsTeamsPlan`
// does) because `MeResponse` in `usePermissions.ts` is the minimal-surface type
// that predates the wider `/api/me` payload.
import { useMemo } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ME_QUERY_KEY, type MeResponse } from '@/hooks/usePermissions';

export interface CurrentSubscriptionInfo {
  /** Internal user_subscriptions.id (uuid), or null if none / not loaded. */
  id: string | null;
  /** Plan slug on the active subscription, or null. */
  planSlug: string | null;
  /** Subscription status (e.g. `active`), or null. */
  status: string | null;
  /** Mirrors whether `/api/me` has produced data. */
  isLoaded: boolean;
}

function read(me: MeResponse | undefined): Omit<CurrentSubscriptionInfo, 'isLoaded'> {
  const empty = { id: null, planSlug: null, status: null };
  if (!me) return empty;
  const sub = (me as unknown as Record<string, unknown>).current_subscription;
  if (!sub || typeof sub !== 'object') return empty;
  const s = sub as Record<string, unknown>;
  return {
    id: typeof s.id === 'string' ? s.id : null,
    planSlug: typeof s.plan_slug === 'string' ? s.plan_slug : null,
    status: typeof s.status === 'string' ? s.status : null,
  };
}

/**
 * Select the active subscription from the cached `/api/me`. Never triggers a
 * fetch — `isLoaded` stays false until another consumer (typically
 * `usePermissions` mounted by the signed-in `<Layout>`) populates the cache.
 */
export function useCurrentSubscription(): CurrentSubscriptionInfo {
  const queryClient = useQueryClient();
  const me = queryClient.getQueryData<MeResponse>(ME_QUERY_KEY);

  return useMemo(() => {
    if (!me) return { id: null, planSlug: null, status: null, isLoaded: false };
    return { ...read(me), isLoaded: true };
  }, [me]);
}
