// Unit tests for the sidebar account-nav config + Sidebar tree shape.
//
// 2026-06-02 product reversal: the Account group was REMOVED from the
// sidebar per user request. The `ACCOUNT_NAV` constant is still exported
// because the avatar dropdown re-uses the same destinations (Profile,
// Preferences, Settings, My reports, Billing) and we want a single
// source of truth for the i18n keys + icons + hrefs. But the Sidebar
// tree must no longer render a `<StaticNav items={ACCOUNT_NAV} ...>`
// node. These tests pin both contracts so a future re-introduction of
// the sidebar Account group is intentional rather than accidental.

import { describe, it, expect } from 'vitest';
import { ACCOUNT_NAV } from '@/components/layout/sidebar/account-nav';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('ACCOUNT_NAV — shared destinations (consumed by avatar dropdown)', () => {
  it('exposes Profile + Preferences + Settings + My Reports + My Shares + Billing', () => {
    const hrefs = ACCOUNT_NAV.map((item) => item.href);
    expect(hrefs).toContain('/settings/profile');
    expect(hrefs).toContain('/settings/preferences');
    expect(hrefs).toContain('/settings/account');
    expect(hrefs).toContain('/reports');
    expect(hrefs).toContain('/shares');
    expect(hrefs).toContain('/billing');
  });

  it('every entry has a stable i18n key under nav.item.* namespace', () => {
    for (const item of ACCOUNT_NAV) {
      expect(item.i18nKey).toMatch(/^item\.[a-z_]+$/);
    }
  });

  it('every entry carries a Lucide icon component', () => {
    for (const item of ACCOUNT_NAV) {
      expect(item.icon).toBeDefined();
      expect(typeof item.icon).toBe('object'); // lucide-react components are forwardRef objects
    }
  });

  it('orders entries Profile → Preferences → Settings → Reports → Shares → Billing', () => {
    const ordered = ACCOUNT_NAV.map((i) => i.href);
    expect(ordered).toEqual([
      '/settings/profile',
      '/settings/preferences',
      '/settings/account',
      '/reports',
      '/shares',
      '/billing',
    ]);
  });
});

describe('Sidebar tree — Account group MUST NOT be mounted in the sidebar', () => {
  // Source-level guard: read the Sidebar.tsx file as text and assert that
  // it neither imports ACCOUNT_NAV nor renders a <StaticNav> with the
  // account group's i18n key. A render-tree test is overkill for a
  // constant absence; source-level assertions keep this fast (<10 ms)
  // and explicit about which line of the file is the contract.
  const sidebarSource = readFileSync(
    resolve(__dirname, '../Sidebar.tsx'),
    'utf-8',
  );

  it('does not import ACCOUNT_NAV', () => {
    expect(sidebarSource).not.toMatch(/import\s+\{\s*ACCOUNT_NAV\s*\}/);
  });

  it('does not reference the `group.account` i18n key', () => {
    expect(sidebarSource).not.toMatch(/group\.account/);
  });

  it('does not pass an `items={ACCOUNT_NAV}` prop', () => {
    expect(sidebarSource).not.toMatch(/items=\{ACCOUNT_NAV\}/);
  });
});
