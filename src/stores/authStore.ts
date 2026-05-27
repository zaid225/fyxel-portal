// authStore (T-35).
//
// Adapted from sketch-portal/src/stores/authStore.ts. Heavily slimmed
// for Nexvert MVP per reuse-map risk #10 (single-user model). Dropped:
//   - org / org list / org switching
//   - subscription / plan
//   - role enum + ROLE_PERMISSIONS map (server-side now via /api/me)
//   - moderation status
//   - session cache (instant hydration cache)
//   - role-based ADMIN_PERMISSIONS map (server-side)
//   - hasPermission helper here (lives in usePermissions hook instead)
//
// What's kept:
//   - User shape minus org/sub fields
//   - setUser / setLoading / setSyncAttempted / logout
//   - Persisted ONLY: the user object's id + status (so we can show a
//     skeleton during reload before /api/me returns)
//   - Persist `version` field from day one (reuse-map risk #7)
//
// IMPORTANT: This store does NOT persist the full user or permissions —
// those are always re-fetched on load via /api/me so RBAC changes propagate
// within one request (same rule as sitewarming's TanStack Query persist exclude).

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type UserStatus = 'active' | 'inactive' | 'pending' | 'suspended' | 'banned';

export interface User {
  id: string;
  email: string;
  firstName?: string;
  lastName?: string;
  status?: UserStatus;
}

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  /** True once /api/me has been attempted (success OR failure). */
  hasSyncAttempted: boolean;

  // Actions
  setUser: (user: User | null) => void;
  setLoading: (loading: boolean) => void;
  setSyncAttempted: (attempted: boolean) => void;
  updateUser: (updates: Partial<User>) => void;
  logout: () => void;
}

const STORAGE_KEY = 'nexvert-auth';
/** Bump when persisted shape changes. */
const PERSIST_VERSION = 1;

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      isAuthenticated: false,
      isLoading: true,
      hasSyncAttempted: false,

      setUser: (user) => set({ user, isAuthenticated: !!user }),
      setLoading: (isLoading) => set({ isLoading }),
      setSyncAttempted: (hasSyncAttempted) => set({ hasSyncAttempted }),
      updateUser: (updates) =>
        set({
          user: get().user ? { ...get().user!, ...updates } : null,
        }),
      logout: () =>
        set({
          user: null,
          isAuthenticated: false,
          isLoading: false,
          hasSyncAttempted: false,
        }),
    }),
    {
      name: STORAGE_KEY,
      version: PERSIST_VERSION,
      // Only persist the user.id + status so reload shows the right shell.
      // Never persist permissions/roles — those re-fetch on every load.
      partialize: (state) => ({
        user: state.user ? { id: state.user.id, email: state.user.email, status: state.user.status } : null,
      }),
    },
  ),
);

// ---------------------------------------------------------------------------
// Status helper hooks
// ---------------------------------------------------------------------------

export function useIsSuspended(): boolean {
  const user = useAuthStore((s) => s.user);
  if (!user) return false;
  return user.status === 'suspended' || user.status === 'banned';
}

export function useIsUserActive(): boolean {
  const user = useAuthStore((s) => s.user);
  if (!user) return false;
  return user.status === 'active';
}
