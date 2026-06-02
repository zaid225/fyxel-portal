// WorkspacesSection — switch active workspace + see pending invitations.
//
// 2026-06-03 user-requested feature ("complete this part also" — replaces
// the Phase-4 Placeholder card on /settings/account?tab=workspaces).
//
// IMPORTANT: workspaces are our *custom* organization model, NOT Clerk's
// `<Organization>` SDK.
//
//   - Data       → /api/me (canonical shape from `buildMeResponse` in
//                  nexvert-backend/src/routes/me.ts). Surfaced via
//                  `useWorkspaces()`.
//   - Counts     → /api/me/nav-summary (`pending_invitations`). Surfaced
//                  via `useNavSummary()`.
//   - Activation → `useClerk().setActive({ organization })`. The backend
//                  reads `active_org` from the Clerk JWT (PRD-16 §6.2)
//                  so the JWT-rotation IS the activation; the next
//                  `/api/me` poll picks it up.
//
// Why we touch Clerk for setActive even though data is custom: rotating
// the JWT `active_org` claim is the ONLY way to make the backend's
// per-route org-context middleware see the new selection. The
// memberships themselves come from our DB; only the "which one is
// active right now" cookie is Clerk-managed.
//
// Feature-flag gating (`nx.orgs.enabled`) preserves the Phase-4
// deferral discipline — when the flag is off the card renders a
// friendly "coming in Phase 4" copy with a pointer to the flag, so
// operators don't see broken UI.
//
// What this surface owns (when the flag is ON)
// ─────────────────────────────────────────────────────────────────────────
//   - Personal workspace row — always present. Non-removable.
//   - Org membership rows — one per `me.organizations[]` entry.
//     Activation button rotates the JWT via Clerk's `setActive`.
//   - Pending-invitations panel — shows the count from
//     `/api/me/nav-summary`. We DON'T list individual invitations
//     because the backend currently exposes only the count, not the
//     list (PRD-16 §10 has a follow-up backlog item for a list
//     endpoint). Users accept invitations via the email link they
//     received — `/invites/:token` (T-ORG-22). The panel makes that
//     explicit.

import { useState } from 'react';
import { useClerk } from '@clerk/clerk-react';
import { Building2, Check, Loader2, Mail, User as UserIcon } from 'lucide-react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { parseClerkError } from '@/lib/clerk-errors';
import { useAnnounce } from '@/lib/accessibility';
import { useFlag } from '@/hooks/useFlag';
import { FEATURE_FLAGS } from '@/lib/feature-flags';
import { useWorkspaces } from '@/hooks/useWorkspaces';
import { useNavSummary } from '@/hooks/useNavSummary';

const COMING_SOON_DESCRIPTION =
  'Switch active workspace, manage memberships, and respond to invitations.';

function formatRole(role: string | undefined): string {
  if (!role) return 'Member';
  return role
    .split(/[\s_-]+/)
    .map((w) => (w.length === 0 ? w : w[0]!.toUpperCase() + w.slice(1)))
    .join(' ');
}

export function WorkspacesSection() {
  const orgsEnabled = useFlag(FEATURE_FLAGS.NX_ORGS_ENABLED);
  const clerk = useClerk();
  const ws = useWorkspaces();
  const navSummary = useNavSummary();
  const { announce } = useAnnounce();
  const [switchTargetId, setSwitchTargetId] = useState<string | null>(null);

  /* ─────────── disabled branch (feature flag off) ───────── */

  if (!orgsEnabled) {
    return (
      <Card data-testid="workspaces-disabled-card">
        <CardHeader>
          <CardTitle className="text-base">Workspaces</CardTitle>
          <CardDescription>{COMING_SOON_DESCRIPTION}</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            Organizations land in Phase 4 (PRD-16 §6.2). The route
            reservations and permission keys are already in place; the
            switcher activates once the{' '}
            <code className="rounded bg-muted px-1 py-0.5 text-[11px]">
              nx.orgs.enabled
            </code>{' '}
            feature flag is turned on.
          </p>
        </CardContent>
      </Card>
    );
  }

  /* ─────────── loading branch ───────── */

  if (!ws.isLoaded) {
    return (
      <Card data-testid="workspaces-loading">
        <CardHeader>
          <Skeleton className="h-5 w-48" />
          <Skeleton className="mt-2 h-4 w-72" />
        </CardHeader>
        <CardContent className="space-y-3">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </CardContent>
      </Card>
    );
  }

  /* ─────────── handlers ───────── */

  // Activation goes through Clerk because the BACKEND derives
  // `active_org` from the JWT `org_id` claim. Rotating the JWT IS the
  // switch; the next /api/me poll then reflects the new selection.
  const switchTo = async (
    organization: string | null,
    label: string,
    targetKey: string,
  ) => {
    if (switchTargetId) return;
    setSwitchTargetId(targetKey);
    try {
      const setActive = (clerk as { setActive?: (opts: { organization: string | null }) => Promise<void> })
        .setActive;
      if (typeof setActive !== 'function') {
        throw new Error('Workspace switching is unavailable in this session.');
      }
      await setActive({ organization });
      toast.success(`Switched to ${label}.`);
      announce(`Switched to ${label}.`, 'polite');
    } catch (err) {
      const parsed = parseClerkError(
        err,
        'Could not switch workspace. Please try again.',
      );
      toast.error(parsed.message);
    } finally {
      setSwitchTargetId(null);
    }
  };

  /* ─────────── render ───────── */

  const pendingInvitations = navSummary.data?.pending_invitations ?? 0;

  return (
    <Card data-testid="workspaces-card">
      <CardHeader>
        <CardTitle className="text-base">Workspaces</CardTitle>
        <CardDescription>{COMING_SOON_DESCRIPTION}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Active workspaces (personal + memberships) */}
        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Your workspaces
          </h3>
          <ul
            data-testid="workspaces-list"
            className="space-y-2"
            aria-label="Your workspaces"
          >
            {/* Personal */}
            <li
              data-testid="workspace-row-personal"
              className="flex items-center justify-between gap-3 rounded-md border border-border bg-background p-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <UserIcon
                  className="h-4 w-4 flex-shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">
                    Personal
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    Your private workspace. Always available.
                  </p>
                </div>
              </div>
              {ws.isPersonalActive ? (
                <Badge variant="secondary" className="gap-1 text-[10px]">
                  <Check className="h-3 w-3" aria-hidden="true" />
                  Active
                </Badge>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => void switchTo(null, 'your personal workspace', 'personal')}
                  disabled={switchTargetId !== null}
                  data-testid="workspace-activate-personal"
                >
                  {switchTargetId === 'personal' ? (
                    <Loader2
                      className="h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    'Activate'
                  )}
                </Button>
              )}
            </li>

            {/* Org memberships */}
            {ws.organizations.map((org) => {
              const isActive = ws.activeOrg?.id === org.id;
              return (
                <li
                  key={org.id}
                  data-testid={`workspace-row-${org.slug}`}
                  className="flex items-center justify-between gap-3 rounded-md border border-border bg-background p-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Building2
                      className="h-4 w-4 flex-shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">
                        {org.name}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {formatRole(org.role)}
                        {isActive && ws.activeOrg
                          ? ` · ${ws.activeOrg.members_count} member${ws.activeOrg.members_count === 1 ? '' : 's'}`
                          : ''}
                      </p>
                    </div>
                  </div>
                  {isActive ? (
                    <Badge variant="secondary" className="gap-1 text-[10px]">
                      <Check className="h-3 w-3" aria-hidden="true" />
                      Active
                    </Badge>
                  ) : (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => void switchTo(org.id, org.name, org.id)}
                      disabled={switchTargetId !== null}
                      data-testid={`workspace-activate-${org.slug}`}
                    >
                      {switchTargetId === org.id ? (
                        <Loader2
                          className="h-4 w-4 animate-spin"
                          aria-hidden="true"
                        />
                      ) : (
                        'Activate'
                      )}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
          {ws.organizations.length === 0 && (
            <p
              data-testid="workspaces-empty-memberships"
              className="mt-2 text-xs text-muted-foreground"
            >
              You aren&apos;t a member of any organisation yet.
            </p>
          )}
        </div>

        {/* Pending invitations
            The backend currently exposes only the COUNT via nav-summary,
            not the list. Inviting flows email a link to /invites/<token>;
            the recipient accepts from there. We surface the count so the
            user knows there's mail waiting. */}
        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Pending invitations
          </h3>
          {pendingInvitations > 0 ? (
            <div
              data-testid="workspaces-pending-invites"
              className="flex items-start gap-3 rounded-md border border-border bg-background p-3"
            >
              <Mail
                className="mt-0.5 h-4 w-4 flex-shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <div className="text-sm">
                <p className="font-medium text-foreground">
                  {pendingInvitations} pending invitation
                  {pendingInvitations === 1 ? '' : 's'}
                </p>
                <p className="text-xs text-muted-foreground">
                  Check your email for the invitation link — clicking it
                  brings you here to accept.
                </p>
              </div>
            </div>
          ) : (
            <p
              data-testid="workspaces-empty-invites"
              className="text-xs text-muted-foreground"
            >
              No pending invitations.
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export default WorkspacesSection;
