// Account nav config (sidebar PRD §6.10).
//
// Static account/billing pages. Rendered by `StaticNav` as the bottom
// group of the sidebar.

import { CreditCard, Settings } from 'lucide-react';
import type { StaticNavItem } from './StaticNav';

export const ACCOUNT_NAV: StaticNavItem[] = [
  { title: 'Settings', i18nKey: 'item.settings', href: '/settings', icon: Settings },
  { title: 'Billing', i18nKey: 'item.billing', href: '/billing', icon: CreditCard },
];
