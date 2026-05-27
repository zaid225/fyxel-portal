// ProtectedRoute (T-40).
//
// References sitewarming-user-portal ProtectedRoute pattern (from prior
// research). Two usage shapes:
//
//   1) Layout/wrapper:
//        <Route element={<ProtectedRoute />}>
//          <Route element={<Layout />}>...</Route>
//        </Route>
//      Requires auth only. Renders Outlet for nested routes.
//
//   2) Per-page gate:
//        <Route element={<ProtectedRoute requires={PERMISSIONS.TOOLS_RUN} />}>
//          <Route path="..." element={<Page />} />
//        </Route>
//      Adds a permission gate on top of auth.

import { Loader2 } from 'lucide-react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { usePermissions } from '@/hooks/usePermissions';
import type { PermissionKey } from '@/lib/permissions';

interface ProtectedRouteProps {
  /** Single-key gate — user must hold this exact permission. */
  requires?: PermissionKey;
  /** Any-of gate — user must hold AT LEAST ONE. Ignored if `requires` is set. */
  requiresAny?: PermissionKey[];
}

function FullPageSpinner({ label = 'Loading...' }: { label?: string }) {
  return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="text-center">
        <Loader2 className="mx-auto h-8 w-8 animate-spin text-primary mb-2" aria-hidden="true" />
        <p className="text-sm text-muted-foreground">{label}</p>
      </div>
    </div>
  );
}

export function ProtectedRoute({ requires, requiresAny }: ProtectedRouteProps = {}) {
  const { isAuthenticated, isLoading: authLoading, clerkLoaded } = useAuth();
  const location = useLocation();
  const { hasPermission, hasAnyPermission, isLoading: permsLoading } = usePermissions();

  if (!clerkLoaded || authLoading) {
    return <FullPageSpinner />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  // Auth-only mode (no permission gate).
  const gateActive = !!requires || (Array.isArray(requiresAny) && requiresAny.length > 0);
  if (!gateActive) return <Outlet />;

  if (permsLoading) {
    return <FullPageSpinner label="Verifying permissions..." />;
  }

  const allowed = requires
    ? hasPermission(requires)
    : requiresAny && requiresAny.length > 0
      ? hasAnyPermission(requiresAny)
      : true;

  if (!allowed) {
    return (
      <div className="min-h-screen flex items-center justify-center p-8">
        <div className="text-center max-w-md">
          <h1 className="text-2xl font-semibold mb-2">Permission required</h1>
          <p className="text-muted-foreground">You don't have access to this page. Contact your administrator if you think this is a mistake.</p>
        </div>
      </div>
    );
  }

  return <Outlet />;
}
