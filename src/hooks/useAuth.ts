// useAuth (T-32 — slim Nexvert).
//
// Heavily slimmed vs sketch-portal/src/hooks/useAuth.ts. Nexvert MVP is
// single-user, no org / team / subscription. The Clerk webhook (T-22)
// handles user provisioning server-side, so there's no syncUser POST to
// the backend here. The /api/me fetch happens inside `usePermissions`
// (T-33) so we don't double-fetch.
//
// This hook is essentially a thin wrapper around Clerk's hooks +
// authStore for FE convenience, plus a single side effect that mirrors
// Clerk's `isSignedIn` into the store so consumers can do
// `useAuthStore((s) => s.isAuthenticated)` synchronously.

import { useCallback, useEffect } from 'react';
import { useAuth as useClerkAuth, useUser } from '@clerk/clerk-react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/stores/authStore';

export function useAuth() {
  const { isLoaded: clerkLoaded, isSignedIn, getToken, signOut: clerkSignOut } = useClerkAuth();
  const { user: clerkUser, isLoaded: userLoaded } = useUser();
  const queryClient = useQueryClient();

  const { user, hasSyncAttempted, setUser, setLoading, setSyncAttempted, logout: storeLogout } = useAuthStore();

  // Mirror Clerk's lifecycle into the store. We DON'T populate the full
  // user from Clerk — that comes from /api/me via usePermissions. We only
  // mirror the minimum so `isAuthenticated` is correct.
  useEffect(() => {
    if (!clerkLoaded || !userLoaded) return;

    if (isSignedIn && clerkUser) {
      // If the store doesn't have a user yet, populate the minimum so the
      // header etc. can show *something* while /api/me is in flight.
      const existing = useAuthStore.getState().user;
      if (!existing || existing.id !== clerkUser.id) {
        setUser({
          id: clerkUser.id,
          email: clerkUser.primaryEmailAddress?.emailAddress ?? '',
          firstName: clerkUser.firstName ?? undefined,
          lastName: clerkUser.lastName ?? undefined,
        });
      }
      setLoading(false);
    } else {
      storeLogout();
      setLoading(false);
      setSyncAttempted(false);
    }
  }, [clerkLoaded, userLoaded, isSignedIn, clerkUser, setUser, setLoading, setSyncAttempted, storeLogout]);

  const getAuthToken = useCallback(async (): Promise<string | null> => {
    try {
      return await getToken();
    } catch {
      return null;
    }
  }, [getToken]);

  const logout = useCallback(async () => {
    try {
      storeLogout();
      // Clear TanStack Query cache so previous user's data doesn't leak.
      queryClient.clear();
      await clerkSignOut();
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('Error signing out:', err);
      storeLogout();
      queryClient.clear();
    }
  }, [clerkSignOut, storeLogout, queryClient]);

  return {
    // State
    user,
    isAuthenticated: isSignedIn ?? false,
    /** True while Clerk is initializing OR we're signed in but haven't called /api/me yet. */
    isLoading: !clerkLoaded || !userLoaded || (!!isSignedIn && !user && !hasSyncAttempted),
    hasSyncAttempted,
    clerkUser,
    clerkLoaded,

    // Actions
    getAuthToken,
    logout,
  };
}

/**
 * Convenience hook to gate a component on auth.
 * Returns `{ isAuthenticated, isLoading }`. Caller decides what to render.
 */
export function useRequireAuth() {
  const { isAuthenticated, isLoading } = useAuth();
  return { isAuthenticated, isLoading };
}
