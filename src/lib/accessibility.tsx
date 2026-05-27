/* eslint-disable react-refresh/only-export-components */
/**
 * Accessibility utilities for WCAG 2.1 AA compliance (T-30).
 *
 * Adapted from sketch-portal/src/lib/accessibility.tsx. Generic primitives
 * (SkipLink, announcer, focus management, key helpers, loading/progress
 * announcements) are kept verbatim. The route-name map in
 * `getRouteDisplayName` was rewritten for Nexvert routes.
 */

import {
  useEffect,
  useRef,
  useCallback,
  createContext,
  useContext,
  useState,
  type ReactNode,
} from 'react';
import { useLocation } from 'react-router-dom';

// ============================================================================
// Skip Link
// ============================================================================

export function SkipLink({
  targetId = 'main-content',
  children = 'Skip to main content',
}: {
  targetId?: string;
  children?: ReactNode;
}) {
  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    const target = document.getElementById(targetId);
    if (target) {
      target.focus();
      target.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <a
      href={`#${targetId}`}
      onClick={handleClick}
      className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-[9999] focus:px-4 focus:py-2 focus:bg-neutral-900 focus:text-white focus:rounded-md focus:outline-none focus:ring-2 focus:ring-neutral-400 focus:ring-offset-2"
    >
      {children}
    </a>
  );
}

// ============================================================================
// Screen Reader Announcer
// ============================================================================

interface AnnouncerContextValue {
  announce: (message: string, priority?: 'polite' | 'assertive') => void;
  announceRouteChange: (routeName: string) => void;
}

const AnnouncerContext = createContext<AnnouncerContextValue | null>(null);

export function ScreenReaderAnnouncerProvider({ children }: { children: ReactNode }) {
  const [politeMessage, setPoliteMessage] = useState('');
  const [assertiveMessage, setAssertiveMessage] = useState('');
  const politeTimeoutRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const assertiveTimeoutRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  const announce = useCallback((message: string, priority: 'polite' | 'assertive' = 'polite') => {
    if (priority === 'assertive') {
      setAssertiveMessage('');
      if (assertiveTimeoutRef.current) clearTimeout(assertiveTimeoutRef.current);
      assertiveTimeoutRef.current = setTimeout(() => {
        setAssertiveMessage(message);
        assertiveTimeoutRef.current = setTimeout(() => setAssertiveMessage(''), 3000);
      }, 100);
    } else {
      setPoliteMessage('');
      if (politeTimeoutRef.current) clearTimeout(politeTimeoutRef.current);
      politeTimeoutRef.current = setTimeout(() => {
        setPoliteMessage(message);
        politeTimeoutRef.current = setTimeout(() => setPoliteMessage(''), 3000);
      }, 100);
    }
  }, []);

  const announceRouteChange = useCallback(
    (routeName: string) => {
      announce(`Navigated to ${routeName}`, 'polite');
    },
    [announce],
  );

  useEffect(() => {
    return () => {
      if (politeTimeoutRef.current) clearTimeout(politeTimeoutRef.current);
      if (assertiveTimeoutRef.current) clearTimeout(assertiveTimeoutRef.current);
    };
  }, []);

  return (
    <AnnouncerContext.Provider value={{ announce, announceRouteChange }}>
      {children}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {politeMessage}
      </div>
      <div role="alert" aria-live="assertive" aria-atomic="true" className="sr-only">
        {assertiveMessage}
      </div>
    </AnnouncerContext.Provider>
  );
}

export function useAnnounce() {
  const context = useContext(AnnouncerContext);
  if (!context) {
    return {
      announce: () => {},
      announceRouteChange: () => {},
    };
  }
  return context;
}

// ============================================================================
// Focus Management on Route Changes — Nexvert route map
// ============================================================================

function getRouteDisplayName(pathname: string): string {
  const routeNames: Record<string, string> = {
    '/': 'Home',
    '/dashboard': 'Dashboard',
    '/tools': 'Tools',
    '/tools/text': 'Text Tools',
    '/tools/json': 'JSON & Data Tools',
    '/tools/code': 'Code & Dev Tools',
    '/tools/image': 'Image Tools',
    '/tools/svg': 'SVG Tools',
    '/tools/file': 'File Conversion Tools',
    '/tools/ai': 'AI Tools',
    '/tools/media': 'Media Tools',
    '/settings': 'Settings',
    '/billing': 'Billing',
    '/admin': 'Admin Dashboard',
    '/admin/users': 'User Management',
    '/admin/roles': 'Roles',
    '/admin/permissions': 'Permissions',
    '/admin/audit-logs': 'Audit Logs',
    '/admin/tool-registry': 'Tool Registry',
    '/login': 'Login',
    '/register': 'Register',
  };

  if (routeNames[pathname]) return routeNames[pathname];

  // Per-tool detail page.
  if (pathname.startsWith('/tools/')) return 'Tool';
  if (pathname.startsWith('/admin/')) return 'Admin';

  return 'Page';
}

export function useFocusOnRouteChange() {
  const location = useLocation();
  const { announceRouteChange } = useAnnounce();
  const previousPathRef = useRef(location.pathname);
  const isFirstRender = useRef(true);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      previousPathRef.current = location.pathname;
      return;
    }

    if (previousPathRef.current === location.pathname) return;
    previousPathRef.current = location.pathname;

    const timeoutId = setTimeout(() => {
      const mainHeading = document.querySelector('main h1, #main-content h1, [role="main"] h1');
      if (mainHeading instanceof HTMLElement) {
        const hadTabIndex = mainHeading.hasAttribute('tabindex');
        const originalTabIndex = mainHeading.getAttribute('tabindex');
        mainHeading.setAttribute('tabindex', '-1');
        mainHeading.focus();
        if (!hadTabIndex) mainHeading.removeAttribute('tabindex');
        else if (originalTabIndex !== null) mainHeading.setAttribute('tabindex', originalTabIndex);
      } else {
        const mainContent = document.getElementById('main-content') || document.querySelector('main');
        if (mainContent instanceof HTMLElement) {
          const hadTabIndex = mainContent.hasAttribute('tabindex');
          const originalTabIndex = mainContent.getAttribute('tabindex');
          mainContent.setAttribute('tabindex', '-1');
          mainContent.focus();
          if (!hadTabIndex) mainContent.removeAttribute('tabindex');
          else if (originalTabIndex !== null) mainContent.setAttribute('tabindex', originalTabIndex);
        }
      }

      announceRouteChange(getRouteDisplayName(location.pathname));
    }, 100);

    return () => clearTimeout(timeoutId);
  }, [location.pathname, announceRouteChange]);
}

export function FocusManager() {
  useFocusOnRouteChange();
  return null;
}

// ============================================================================
// Keyboard Navigation Helpers
// ============================================================================

export function useFocusTrap(containerRef: React.RefObject<HTMLElement | null>, enabled: boolean = true) {
  useEffect(() => {
    if (!enabled || !containerRef.current) return;

    const container = containerRef.current;
    const focusableElements = container.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    );

    const firstElement = focusableElements[0];
    const lastElement = focusableElements[focusableElements.length - 1];

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      if (e.shiftKey) {
        if (document.activeElement === firstElement) {
          e.preventDefault();
          lastElement?.focus();
        }
      } else {
        if (document.activeElement === lastElement) {
          e.preventDefault();
          firstElement?.focus();
        }
      }
    };

    container.addEventListener('keydown', handleKeyDown);
    firstElement?.focus();

    return () => container.removeEventListener('keydown', handleKeyDown);
  }, [containerRef, enabled]);
}

export function useEscapeKey(onEscape: () => void, enabled: boolean = true) {
  useEffect(() => {
    if (!enabled) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onEscape();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onEscape, enabled]);
}

// ============================================================================
// Loading and Progress Announcements
// ============================================================================

export function useLoadingAnnouncement(
  isLoading: boolean,
  loadingMessage: string = 'Loading',
  completeMessage: string = 'Content loaded',
) {
  const { announce } = useAnnounce();
  const wasLoadingRef = useRef(isLoading);

  useEffect(() => {
    if (isLoading && !wasLoadingRef.current) announce(loadingMessage, 'polite');
    else if (!isLoading && wasLoadingRef.current) announce(completeMessage, 'polite');
    wasLoadingRef.current = isLoading;
  }, [isLoading, loadingMessage, completeMessage, announce]);
}

export function useProgressAnnouncement(progress: number, label: string = 'Progress') {
  const { announce } = useAnnounce();
  const lastAnnouncedRef = useRef<number>(-1);

  useEffect(() => {
    const milestones = [0, 25, 50, 75, 100];
    const currentMilestone = [...milestones].reverse().find((m: number) => progress >= m) ?? 0;

    if (currentMilestone > lastAnnouncedRef.current) {
      lastAnnouncedRef.current = currentMilestone;
      if (currentMilestone === 100) {
        announce(`${label} complete`, 'polite');
      } else {
        announce(`${label}: ${currentMilestone}%`, 'polite');
      }
    }
  }, [progress, label, announce]);
}
