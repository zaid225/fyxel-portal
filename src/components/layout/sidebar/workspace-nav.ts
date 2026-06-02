// Workspace nav config (sidebar PRD §6.9).
//
// Static app-shell pages that never come from the tool registry. Rendered
// by `StaticNav` as the top group of the sidebar.

import { FileText, History, LayoutDashboard, Star } from 'lucide-react';
import type { StaticNavItem } from './StaticNav';

export const WORKSPACE_NAV: StaticNavItem[] = [
  // `end` so /dashboard isn't kept active by deeper /dashboard/* routes.
  { title: 'Dashboard', i18nKey: 'item.dashboard', href: '/dashboard', icon: LayoutDashboard, end: true },
  { title: 'Favorites', i18nKey: 'item.favorites', href: '/favorites', icon: Star },
  { title: 'Drafts', i18nKey: 'item.drafts', href: '/drafts', icon: FileText },
  { title: 'History', i18nKey: 'item.history', href: '/history', icon: History },
];
