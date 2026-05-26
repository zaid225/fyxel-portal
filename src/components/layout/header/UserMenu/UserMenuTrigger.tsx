// UserMenuTrigger — the avatar button that opens the profile dropdown.
// PRD-14 §6.1 + §13.
//
// Wraps its own DropdownMenuTrigger via Radix's `asChild` slot so the
// container in `./index.tsx` can stay structural (just <DropdownMenu> +
// children). Radix's context propagates through any depth, so nesting the
// trigger inside this component is functionally identical to the original
// flat layout in Header.tsx.
//
// T-HDR-01 ships the current avatar-with-initials shape verbatim. Follow-ups
// T-HDR-02 (status dot + plan badge), T-HDR-08 (mobile Sheet trigger) and
// T-HDR-09 (skeleton state — added the shimmer ring below) extend this
// component.
//
// T-HDR-09 — shimmer ring during the post-sign-in pre-`/api/me` window
// --------------------------------------------------------------------
// PRD-14 §8 row 3 ("Clerk loaded, has session, /api/me in-flight"):
// "Logo + Search + bell-skeleton + avatar with shimmer ring". The avatar
// itself exists (we have the Clerk-derived `User` from `useAuth`'s effect)
// but `/api/me` may still be in flight. We subscribe to `hasSyncAttempted`
// in the store and apply a pulsing ring + opacity dim while it's false.
//
// The §8 row also calls for the AVATAR to flicker, not just the ring — that
// is the cue users recognise as "your account is still loading". We pair
// `ring-2 ring-primary/40` (visible ring) with `animate-pulse` (Tailwind's
// opacity keyframes) on the Avatar element so both the ring and the
// initials dim together. `aria-busy` on the trigger button tells AT the
// surface is loading.
//
// We deliberately read the store here (not via Header props) for two
// reasons: (a) UserMenuTrigger is the only component that cares about the
// shimmer state, so threading a prop through `<UserMenu>` would leak the
// concern; (b) the Clerk `?` indicator for /api/me errors (PRD-14 §8 row 5)
// will land on this same surface as a follow-up — keeping the state
// subscription co-located avoids re-plumbing later.

import { useAuthStore } from '@/stores/authStore';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { getInitials, type UserMenuUser } from './userMenu.types';

interface UserMenuTriggerProps {
  user: UserMenuUser;
}

export function UserMenuTrigger({ user }: UserMenuTriggerProps) {
  const hasSyncAttempted = useAuthStore((s) => s.hasSyncAttempted);
  const pendingSync = !hasSyncAttempted;

  return (
    <DropdownMenuTrigger asChild>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Account menu"
        aria-busy={pendingSync || undefined}
        className="rounded-full"
      >
        <Avatar
          className={cn(
            'h-8 w-8',
            pendingSync && 'animate-pulse ring-2 ring-primary/40 ring-offset-2 ring-offset-background',
          )}
        >
          <AvatarFallback>{getInitials(user.firstName, user.lastName, user.email)}</AvatarFallback>
        </Avatar>
      </Button>
    </DropdownMenuTrigger>
  );
}
