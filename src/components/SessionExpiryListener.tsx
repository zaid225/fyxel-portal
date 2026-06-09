// SessionExpiryListener (T-AUTH-09).
//
// Mount-once component that subscribes the `useSessionExpiry` hook to the
// `session.expired` event fired by `lib/api.ts` whenever a backend response
// carries 401 or error.code === 'UNAUTHORIZED' (PRD-13 §8).
//
// Why a dedicated component rather than calling the hook from App() directly:
//   - keeps the hook subscription idempotent (mounted in exactly one spot)
//   - co-locates the portal-specific config (loginPath, public-path list)
//     so the hook itself stays byte-identical with the admin copy
//   - sidesteps re-running the listener subscription on every App() render
//
// Rendered inside the BrowserRouter + ClerkProvider tree (App.tsx), so the
// hook can use `useNavigate` (well — it doesn't, by design; we use
// `window.location.assign`) and can talk to Clerk via `useAuth`'s `logout()`.

import { useCallback } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useSessionExpiry } from '@/hooks/useSessionExpiry';

// Public route prefixes for the portal. Used to suppress the toast/redirect
// when a 401 lands on a route the user is allowed to be on without a session.
// Keep in sync with the public-route tree in `App.tsx`.
const PORTAL_PUBLIC_PATHS: readonly string[] = [
  '/',
  '/login',
  '/signup',
  '/register',
  '/verify-email',
  // Post-OAuth landing: the Clerk session is still settling here while
  // `POST /api/users/initialize` runs JIT provisioning. A transient 401 on
  // this transitional route must NOT trigger a "session expired" sign-out —
  // doing so destroys the session the user just created and bounces them back
  // to /login mid-login. If the session is genuinely dead, the subsequent
  // /dashboard load (a protected route) surfaces the expiry correctly.
  '/verify-user',
  '/forgot-password',
  '/reset-password',
  '/sso-callback',
  '/privacy',
  '/terms',
  '/not-found',
];

export function SessionExpiryListener() {
  const { logout } = useAuth();

  // Fires Clerk signOut + clears Zustand authStore + clears TanStack Query cache
  // (the `logout()` from useAuth already does all three).
  const handleExpiry = useCallback(async () => {
    await logout();
  }, [logout]);

  useSessionExpiry({
    loginPath: '/login',
    publicPathPrefixes: PORTAL_PUBLIC_PATHS,
    onExpiry: handleExpiry,
  });

  return null;
}
