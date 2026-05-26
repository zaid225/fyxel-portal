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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import { useAuthStore } from '@/stores/authStore';
import { useIsMobile } from '@/hooks/useMediaQuery';
import { telemetry } from '@/lib/telemetry';
import { UserMenuTrigger } from './UserMenuTrigger';
import { UserMenuHeader } from './UserMenuHeader';
import { UserMenuItems } from './UserMenuItems';
import { SignedOutCTAs } from './SignedOutCTAs';
import { MobileUserMenu } from './MobileUserMenu';

export function UserMenu() {
  const user = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isMobile = useIsMobile();

  // T-HDR-13 — PRD-14 §12 row 1. Fire `header.profile_menu.opened` once per
  // open transition (Radix calls onOpenChange with `true` on open, `false`
  // on close; we filter to opens only). Kept controlled-from-the-outside is
  // unnecessary — Radix manages its own open state and exposes the
  // transition to us via this callback.
  const handleOpenChange = useCallback((nextOpen: boolean) => {
    if (nextOpen) {
      telemetry.profileMenuOpened({ viewport: 'desktop' });
    }
  }, []);

  if (!isAuthenticated || !user) {
    return <SignedOutCTAs />;
  }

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
