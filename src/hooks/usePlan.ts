// usePlan — single source of truth for the signed-in user's plan.
// PRD-14 §6.1 + §10 + §14 T-HDR-10.
//
// Source-of-truth precedence (resolved here so callers don't repeat the
// fallback chain):
//
//   1. `useUser().publicMetadata.plan` — Clerk-mirrored. PRD-07 (billing
//      webhook → Clerk metadata) will populate this once it ships.
//   2. `useUser().publicMetadata.planStatus` — same source, billing state.
//   3. Hard-coded `'Free'` / `'active'` for MVP, per T-HDR-10 spec line:
//      "for MVP hard-code Free".
//
// Acceptance criterion §15 #11: "Plan badge surface renders `Free` for the
// MVP user; once PRD-07 ships, this becomes data-driven without re-styling."
// Switching the source from `publicMetadata` to the `useQuery(['me']).data`
// shape (mentioned in T-HDR-10 as the secondary source) is a one-line edit
// in this hook — all consumers (PlanBadge, UserMenuHeader, MobileUserMenu)
// stay untouched.
//
// Why a hook rather than a plain helper
// --------------------------------------
// `useUser()` is a Clerk-context-bound hook; reading it ad-hoc inside any
// component that needs the plan name (PlanBadge AND UserMenuHeader AND
// MobileUserMenu — three sites already) duplicates the unwrap/validate logic
// and lets the three drift apart. Centralising here keeps the badge surface
// (chip to the left of the avatar) and the workspace+plan line (inside the
// dropdown header) in lockstep — flipping a single user to "Pro" updates
// BOTH simultaneously.

import { useUser } from '@clerk/clerk-react';

export type PlanName = 'Free' | 'Pro' | 'Enterprise';
export type PlanStatus = 'active' | 'past_due' | 'cancelled';

export interface PlanInfo {
  /** Canonical plan name. MVP default: 'Free'. */
  name: PlanName;
  /** Billing status. MVP default: 'active'. */
  status: PlanStatus;
  /** Display label combining name + status (e.g., "Pro · Past due"). */
  label: string;
  /** True when billing requires user attention (PRD-14 §10 past-due row). */
  isPastDue: boolean;
}

const PLAN_NAMES: readonly PlanName[] = ['Free', 'Pro', 'Enterprise'];
const PLAN_STATUSES: readonly PlanStatus[] = ['active', 'past_due', 'cancelled'];

function isPlanName(value: unknown): value is PlanName {
  return typeof value === 'string' && (PLAN_NAMES as readonly string[]).includes(value);
}

function isPlanStatus(value: unknown): value is PlanStatus {
  return typeof value === 'string' && (PLAN_STATUSES as readonly string[]).includes(value);
}

export function usePlan(): PlanInfo {
  const { user } = useUser();
  const metadata = user?.publicMetadata ?? {};
  const rawPlan = (metadata as Record<string, unknown>).plan;
  const rawStatus = (metadata as Record<string, unknown>).planStatus;

  const name: PlanName = isPlanName(rawPlan) ? rawPlan : 'Free';
  const status: PlanStatus = isPlanStatus(rawStatus) ? rawStatus : 'active';
  const isPastDue = status === 'past_due';
  const label = isPastDue ? `${name} · Past due` : name;

  return { name, status, label, isPastDue };
}
