// Layout family (T-36; T-NAV-04 desktop collapse integration).
//
// Adapted from sketch-portal/src/components/layout/Layout.tsx.
// Nexvert changes:
//   - Removed `ModerationWarningBanner` import + render (sketch product
//     concern; reuse-map risk #3).
//   - Desktop aside width animates between full (w-64) and icon-rail
//     (w-14) based on `useSidebarStore.desktopCollapsed`.
//   - `Cmd/Ctrl + \` shortcut toggles desktopCollapsed globally (ignored
//     when focus is in a text input / textarea / contenteditable surface).
//   - SidebarCollapseToggle button pinned at the bottom of the aside.
//   - Other layouts (FullWidthLayout / CanvasLayout / AuthLayout)
//     unchanged.

import type { ReactNode } from 'react';
import { useEffect, useMemo, useState } from 'react';
import { Header } from './Header';
import { Logo } from './Logo';
import { Sidebar } from './Sidebar';
import { SidebarCollapseToggle } from './sidebar/SidebarCollapseToggle';
import { AnnouncementBannerContainer } from './AnnouncementBanner';
import { useIsMobile } from '@/hooks/useMediaQuery';
import { useSidebarStore } from '@/stores/sidebarStore';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';

interface LayoutProps {
  children: ReactNode;
  showSidebar?: boolean;
}

/**
 * Detect macOS vs other platforms to display the right modifier in the
 * collapse-toggle tooltip. `navigator.platform` is officially deprecated
 * but still the most reliable signal in 2026 browsers (userAgentData is
 * not available on Firefox/Safari). Fallback: 'Ctrl'.
 */
function detectShortcutModifier(): 'Cmd' | 'Ctrl' {
  if (typeof navigator === 'undefined') return 'Ctrl';
  const platform = navigator.platform || '';
  return /Mac|iPhone|iPad/i.test(platform) ? 'Cmd' : 'Ctrl';
}

/**
 * True when the active element should swallow a global keyboard shortcut
 * (typing in an input shouldn't accidentally toggle the sidebar).
 */
function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return false;
}

export function Layout({ children, showSidebar = true }: LayoutProps) {
  const isMobile = useIsMobile();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Single-scroll guarantee. The app shell is a fixed-height (100dvh)
  // `overflow-hidden` container whose <main> owns the only scroll region
  // (`overflow-y-auto` below). But the document itself could still present a
  // SECOND scrollbar — the 100dvh shell vs `#root{height:100%}` can differ by
  // a hair, and `html{scrollbar-gutter:stable}` reserves a gutter — which read
  // as a "double scroll" on every tool page. Locking the document's overflow
  // while this shell is mounted makes <main> the single scroll surface. It is
  // restored on unmount, so the document-flow layouts (FullWidthLayout /
  // AuthLayout / CanvasLayout) keep their normal page scroll. `scrollbar-
  // gutter: stable` still reserves the gutter, so Radix dialogs don't shift.
  useEffect(() => {
    const root = document.documentElement;
    const prevOverflow = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => {
      root.style.overflow = prevOverflow;
    };
  }, []);

  // Persisted desktop collapse state — drives the aside width + the inner
  // Sidebar's compact rendering. Mobile path never reads it (mobile uses
  // the Sheet which always shows the full sidebar).
  const desktopCollapsed = useSidebarStore((s) => s.desktopCollapsed);
  const toggleDesktopCollapsed = useSidebarStore((s) => s.toggleDesktopCollapsed);
  const setDesktopCollapsed = useSidebarStore((s) => s.setDesktopCollapsed);
  const expandCategory = useSidebarStore((s) => s.expandCategory);

  const shortcutModifier = useMemo(detectShortcutModifier, []);

  // Cmd/Ctrl + \  → toggle desktop collapse. Ignored on mobile (the
  // shortcut still fires but flipping the persisted bit while the Sheet is
  // mounted is a no-op for the user — they don't see the rail/full
  // transition because the desktop aside is hidden). Ignored while the
  // user is typing in a form field.
  useEffect(() => {
    if (!showSidebar) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '\\') return;
      if (!(event.metaKey || event.ctrlKey)) return;
      if (event.altKey || event.shiftKey) return;
      if (isEditableTarget(event.target)) return;
      event.preventDefault();
      toggleDesktopCollapsed();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showSidebar, toggleDesktopCollapsed]);

  /**
   * Called when the user clicks a category icon in the collapsed Tools
   * rail. Expand the sidebar AND open that category's accordion so the
   * user lands one click into the tool list rather than at a blank state.
   */
  const handleRequestExpand = (categorySlug: string) => {
    expandCategory(categorySlug);
    setDesktopCollapsed(false);
  };

  // 2026-05-30 layout restructure (user-reported chrome bug):
  // Desktop layout used to have the global Header span the full top edge
  // and the Sidebar below it. The Header carried the Nexvert logo on the
  // left; the Sidebar's top edge was an empty toggle row. User feedback:
  // "cut this area of the header / use this sidebar area and display
  // logo and app name and shift on the cut headers". So on desktop the
  // Sidebar now spans the FULL HEIGHT (logo on top, toggle below, then
  // nav groups), and the Header sits INSIDE the right column above
  // <main>. Mobile keeps the original "Header spans top + Sheet on left"
  // shape because the Sheet is closed by default and the user still
  // needs a brand mark in the always-visible top chrome.
  return (
    <TooltipProvider delayDuration={350}>
      <div className="bg-background flex flex-col overflow-hidden" style={{ height: '100dvh' }}>
        <AnnouncementBannerContainer />
        <div className="flex flex-1 min-h-0">
          {/* Desktop Sidebar — spans top to bottom of the viewport (sits
              above the right-column Header). Width animates between w-64
              (full) and w-14 (icon rail). Internal structure:
                  [Logo + collapse toggle row]  <-- h = --header-height
                  [Sidebar nav groups]          <-- scrolls
              The fixed top row matches the Header's height so the Header
              in the right column lines up flush with the top of the
              nav groups visually. */}
          {showSidebar && !isMobile && (
            <aside
              aria-label="Sidebar navigation"
              className={cn(
                'hidden md:flex md:flex-col border-r border-sidebar-border bg-sidebar flex-shrink-0 min-h-0',
                'transition-[width] duration-200 ease-out motion-reduce:transition-none',
                desktopCollapsed ? 'w-14' : 'w-64',
              )}
            >
              {/* Brand + collapse-toggle rail. Height matches the Header
                  so the right-column Header's bottom border continues the
                  border under this rail (clean grid). */}
              <div
                className={cn(
                  'border-b border-sidebar-border/60 flex items-center h-[var(--header-height)]',
                  desktopCollapsed ? 'justify-center px-1' : 'justify-between px-3',
                )}
              >
                {!desktopCollapsed && <Logo size="md" />}
                <SidebarCollapseToggle
                  collapsed={desktopCollapsed}
                  onToggle={toggleDesktopCollapsed}
                  shortcutModifier={shortcutModifier}
                />
              </div>
              <Sidebar
                className="w-full flex-1 min-h-0"
                collapsed={desktopCollapsed}
                onRequestExpand={handleRequestExpand}
              />
            </aside>
          )}

          {/* Mobile Sidebar Sheet — unchanged. */}
          {showSidebar && isMobile && (
            <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
              <SheetContent side="left" className="w-72 p-0 bg-sidebar">
                <SheetHeader className="px-4 py-3 border-b border-sidebar-border">
                  <SheetTitle className="flex items-center gap-2 text-sidebar-foreground">
                    <Logo size="sm" />
                  </SheetTitle>
                </SheetHeader>
                <Sidebar
                  className="h-[calc(100%-var(--header-height))]"
                  onNavigate={() => setMobileMenuOpen(false)}
                />
              </SheetContent>
            </Sheet>
          )}

          {/* Right column: Header (no logo on desktop) + main content. The
              Header sits HERE, not above the sidebar, so the brand area in
              the sidebar's top rail isn't duplicated by a second Logo on
              the right. Mobile path keeps `showLogo=true` (the closed-Sheet
              state needs a brand mark in the top chrome). */}
          <div className="flex flex-1 min-w-0 flex-col">
            <Header
              onMenuClick={() => setMobileMenuOpen(true)}
              showMenuButton={showSidebar && isMobile}
              showLogo={isMobile}
            />
            <main id="main-content" role="main" className="flex-1 min-h-0 overflow-y-auto" tabIndex={-1}>
              <div className="py-3 px-3 md:px-4 lg:px-5">{children}</div>
            </main>
          </div>
        </div>
      </div>
    </TooltipProvider>
  );
}

export function FullWidthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-background">
      <AnnouncementBannerContainer />
      <Header />
      <main id="main-content" role="main" className="overflow-auto" tabIndex={-1}>
        <div className="container py-6 px-4 md:px-6 lg:px-8 max-w-7xl mx-auto">{children}</div>
      </main>
    </div>
  );
}

/** Minimal-chrome layout for full-screen tool runners (Batch 02+). */
export function CanvasLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-background flex flex-col">
      <AnnouncementBannerContainer />
      <Header />
      <main id="main-content" role="main" className="flex-1 overflow-hidden" tabIndex={-1}>
        {children}
      </main>
    </div>
  );
}

/** Auth layout for login / signup / reset pages. */
export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-md">{children}</div>
    </div>
  );
}
