// Admin nav config (in-portal operator surfaces).
//
// These are the in-SPA admin pages that live in THIS portal (unlike the
// separate fyxel-admin console linked from the avatar dropdown). They are
// rendered by `AdminNav` only for users with admin.access (or a system
// role), following the same existence-hiding contract as ChatNav — a
// non-admin never sees the group at all.

import { BarChart3, Activity, MonitorPlay } from 'lucide-react';
import type { StaticNavItem } from './StaticNav';

export const ADMIN_NAV: StaticNavItem[] = [
  { title: 'Financials', i18nKey: 'item.adminFinance', href: '/admin/finance', icon: BarChart3 },
  { title: 'Activity', i18nKey: 'item.adminActivity', href: '/admin/activity', icon: Activity },
  { title: 'Sessions', i18nKey: 'item.adminSessions', href: '/admin/sessions', icon: MonitorPlay },
];
