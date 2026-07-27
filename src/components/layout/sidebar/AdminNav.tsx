// AdminNav — in-portal admin surfaces (Financials / Activity / Sessions).
//
// Renders NOTHING for non-admin users. Gating mirrors the app's admin
// entry points: a system role (super_admin / admin) OR the `admin.access`
// permission. `usePermissions()` reads the cached `/api/me` — no extra
// request fires, so the group stays invisible per the existence-hiding
// contract (same as ChatNav). Links target the in-SPA `/admin/*` routes
// that ProtectedRoute already gates by ADMIN_ACCESS/BILLING_VIEW.

import { usePermissions } from '@/hooks/usePermissions';
import { PERMISSIONS } from '@/lib/permissions';
import { StaticNav } from './StaticNav';
import { ADMIN_NAV } from './admin-nav';

interface AdminNavProps {
  onNavigate?: () => void;
  collapsed?: boolean;
}

export function AdminNav({ onNavigate, collapsed = false }: AdminNavProps) {
  const { hasSystemRole, hasPermission } = usePermissions();
  const canSeeAdmin = hasSystemRole || hasPermission(PERMISSIONS.ADMIN_ACCESS);
  if (!canSeeAdmin) return null;
  return (
    <StaticNav
      fallback="Admin"
      i18nKey="group.admin"
      items={ADMIN_NAV}
      onNavigate={onNavigate}
      collapsed={collapsed}
    />
  );
}
