// Layout family (T-36).
//
// Adapted from sketch-portal/src/components/layout/Layout.tsx.
// Nexvert changes:
//   - Removed `ModerationWarningBanner` import + render (sketch product
//     concern; reuse-map risk #3).
//   - All other structure preserved (Layout / FullWidthLayout /
//     CanvasLayout / AuthLayout).

import type { ReactNode } from 'react';
import { useState } from 'react';
import { Header } from './Header';
import { Logo } from './Logo';
import { Sidebar } from './Sidebar';
import { AnnouncementBannerContainer } from './AnnouncementBanner';
import { useIsMobile } from '@/hooks/useMediaQuery';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';

interface LayoutProps {
  children: ReactNode;
  showSidebar?: boolean;
}

export function Layout({ children, showSidebar = true }: LayoutProps) {
  const isMobile = useIsMobile();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="bg-background flex flex-col overflow-hidden" style={{ height: '100dvh' }}>
      <AnnouncementBannerContainer />
      <Header onMenuClick={() => setMobileMenuOpen(true)} showMenuButton={showSidebar && isMobile} />
      <div className="flex flex-1 min-h-0">
        {/* Desktop Sidebar */}
        {showSidebar && !isMobile && (
          <aside
            aria-label="Sidebar navigation"
            className="hidden md:flex w-64 border-r border-sidebar-border bg-sidebar flex-shrink-0 overflow-y-auto"
          >
            <Sidebar className="w-full" />
          </aside>
        )}

        {/* Mobile Sidebar Sheet */}
        {showSidebar && isMobile && (
          <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
            <SheetContent side="left" className="w-72 p-0 bg-sidebar">
              <SheetHeader className="px-4 py-3 border-b border-sidebar-border">
                <SheetTitle className="flex items-center gap-2 text-sidebar-foreground">
                  <Logo size="sm" />
                </SheetTitle>
              </SheetHeader>
              <Sidebar className="h-[calc(100%-var(--header-height))]" />
            </SheetContent>
          </Sheet>
        )}

        {/* Main content */}
        <main id="main-content" role="main" className="flex-1 min-h-0 overflow-y-auto" tabIndex={-1}>
          <div className="py-3 px-3 md:px-4 lg:px-5">{children}</div>
        </main>
      </div>
    </div>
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
