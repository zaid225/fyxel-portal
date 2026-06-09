// TeamsPlanGate — render children only when the user is on the `team`
// subscription plan; otherwise render an upsell card (or a caller-
// supplied fallback).
//
// Phase A (2026-06-03) of the Teams-plan org-management plan
// (planning/2026-06-03-PLAN-teams-plan-org-management.md §5.2).
//
// What this owns
// ─────────────────────────────────────────────────────────────────────────
// The single FE plan-gating wrapper for Teams-only surfaces (bulk
// invite, member-management page, lifecycle actions, future chat).
// Mirrors the backend `requireTeamsPlan` middleware so the FE never
// surfaces a CTA the backend would reject.
//
//   <TeamsPlanGate>
//     <YourTeamsOnlySurface />
//   </TeamsPlanGate>
//
//   <TeamsPlanGate fallback={<MyCustomUpsell />}>
//     <YourTeamsOnlySurface />
//   </TeamsPlanGate>
//
// State branching
// ─────────────────────────────────────────────────────────────────────────
//   1. Loading (`/api/me` not resolved yet) → render `loadingFallback`
//      (default: a small inline skeleton). The hook returns
//      `isLoaded: false` whenever the cache is empty — anonymous users
//      AND signed-in users who haven't triggered a `/api/me` fetch
//      both land here. Anonymous routes wouldn't normally wrap this
//      anyway (`<ProtectedRoute>` is upstream), so loading collapses
//      to "Clerk is still hydrating" in practice.
//   2. Not Teams → render `fallback` (default: the `<UpsellTeamsCard>`).
//   3. Teams → render children.
//
// Why `<UpsellTeamsCard>` lives in this file
// ─────────────────────────────────────────────────────────────────────────
// The default upsell is intentionally lightweight (one card, one CTA
// pointing at /pricing) so this file is self-contained. When the team
// pricing page lands (PRD-07) the link target swaps; that's a one-line
// edit. Callers who want a richer / contextual upsell pass `fallback`.

import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useIsTeamsPlan } from '@/hooks/useIsTeamsPlan';

export interface TeamsPlanGateProps {
  /** The Teams-only surface to render when the plan check passes. */
  children: ReactNode;
  /**
   * Custom fallback for the non-Teams branch. When omitted, renders
   * the default `<UpsellTeamsCard>`.
   */
  fallback?: ReactNode;
  /**
   * Custom fallback for the still-loading branch. When omitted,
   * renders a small inline `<Skeleton>` so the surface doesn't flash.
   */
  loadingFallback?: ReactNode;
}

export function TeamsPlanGate({
  children,
  fallback,
  loadingFallback,
}: TeamsPlanGateProps) {
  const { isTeamsPlan, isLoaded } = useIsTeamsPlan();

  if (!isLoaded) {
    return (
      loadingFallback ?? (
        <div data-testid="teams-plan-gate-loading" className="space-y-2">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-4 w-72" />
        </div>
      )
    );
  }

  if (isTeamsPlan !== true) {
    return <>{fallback ?? <UpsellTeamsCard />}</>;
  }

  return <>{children}</>;
}

/**
 * Default upsell card surfaced when the gate fails. Lightweight by
 * design — a richer surface lives in PRD-07's pricing page. Callers
 * with context-specific copy should pass `fallback`.
 */
export function UpsellTeamsCard() {
  return (
    <Card data-testid="teams-plan-upsell-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
          Teams plan required
        </CardTitle>
        <CardDescription>
          This surface is part of the Teams plan — bulk-invite, member
          management, tool-access scoping, and team chat all live here.
          Upgrade to enable it for your workspace.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button asChild>
          <Link to="/pricing" data-testid="teams-plan-upsell-cta">
            Upgrade to Teams
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}

export default TeamsPlanGate;
