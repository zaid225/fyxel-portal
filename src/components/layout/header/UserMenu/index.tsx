// UserMenu — composes the profile dropdown for signed-in users or the
// signed-out CTAs for anonymous users. PRD-14 §6 + §13.
//
// T-HDR-01 shipped the desktop popover layout.
// T-HDR-08 adds the mobile <Sheet> variant: at viewports ≤ 768 px we swap the
// <DropdownMenu> for `<MobileUserMenu>` (right-side sheet with avatar XL
// header, collapsed-from-header items, and a sticky full-width sign-out
// button per PRD-14 §6.3). Selection is via `useIsMobile()`, which reads
// `window.matchMedia('(max-width: 767px)')` synchronously inside `useState`
// — so the first render lands on the correct variant with no flicker (this
// app is Vite-SPA, not SSR, so there's no hydration mismatch to guard).
//
// Why a top-level branch instead of CSS show/hide
// -----------------------------------------------
// We render EITHER the dropdown OR the sheet — never both. Two reasons:
//   1. Both portal into <body>, so a CSS `md:hidden` toggle on the trigger
//      would still mount both portals and create competing focus traps.
//   2. The sheet's content tree (avatar XL, scrollable middle, sticky footer)
//      is structurally different from the dropdown's flat item list; sharing
//      a tree via CSS would force one variant into the other's shape.
//
// Future hooks:
//   - T-HDR-04 wires <WorkspaceSwitcher> below UserMenuItems (desktop)
//   - T-HDR-05 wires <ThemeInlineGroup> below the items / above sign-out
//   - T-HDR-09 (skeleton) and T-HDR-11 (unverified-email surface) extend both
//     variants — the mobile sheet inherits those changes from the same hook
//     points.

import { useCallback } from 'react';
import { useAuth as useClerkAuth, useUser } from '@clerk/clerk-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import { useAuthStore, type User } from '@/stores/authStore';
import { useIsMobile } from '@/hooks/useMediaQuery';
import { usePermissions } from '@/hooks/usePermissions';
import { telemetry } from '@/lib/telemetry';
import { UserMenuTrigger } from './UserMenuTrigger';
import { UserMenuHeader } from './UserMenuHeader';
import { UserMenuItems } from './UserMenuItems';
import { SignedOutCTAs } from './SignedOutCTAs';
import { MobileUserMenu } from './MobileUserMenu';

export function UserMenu() {
  // BUG FIX 2026-06-02: read auth state from Clerk's source-of-truth, NOT
  // useAuthStore. The store lags Clerk by one render cycle (useAuth's
  // mirror effect runs AFTER mount), so on the first paint of a public
  // route a signed-in user briefly saw <SignedOutCTAs /> ("Sign in / Sign
  // up") before the store sync flipped it. Reading useClerkAuth().isSignedIn
  // is synchronous post-isLoaded — no flicker, no race.
  //
  // We still prefer the store user (post /api/me hydration) for the richer
  // shape (id/email/firstName/lastName). When the store hasn't synced yet,
  // we materialise a minimal User from Clerk so the menu has something to
  // render immediately after sign-in.
  const { isLoaded: clerkLoaded, isSignedIn } = useClerkAuth();
  const { isLoaded: userLoaded, user: clerkUser } = useUser();
  const storeUser = useAuthStore((s) => s.user);
  const isMobile = useIsMobile();

  // Keep the `['me']` query (plan + permissions) WARM app-wide. `UserMenu` is
  // mounted in the Header on EVERY page, but the actual `usePermissions()` /
  // `usePlan()` consumers (UserMenuItems, UserMenuHeader, MobileUserMenu) live
  // INSIDE the dropdown content, which Radix only mounts when the menu OPENS.
  // On a public tool page (not under <ProtectedRoute>) nothing else activates
  // the query, so opening the dropdown used to trigger a cold fetch — the plan
  // flashed "Free" (usePlan's default) before resolving to "Pro". Activating
  // the query here (it self-gates on `clerkLoaded && isAuthenticated` and is
  // staleTime-cached for 5 min) means the plan is already cached by the time
  // the user opens the menu — no fetch-on-open, no flash. Result intentionally
  // unused; this call exists for the cache-warming side effect.
  usePermissions();

  // T-HDR-13 — PRD-14 §12 row 1. Fire `header.profile_menu.opened` once per
  // open transition.
  const handleOpenChange = useCallback((nextOpen: boolean) => {
    if (nextOpen) {
      telemetry.profileMenuOpened({ viewport: 'desktop' });
    }
  }, []);

  // While Clerk is initialising, render nothing — Header.tsx owns the boot
  // skeleton upstream. This branch should be ~0 ms in production.
  if (!clerkLoaded || !userLoaded) {
    return null;
  }

  if (!isSignedIn) {
    return <SignedOutCTAs />;
  }

  const user: User = storeUser ?? {
    id: clerkUser?.id ?? '',
    email: clerkUser?.primaryEmailAddress?.emailAddress ?? '',
    firstName: clerkUser?.firstName ?? undefined,
    lastName: clerkUser?.lastName ?? undefined,
  };

  if (isMobile) {
    return <MobileUserMenu user={user} />;
  }

  return (
    <DropdownMenu onOpenChange={handleOpenChange}>
      <UserMenuTrigger user={user} />
      {/* w-80 (320 px) hits PRD-14 §6.2 target width ("288 min, 320 target, 360 max"). */}
      <DropdownMenuContent align="end" className="w-80">
        <UserMenuHeader user={user} />
        <DropdownMenuSeparator />
        <UserMenuItems />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
