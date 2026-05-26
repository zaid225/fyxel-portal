// UserMenuHeader — non-interactive header block at the top of the profile
// dropdown. PRD-14 §6.2 + §13.
//
// Renders five pieces of information per §6.2 ASCII sketch:
//
//   [Avatar lg] Ada Lovelace
//               ada@example.com
//               Personal · Free plan
//
// Driven by two data sources:
//   1. The Zustand authStore `User` (id / first / last / email / status) —
//      passed in as a prop so the parent (`UserMenu/index.tsx`) keeps the
//      "is the user signed in?" check in ONE place (matches T-HDR-01 factoring).
//   2. Clerk's `useUser()` for `imageUrl` — Clerk is the canonical source for
//      avatar pixels; the backend `User` row never carries the image URL.
//      Falls through to two-letter `<AvatarFallback>` initials when absent.
//
// Status dot (PRD-14 §6.1 unverified-email indicator) is INTENTIONALLY NOT
// wired here — T-HDR-11 owns the full unverified-email surface (status dot
// + dropdown-row "Verify your email" alert) and will wire the
// `useUser().primaryEmailAddress.verification.status === 'verified'` check
// in one task rather than splitting it. The slot is marked with a comment
// below so T-HDR-11 knows exactly where the absolute-positioned dot lands.
//
// Workspace name is hard-coded to "Personal" per §10 ("Workspace label when
// only personal exists"). T-HDR-04 will replace with the active workspace
// name when org switching ships (Phase 4 / PRD-16).
//
// Plan name flows from `usePlan()` (T-HDR-10) — for MVP that resolves to
// "Free" because `useUser().publicMetadata.plan` is unpopulated until PRD-07
// ships. The hook owns the source-of-truth precedence; consumers (this header,
// `MobileUserMenu`, `PlanBadge`) all read from it so they stay in lockstep
// when the webhook starts writing plan data.

import { useUser } from '@clerk/clerk-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { DropdownMenuLabel } from '@/components/ui/dropdown-menu';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { usePlan } from '@/hooks/usePlan';
import { getInitials, type UserMenuUser } from './userMenu.types';

interface UserMenuHeaderProps {
  user: UserMenuUser;
}

const WORKSPACE_NAME_MVP = 'Personal';

/** Build the display name with a fallback to "Account" when both names are absent. */
function getDisplayName(first?: string, last?: string): string {
  const composed = `${first ?? ''} ${last ?? ''}`.trim();
  return composed || 'Account';
}

export function UserMenuHeader({ user }: UserMenuHeaderProps) {
  const { user: clerkUser } = useUser();
  const { name: planName } = usePlan();
  const imageUrl = clerkUser?.imageUrl;
  const name = getDisplayName(user.firstName, user.lastName);
  const initials = getInitials(user.firstName, user.lastName, user.email);
  const workspaceAndPlan = `${WORKSPACE_NAME_MVP} · ${planName} plan`;

  return (
    <DropdownMenuLabel className="font-normal">
      <div className="flex items-start gap-3">
        {/*
          Avatar block. The relative wrapper anchors the future unverified-email
          status dot (T-HDR-11 will absolute-position a 8x8 dot at bottom-right
          with `ring-2 ring-popover` to punch through the avatar edge).
        */}
        <div className="relative">
          <Avatar className="h-10 w-10">
            {imageUrl ? <AvatarImage src={imageUrl} alt={name} /> : null}
            <AvatarFallback>{initials}</AvatarFallback>
          </Avatar>
        </div>

        <div className="flex min-w-0 flex-col">
          <TooltipProvider delayDuration={400}>
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="truncate text-sm font-medium leading-tight">{name}</span>
              </TooltipTrigger>
              <TooltipContent side="bottom" align="start">
                {name}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>

          <TooltipProvider delayDuration={400}>
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="truncate text-xs text-muted-foreground leading-tight">
                  {user.email}
                </span>
              </TooltipTrigger>
              <TooltipContent side="bottom" align="start">
                {user.email}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>

          <span className="mt-1 truncate text-xs text-muted-foreground leading-tight">
            {workspaceAndPlan}
          </span>
        </div>
      </div>
    </DropdownMenuLabel>
  );
}
