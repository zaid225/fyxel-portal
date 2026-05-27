// usePermissions (T-33).
//
// Adapted from sketch-portal/src/hooks/usePermissions.ts. The Nexvert
// backend exposes the locked /api/me contract (T-21):
//
//   { success: true,
//     user: { id, email, firstName, lastName },
//     roles: string[],
//     permissions: string[],
//     isSuperAdmin: boolean }
//
// We mirror that response shape directly. The string permissions are
// PERMISSIONS.X values from src/lib/permissions.ts (the byte-identical
// cross-repo file).
//
// IMPORTANT: this query is NOT persisted in TanStack Query persist (when
// we wire persist in a follow-up). RBAC changes must propagate within one
// load — same rule as sitewarming's persist exclude.

import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { api, ApiError } from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';
import type { PermissionKey } from '@/lib/permissions';

export interface MeResponse {
  success: true;
  user: {
    id: string;
    email: string;
    firstName?: string;
    lastName?: string;
  };
  roles: string[];
  permissions: string[];
  isSuperAdmin: boolean;
}

export const ME_QUERY_KEY = ['me'] as const;

export function usePermissions() {
  const { getAuthToken, isAuthenticated, clerkLoaded } = useAuth();
  const setSyncAttempted = useAuthStore((s) => s.setSyncAttempted);
  const setUser = useAuthStore((s) => s.setUser);

  const query = useQuery<MeResponse, ApiError>({
    queryKey: ME_QUERY_KEY,
    queryFn: async () => {
      const token = await getAuthToken();
      if (!token) throw new ApiError(401, 'UNAUTHORIZED', 'No Clerk token available');
      return api.get<MeResponse>('/api/me', { token });
    },
    enabled: clerkLoaded && isAuthenticated,
    // 5 min: RBAC changes propagate within this window without a hard reload.
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    // Don't retry 401/403 — almost always indicates the Clerk webhook
    // hasn't yet provisioned the user; FE shows a clear "please reload" CTA.
    retry: (failureCount, error) => {
      if (error.status === 401 || error.status === 403) return false;
      return failureCount < 1;
    },
  });

  // Mirror server-side user into the store + flip syncAttempted on settle.
  useEffect(() => {
    if (query.data) {
      setUser({
        id: query.data.user.id,
        email: query.data.user.email,
        firstName: query.data.user.firstName,
        lastName: query.data.user.lastName,
      });
      setSyncAttempted(true);
    } else if (query.isError) {
      setSyncAttempted(true);
    }
  }, [query.data, query.isError, setUser, setSyncAttempted]);

  const permissions = query.data?.permissions ?? [];
  const roles = query.data?.roles ?? [];
  const isSuperAdmin = query.data?.isSuperAdmin ?? false;
  /** Convenience: true if the user holds any system role at all. */
  const hasSystemRole = roles.length > 0 && (isSuperAdmin || roles.some((r) => r === 'super_admin' || r === 'admin'));

  const hasPermission = (key: PermissionKey | string): boolean => {
    if (isSuperAdmin) return true;
    return permissions.includes(key);
  };

  const hasAnyPermission = (keys: Array<PermissionKey | string>): boolean => {
    if (isSuperAdmin) return true;
    return keys.some((k) => permissions.includes(k));
  };

  const hasAllPermissions = (keys: Array<PermissionKey | string>): boolean => {
    if (isSuperAdmin) return true;
    return keys.every((k) => permissions.includes(k));
  };

  const hasRole = (role: string): boolean => {
    if (isSuperAdmin) return true;
    return roles.includes(role);
  };

  return {
    permissions,
    roles,
    isSuperAdmin,
    hasSystemRole,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
    hasPermission,
    hasAnyPermission,
    hasAllPermissions,
    hasRole,
  };
}
