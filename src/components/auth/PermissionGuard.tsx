// PermissionGuard + AdminGuard (T-34).
//
// Adapted from sketch-portal/src/components/PermissionGuard.tsx with a
// few Nexvert-specific changes:
//   - `AdminGuard` checks `hasSystemRole` instead of sketch's
//     `canAccessAdmin` (which was a role string check). Nexvert ties
//     admin access to having any system role (super_admin / admin) since
//     `ADMIN_ACCESS` is the canonical permission key.
//   - Uses lucide Loader2 instead of an inline spinner div.
//
// Usage:
//   <PermissionGuard permission={PERMISSIONS.USERS_VIEW}>...</PermissionGuard>
//   <PermissionGuard permission={[...]} requireAll>...</PermissionGuard>
//   <AdminGuard fallback={<Unauthorized/>}>...</AdminGuard>

import type { ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { usePermissions } from '@/hooks/usePermissions';
import type { PermissionKey } from '@/lib/permissions';

interface PermissionGuardProps {
  /** Required permission(s). If array, OR logic by default (use `requireAll` for AND). */
  permission: PermissionKey | PermissionKey[] | string | string[];
  requireAll?: boolean;
  children: ReactNode;
  fallback?: ReactNode;
  /** Show a spinner while permissions are loading. Default false (hides until ready). */
  showLoading?: boolean;
}

export function PermissionGuard({
  permission,
  requireAll = false,
  children,
  fallback = null,
  showLoading = false,
}: PermissionGuardProps) {
  const { hasPermission, hasAnyPermission, hasAllPermissions, isLoading } = usePermissions();

  if (isLoading) {
    if (showLoading) {
      return (
        <div className="flex items-center justify-center p-4">
          <Loader2 className="h-5 w-5 animate-spin text-primary" aria-hidden="true" />
        </div>
      );
    }
    // Default: render nothing while loading so we don't flash gated content.
    return null;
  }

  const list = (Array.isArray(permission) ? permission : [permission]) as Array<PermissionKey | string>;
  const hasAccess = requireAll
    ? hasAllPermissions(list)
    : list.length === 1
      ? hasPermission(list[0]!)
      : hasAnyPermission(list);

  if (!hasAccess) return <>{fallback}</>;
  return <>{children}</>;
}

export function AdminGuard({
  children,
  fallback = null,
  showLoading = false,
}: {
  children: ReactNode;
  fallback?: ReactNode;
  showLoading?: boolean;
}) {
  const { hasSystemRole, isLoading } = usePermissions();

  if (isLoading) {
    if (showLoading) {
      return (
        <div className="flex items-center justify-center p-4">
          <Loader2 className="h-5 w-5 animate-spin text-primary" aria-hidden="true" />
        </div>
      );
    }
    return null;
  }

  if (!hasSystemRole) return <>{fallback}</>;
  return <>{children}</>;
}
