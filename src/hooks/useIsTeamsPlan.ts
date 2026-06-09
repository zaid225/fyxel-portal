// useIsTeamsPlan — read the user's authoritative plan from `/api/me`.
//
// Phase A (2026-06-03) of the Teams-plan org-management plan
// (planning/2026-06-03-PLAN-teams-plan-org-management.md §5.3).
//
// Why a new hook instead of extending `usePlan`?
// ─────────────────────────────────────────────────────────────────────────
// `usePlan` (T-HDR-10) reads from Clerk's `publicMetadata.plan` and is
// CHROME-only — the badge in the header dropdown, the workspace-plan
// line in the user menu. Its source is documented to be display-only
// (`docs/auth/clerk-vs-db-read-order.md` rule: "Never trust
// publicMetadata for access decisions"). For PLAN-GATING surfaces we
// need the authoritative read.
//
// The authoritative shape lives in `/api/me.current_subscription`
// (see `nexvert-backend/src/routes/me.ts` → `CurrentSubscription`).
// `usePermissions` already fetches `/api/me` and caches the response
// under `ME_QUERY_KEY`; this hook is a thin selector over that cache
// — no extra network roundtrip.
//
// Returned shape
// ─────────────────────────────────────────────────────────────────────────
//   `isTeamsPlan: true | false | null`
//     - `true`  — `/api/me.current_subscription.plan_slug === 'team'`.
//     - `false` — loaded but plan is NOT `team` (free / starter / pro /
//                 pro_plus, or null subscription).
//     - `null`  — `/api/me` has not resolved yet OR the user is signed
//                 out. Callers gating UI should treat `null` as "still
//                 loading"; callers enforcing behavior should treat
//                 `null` as "deny" (fail-closed).
//
//   `isLoaded: boolean` mirrors whether `/api/me` has produced data.
//
// The hook NEVER triggers a fetch. If `/api/me` hasn't been loaded yet
// (e.g. anonymous routes), `isLoaded` stays `false` until some other
// consumer (typically `<usePermissions />` mounted by `<Layout>` for
// signed-in routes) populates the cache.

import { useMemo } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ME_QUERY_KEY, type MeResponse } from '@/hooks/usePermissions';

export interface UseIsTeamsPlanResult {
  /** `null` while loading or signed-out; `boolean` after `/api/me` resolves. */
  isTeamsPlan: boolean | null;
  /** Mirrors the underlying `/api/me` cache hit. */
  isLoaded: boolean;
}

/**
 * Defensive read — `MeResponse` in `usePermissions.ts` is the
 * minimal-surface type that doesn't include `current_subscription`
 * (the type was authored before T-ORG-06 landed the wider response).
 * We read the field via structural narrowing so a future SDK update
 * that widens `MeResponse` is silently picked up.
 */
function readPlanSlug(me: MeResponse | undefined): string | null {
  if (!me) return null;
  const obj = me as unknown as Record<string, unknown>;
  const sub = obj.current_subscription;
  if (!sub || typeof sub !== 'object') return null;
  const slug = (sub as Record<string, unknown>).plan_slug;
  return typeof slug === 'string' ? slug : null;
}

export function useIsTeamsPlan(): UseIsTeamsPlanResult {
  const queryClient = useQueryClient();
  const me = queryClient.getQueryData<MeResponse>(ME_QUERY_KEY);

  return useMemo(() => {
    if (!me) {
      return { isTeamsPlan: null, isLoaded: false };
    }
    const slug = readPlanSlug(me);
    return {
      isTeamsPlan: slug === 'team',
      isLoaded: true,
    };
  }, [me]);
}
