// usePlan — single source of truth for the signed-in user's plan.
// PRD-14 §6.1 + §10 + §14 T-HDR-10.
//
// Source of truth: the `/api/me` `current_subscription` (DB-backed, joined to
// `subscription_plans`). This is authoritative — it reflects the user's real
// plan the moment the billing webhook (subscription.activated / .charged /
// .cancelled) updates `user_subscriptions`.
//
// HISTORICAL BUG (fixed here): this hook used to read
// `useUser().publicMetadata.plan` (a Clerk-mirrored, display-only snapshot).
// The billing webhook does NOT write `publicMetadata.plan`, so after a user
// upgraded to Pro the metadata stayed empty and `usePlan` fell back to 'Free'
// — the header kept showing "Free" even though `/api/me` returned `pro`.
// CLAUDE.md is explicit: "Never trust publicMetadata for access/plan
// decisions; it's a display-only snapshot." We now read the DB-backed
// `/api/me` shape instead.
//
// All consumers (PlanBadge, UserMenuHeader, MobileUserMenu) stay untouched —
// the source swap lives entirely in this hook, so the chip/dropdown swap
// Free→Pro→Team automatically once `/api/me` carries the new subscription.

import { useQuery } from '@tanstack/react-query';
import { ME_QUERY_KEY, type MeResponse } from '@/hooks/usePermissions';

// Widened from the old fixed union ('Free'|'Pro'|'Enterprise'): the real plan
// set is Free / Starter / Pro / Pro+ / Team (subscription_plans.slug), so
// `name` carries the backend display name verbatim.
export type PlanName = string;
export type PlanStatus = 'active' | 'past_due' | 'cancelled';

export interface PlanInfo {
  /** Canonical plan display name (e.g. 'Free', 'Pro', 'Team'). */
  name: PlanName;
  /** Stable plan slug (free|starter|pro|pro_plus|team) — prefer this over
   *  `name` for any keyed lookup (limits, gating) so display-name changes
   *  never silently drop a paid tier to the Free branch. */
  planKey: string;
  /** Billing status, normalized to the three FE-relevant states. */
  status: PlanStatus;
  /** Display label combining name + status (e.g., "Pro · Past due"). */
  label: string;
  /** True when billing requires user attention (PRD-14 §10 past-due row). */
  isPastDue: boolean;
  /** False until `/api/me` has resolved. While false, callers MUST NOT render
   *  plan-name copy or free-tier limits — the plan is unknown, not Free. */
  isLoaded: boolean;
}

/** subscription_plans.slug → display name (fallback when plan_name absent). */
const SLUG_TO_NAME: Record<string, string> = {
  free: 'Free',
  starter: 'Starter',
  pro: 'Pro',
  pro_plus: 'Pro+',
  team: 'Team',
};

/** Normalize the backend `subscription_status` enum to the FE's 3 states. */
function normalizeStatus(raw: unknown): PlanStatus {
  if (raw === 'past_due' || raw === 'halted' || raw === 'unpaid' || raw === 'paused') return 'past_due';
  if (raw === 'cancelled' || raw === 'canceled' || raw === 'expired') return 'cancelled';
  return 'active';
}

interface CurrentSubscriptionShape {
  plan_slug?: string;
  plan_name?: string;
  status?: string;
}

export function usePlan(): PlanInfo {
  // Reactive, fetch-free read of the shared `['me']` cache that
  // `usePermissions` (mounted by the signed-in Layout) owns. `enabled: false`
  // means this observer re-renders when the cache updates but never fires its
  // own request; the queryFn is never invoked while disabled.
  const { data: me } = useQuery<MeResponse>({
    queryKey: ME_QUERY_KEY,
    queryFn: () => {
      throw new Error('usePlan does not fetch /api/me — usePermissions owns the query');
    },
    enabled: false,
  });

  // `current_subscription` lives on the wider /api/me payload that the minimal
  // `MeResponse` type predates (same structural read as useCurrentSubscription).
  const sub = (me as unknown as Record<string, unknown> | undefined)?.current_subscription as
    | CurrentSubscriptionShape
    | null
    | undefined;

  // Free users have no `current_subscription` row → default to Free.
  const slug = sub?.plan_slug ?? 'free';
  const name: PlanName =
    typeof sub?.plan_name === 'string' && sub.plan_name.length > 0
      ? sub.plan_name
      : (SLUG_TO_NAME[slug] ?? 'Free');
  const status: PlanStatus = slug === 'free' ? 'active' : normalizeStatus(sub?.status);
  const isPastDue = status === 'past_due';
  const label = isPastDue ? `${name} · Past due` : name;

  return { name, planKey: slug, status, label, isPastDue, isLoaded: me !== undefined };
}
