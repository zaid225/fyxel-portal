// useSessionExpiry (T-31, extended in T-AUTH-09).
//
// Adapted from sketch-portal/src/hooks/useSessionExpiry.ts. Stripped the
// canvas-recovery call (`saveCanvasForRecovery`) — sketch-product specific.
// Replaced `isSessionExpiredError` with a minimal inline check that matches
// the Nexvert backend's 401 envelope (success:false + error.code === 'UNAUTHORIZED').
//
// T-AUTH-09 extension (PRD-13 §8 "Session recovery flow"):
//   - Subscribes once to the `session.expired` event emitted by `lib/api.ts`
//     when a backend response carries 401 OR error.code === 'UNAUTHORIZED'.
//   - On a Public route (per the `publicPathPrefixes` option supplied by the
//     mounting App), the signal is dropped — public-route 401s are not a
//     "session expired" event; they're just "unauthenticated, as expected".
//   - On a Protected route the hook (a) shows a non-modal toast, (b) calls
//     the `onExpiry` callback to drop FE state (Clerk sign-out + authStore
//     reset + TanStack Query cache clear), and (c) hard-navigates to the
//     repo's login path with `?from=<pathAtExpiry>` via `window.location.assign`
//     so any in-flight requests holding the dead token are killed and Clerk's
//     client starts with a clean slate.
//   - The legacy imperative `checkAndHandleExpiry(err)` API is preserved for
//     call sites that catch the ApiError synchronously and want to forward it.
//
// This file is intentionally byte-identical between nexvert-portal and
// nexvert-admin (RBAC mirror pattern; reuse-map §2). All per-repo
// configuration (login path, public-route list) is passed via options.

import { useEffect, useCallback, useRef } from 'react';
import { toast } from 'sonner';
import { eventBus } from '@/lib/eventBus';

export interface SessionExpiryOptions {
  /** Delay before auto-redirect to the login path. Default 5s. */
  redirectDelay?: number;
  /** Path of the repo's login route. Portal: `/login`. Admin: `/`. */
  loginPath?: string;
  /**
   * Paths that should NOT trigger the toast/redirect when an UNAUTHORIZED
   * response fires on them. Matches exact or prefix-with-trailing-slash
   * (so `/login` matches `/login/something` but `/login-alt` does NOT;
   * `/` is exact-match only by design — never treat root as a prefix).
   */
  publicPathPrefixes?: readonly string[];
  /**
   * Cleanup callback fired alongside the toast. The caller wires this up
   * to do Clerk `signOut()` + Zustand `authStore.logout()` + TanStack
   * `queryClient.clear()` (PRD-13 §8 bullet list). Async OK — the redirect
   * doesn't wait for it because `window.location.assign` replaces the document.
   */
  onExpiry?: () => Promise<void> | void;
}

// Minimal session-expiry detector for the Nexvert API envelope.
function isSessionExpiredError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  // Axios-style: err.response.data.error.code
  const maybeResponse = (err as { response?: { status?: number; data?: unknown } }).response;
  if (maybeResponse?.status === 401) return true;
  const data = maybeResponse?.data as { success?: boolean; error?: { code?: string } } | undefined;
  if (data && data.success === false && data.error?.code === 'UNAUTHORIZED') return true;
  // Fetch-style: { status, code }
  const direct = err as { status?: number; code?: string };
  if (direct.status === 401) return true;
  if (direct.code === 'UNAUTHORIZED') return true;
  return false;
}

function isPublicPath(path: string, prefixes: readonly string[]): boolean {
  if (prefixes.length === 0) return false;
  // String.split always yields at least one element, so the bracket-access is
  // safe — but TS doesn't model that. Fall back to the original path defensively.
  const cleanPath = (path.split('?')[0] ?? path).split('#')[0] ?? path;
  return prefixes.some((p) => {
    if (cleanPath === p) return true;
    if (p === '/') return false; // exact-match only; root must not match every path
    return cleanPath.startsWith(`${p}/`);
  });
}

function buildLoginUrl(loginPath: string, from: string): string {
  // No `from=` if we have no usable origin, or if it would redirect into the login page itself.
  if (!from || from === loginPath || from.startsWith(`${loginPath}?`)) return loginPath;
  return `${loginPath}?from=${encodeURIComponent(from)}`;
}

const AUTH_STORAGE_KEY = 'nexvert-auth';

export function useSessionExpiry(options: SessionExpiryOptions = {}) {
  const {
    redirectDelay = 5000,
    loginPath = '/login',
    publicPathPrefixes = [],
    onExpiry,
  } = options;

  const isHandlingRef = useRef(false);
  const redirectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Stash latest options in a ref so the event-bus subscription (whose
  // closure captures the *first* render's values) reads current settings
  // each time without needing to re-subscribe on every render.
  const optsRef = useRef({ redirectDelay, loginPath, publicPathPrefixes, onExpiry });
  useEffect(() => {
    optsRef.current = { redirectDelay, loginPath, publicPathPrefixes, onExpiry };
  }, [redirectDelay, loginPath, publicPathPrefixes, onExpiry]);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) {
        clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  const doRedirect = useCallback((pathAtExpiry: string) => {
    if (redirectTimerRef.current) {
      clearTimeout(redirectTimerRef.current);
      redirectTimerRef.current = null;
    }
    // Defensive: also strip legacy localStorage key in case the cleanup callback was a no-op.
    try {
      localStorage.removeItem(AUTH_STORAGE_KEY);
    } catch {
      // ignore — best-effort
    }
    const url = buildLoginUrl(optsRef.current.loginPath, pathAtExpiry);
    if (typeof window !== 'undefined') {
      // window.location.assign (NOT React Router navigate) per PRD-13 §8 —
      // forces a full document refresh, killing in-flight requests holding
      // the dead token and giving Clerk's client a clean slate.
      window.location.assign(url);
    }
  }, []);

  const handleSessionExpiry = useCallback(
    (pathAtExpiry?: string) => {
      const opts = optsRef.current;
      const path =
        pathAtExpiry ??
        (typeof window !== 'undefined'
          ? window.location.pathname + window.location.search
          : '/');

      // Public-route expiry is not a "session expired" UX event — bail.
      if (isPublicPath(path, opts.publicPathPrefixes)) return;

      if (isHandlingRef.current) return;
      isHandlingRef.current = true;

      toast.error('Your session expired. Please sign in again.', {
        duration: opts.redirectDelay,
        action: {
          label: 'Sign in now',
          onClick: () => doRedirect(path),
        },
      });

      // Kick off cleanup (clerk.signOut + authStore.logout + queryClient.clear)
      // in parallel with the toast. The redirect doesn't await this — the
      // full-page reload from window.location.assign will tear everything
      // down regardless. We just want to start signOut early so any retry
      // request fired before the redirect lands carries no token.
      Promise.resolve(opts.onExpiry?.()).catch((e) => {
        // eslint-disable-next-line no-console
        console.error('[useSessionExpiry] onExpiry handler failed:', e);
      });

      redirectTimerRef.current = setTimeout(() => doRedirect(path), opts.redirectDelay);
    },
    [doRedirect],
  );

  // Subscribe to the global `session.expired` event fired by lib/api.ts
  // whenever a response carries 401 OR error.code === 'UNAUTHORIZED'.
  // (T-AUTH-09; PRD-13 §8.)
  useEffect(() => {
    return eventBus.on('session.expired', ({ pathAtExpiry }) => {
      handleSessionExpiry(pathAtExpiry);
    });
  }, [handleSessionExpiry]);

  const checkAndHandleExpiry = useCallback(
    (error: unknown): boolean => {
      if (isSessionExpiredError(error)) {
        handleSessionExpiry();
        return true;
      }
      return false;
    },
    [handleSessionExpiry],
  );

  return {
    handleSessionExpiry,
    checkAndHandleExpiry,
  };
}
