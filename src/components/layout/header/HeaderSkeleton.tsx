// HeaderSkeleton — boot-state Header rendered while Clerk is still
// initializing. PRD-14 §8 row 1 ("Boot — Clerk initializing"):
//
//     Logo + Skeleton avatar circle; no search/bell/CTA
//
// Why this exists today
// ---------------------
// The portal's <ClerkProvider> currently gates the entire app tree behind
// <ClerkLoaded>, so `!isLoaded` is observable for ~0 ms in production —
// users see the full-screen `<ClerkLoadingFallback>` instead. We still
// implement this skeleton verbatim because:
//
//   1. PRD-14 §8 documents it as a contract row, not an implementation
//      detail. A future refactor that lowers <ClerkProvider> below the
//      app shell (so the rest of the page can paint while Clerk
//      initializes) would immediately make this state observable, and
//      we want the shape locked in now.
//   2. <Header> is also rendered by <FullWidthLayout> / <CanvasLayout>
//      (Layout.tsx:70/83). Any of these could be relocated outside the
//      <ClerkLoaded> gate by a future PRD; the skeleton variant lets the
//      shell paint immediately with no layout shift when Clerk settles.
//
// Layout-shift parity
// -------------------
// Same outer <header> classes as `<Header>` (border-b, h-[var(--header-height)],
// flex-shrink-0) so the page below does not jump when the skeleton is
// swapped for the real chrome. Right-side cluster reserves a single 32 px
// circle (Avatar `h-8 w-8`) — the right-side gap is intentionally smaller
// than the signed-in cluster because §8 row 1 explicitly says
// "no search/bell/CTA" (the bell + theme + mode buttons appear only
// after Clerk settles).
//
// Burger button parity
// --------------------
// We still accept `onMenuClick` + `showMenuButton` so the Sidebar's
// mobile-Sheet trigger continues to work during boot — without it, the
// user would lose nav access for the duration of the !clerkLoaded window
// (which is short today but could be slow on cold offline reloads).
//
// Accessibility
// -------------
// `aria-busy="true"` on the <header> tells AT this region is in a
// loading state; the inner Skeleton has `role="status"` so AT can
// announce "Loading account" once a screen reader's virtual cursor
// reaches it. We don't wire `useAnnounce` for the boot state because
// the announcement would race against the very-short skeleton lifetime
// (and the post-sync HeaderBell announcement is the meaningful one).

import { Menu } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Logo } from '../Logo';
import { cn } from '@/lib/utils';

interface HeaderSkeletonProps {
  onMenuClick?: () => void;
  showMenuButton?: boolean;
  /** Mirrors `<Header showLogo>` — see Header.tsx for the rationale. */
  showLogo?: boolean;
}

export function HeaderSkeleton({
  onMenuClick,
  showMenuButton = false,
  showLogo = true,
}: HeaderSkeletonProps) {
  return (
    <header
      className={cn(
        'flex items-center justify-between gap-4 border-b border-border bg-background px-4',
        'h-[var(--header-height)] flex-shrink-0',
      )}
      aria-busy="true"
    >
      {/* Left: menu button (mobile) + optional logo — mirrors <Header>. */}
      <div className="flex items-center gap-2">
        {showMenuButton && onMenuClick && (
          <Button
            variant="ghost"
            size="icon"
            onClick={onMenuClick}
            aria-label="Open menu"
            className="md:hidden"
          >
            <Menu className="h-5 w-5" />
          </Button>
        )}
        {showLogo && <Logo size="md" />}
      </div>

      {/* Right: just a skeleton avatar circle per PRD-14 §8 row 1. */}
      <div className="flex items-center gap-1">
        <Skeleton
          className="h-8 w-8 rounded-full"
          role="status"
          aria-label="Loading account"
        />
      </div>
    </header>
  );
}
