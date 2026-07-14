// Header — top app-shell chrome.
//
// Originally shipped by Batch 01 T-37; refactored by T-HDR-01 into the
// PRD-14 §13 sub-component layout. T-HDR-01 is a STRUCTURAL refactor only —
// rendered output and behaviour are unchanged from the previous monolithic
// Header.tsx. Subsequent T-HDR-02..T-HDR-15 tasks layer the full PRD-14
// feature set onto the same sub-component slots:
//
//   src/components/layout/
//   ├── Header.tsx                    ← THIS FILE (the composer)
//   ├── Logo.tsx                      (a.k.a. HeaderLogo, already shipped)
//   └── header/
//       ├── HeaderThemeButton.tsx     (T-HDR-01 wrapper around ThemeSwitcher)
//       ├── HeaderModeButton.tsx      (T-HDR-01 wrapper around ModeToggle)
//       ├── HeaderSearch.tsx          (PRD-pending — not in T-HDR-01)
//       ├── HeaderBell.tsx            (T-HDR-07 — not in T-HDR-01)
//       ├── HeaderSkeleton.tsx        (T-HDR-09 — not in T-HDR-01)
//       └── UserMenu/
//           ├── index.tsx             (T-HDR-01 popover container)
//           ├── UserMenuTrigger.tsx   (T-HDR-01; T-HDR-02 adds status dot)
//           ├── UserMenuHeader.tsx    (T-HDR-01; T-HDR-02 adds plan line)
//           ├── UserMenuItems.tsx     (T-HDR-01; T-HDR-03 expands to 8 items)
//           ├── SignedOutCTAs.tsx     (T-HDR-01; T-HDR-06 adds Sign-up + ?from=)
//           ├── WorkspaceSwitcher.tsx (T-HDR-04 — not in T-HDR-01)
//           ├── ThemeInlineGroup.tsx  (T-HDR-05 — not in T-HDR-01)
//           └── userMenu.types.ts     (T-HDR-01 shared types)

import { Menu } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth as useClerkAuth } from '@clerk/clerk-react';
import { Button } from '@/components/ui/button';
import { FeedbackButton } from '@/components/feedback/FeedbackButton';
import { Logo } from './Logo';
import { GlobalSearch } from './header/GlobalSearch';
import { NotificationBell } from './header/NotificationBell';
import { HeaderSkeleton } from './header/HeaderSkeleton';
import { HeaderThemeButton } from './header/HeaderThemeButton';
import { HeaderModeButton } from './header/HeaderModeButton';
import { UserMenu } from './header/UserMenu';
import { LanguagePicker } from '@/components/i18n/LanguagePicker';
import { cn } from '@/lib/utils';

interface HeaderProps {
  onMenuClick?: () => void;
  showMenuButton?: boolean;
  /**
   * 2026-05-30 layout: when the desktop sidebar owns the brand mark
   * (Logo + Fyxel wordmark moved to the sidebar's top rail), the
   * Header should NOT render its own Logo or the Header would
   * duplicate the brand. The mobile Header still passes `showLogo`
   * (default `true`) because the mobile Sheet is closed by default
   * and the user needs a brand mark in the always-visible top chrome.
   */
  showLogo?: boolean;
}

export function Header({
  onMenuClick,
  showMenuButton = false,
  showLogo = true,
}: HeaderProps) {
  const { t } = useTranslation(['nav']);
  // BUG FIX 2026-06-02: read isSignedIn directly from Clerk (not from the
  // useAuthStore mirror which lags by one render cycle). This fixes the
  // "header chrome shows signed-out CTAs for a frame after a signed-in
  // user hits a public route" flicker.
  const { isLoaded: clerkLoaded, isSignedIn } = useClerkAuth();
  const isAuthenticated = !!isSignedIn;

  // T-HDR-09 / PRD-14 §8 row 1 — render the skeleton while Clerk is still
  // initialising. Today <ClerkProvider> gates the whole app tree behind
  // <ClerkLoaded> so this branch is ~0 ms in production, but we honour the
  // contract defensively (a future refactor that lowers ClerkProvider below
  // the shell would expose it). HeaderSkeleton forwards the burger props so
  // the Sidebar's mobile sheet stays reachable during boot.
  if (!clerkLoaded) {
    return (
      <HeaderSkeleton
        onMenuClick={onMenuClick}
        showMenuButton={showMenuButton}
        showLogo={showLogo}
      />
    );
  }

  return (
    <header
      className={cn(
        'flex items-center justify-between gap-4 border-b border-border bg-background px-4',
        'h-[var(--header-height)] flex-shrink-0',
      )}
    >
      {/* Left: menu button (mobile) + optional logo */}
      <div className="flex items-center gap-2">
        {showMenuButton && onMenuClick && (
          <Button variant="ghost" size="icon" onClick={onMenuClick} aria-label={t('nav:header.open_menu')} className="md:hidden">
            <Menu className="h-5 w-5" />
          </Button>
        )}
        {showLogo && <Logo size="md" />}
      </div>

      {/* Center: global tool search (PRD §8). Inline on desktop; collapses to
          an icon → full-screen modal on mobile via GlobalSearch's own
          responsive switch. Authenticated + anonymous both get search. */}
      <div className="flex flex-1 justify-center px-2 md:px-4">
        <GlobalSearch />
      </div>

      {/* Right cluster — order locked by PRD-15 §6.2 (T-227):
          Feedback · Notifications · LanguagePicker · ThemeSwitcher · ModeToggle · ProfileDropdown.
          FeedbackButton has no PRD-15 slot; it sits at the leading edge (orthogonal to personalization chrome).
          Global search lives in the CENTER (already mounted above). */}
      <div className="flex items-center gap-1">
        {isAuthenticated && <FeedbackButton />}
        {/* PRD-23 §3: real in-app notifications (unread badge + recent list
            via NotificationsProvider) — supersedes the T-HDR-07 HeaderBell
            placeholder while preserving its T-278 nav-summary rows. */}
        {isAuthenticated && <NotificationBell />}
        <LanguagePicker />
        <HeaderThemeButton />
        <HeaderModeButton />
        <UserMenu />
      </div>
    </header>
  );
}
