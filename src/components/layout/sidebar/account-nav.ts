// Account nav config (sidebar PRD §6.10).
//
// Static account/billing pages. Rendered by `StaticNav` as the bottom
// group of the sidebar.
//
// 2026-06-02 user-reported gap: only "Settings" + "Billing" were exposed
// here originally; the user wanted faster access to Profile, Preferences,
// and Reports from the sidebar (they were only reachable from the avatar
// dropdown). Expanded to surface every signed-in account destination.

import { CreditCard, Flag, Link2, Palette, Settings, User as UserIcon } from 'lucide-react';
import type { StaticNavItem } from './StaticNav';

export const ACCOUNT_NAV: StaticNavItem[] = [
  { title: 'Profile', i18nKey: 'item.profile', href: '/settings/profile', icon: UserIcon },
  { title: 'Preferences', i18nKey: 'item.preferences', href: '/settings/preferences', icon: Palette },
  { title: 'Settings', i18nKey: 'item.settings', href: '/settings/account', icon: Settings },
  { title: 'My reports', i18nKey: 'item.my_reports', href: '/reports', icon: Flag },
  { title: 'My shares', i18nKey: 'item.my_shares', href: '/shares', icon: Link2 },
  { title: 'Billing', i18nKey: 'item.billing', href: '/billing', icon: CreditCard },
];
