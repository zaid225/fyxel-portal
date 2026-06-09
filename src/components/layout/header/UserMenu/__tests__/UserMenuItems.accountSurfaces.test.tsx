// Regression tests for the 2026-06-02 product reversal: the user moved
// the Account group OUT of the sidebar and asked for ALL 5 destinations
// (Profile, Preferences, Settings, My reports, Billing) to live in the
// avatar dropdown. These tests pin the desktop `<UserMenuItems>` body so
// a future refactor that drops one of the items fails loudly.
//
// We mock all of UserMenuItems' upstream hooks (Clerk, permissions,
// router, telemetry) at the module-import boundary so the test renders
// the items list in isolation without standing up the full Header tree.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

// ── Mock all hooks the component pulls in ───────────────────────────
const permState = { hasPermission: (_: string) => false, hasSystemRole: false };

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ logout: vi.fn() }),
}));
vi.mock('@/hooks/usePermissions', () => ({
  usePermissions: () => permState,
}));
vi.mock('@/hooks/useEmailVerification', () => ({
  useEmailVerification: () => ({ isUnverified: false, isLoaded: true }),
}));
vi.mock('@clerk/clerk-react', () => ({
  useClerk: () => ({}),
}));
vi.mock('@/lib/telemetry', () => ({
  telemetry: { profileMenuItemClicked: vi.fn() },
}));

// WorkspaceSwitcher + ThemeInlineGroup are full sub-trees we don't care
// to render here — they're tested elsewhere. Replace with no-op stubs.
vi.mock('@/components/layout/header/UserMenu/WorkspaceSwitcher', () => ({
  WorkspaceSwitcher: () => null,
}));
vi.mock('@/components/layout/header/UserMenu/ThemeInlineGroup', () => ({
  ThemeInlineGroup: () => null,
}));

import { UserMenuItems } from '@/components/layout/header/UserMenu/UserMenuItems';
// We render UserMenuItems INSIDE a Radix DropdownMenu+Content so the
// nested DropdownMenuItem nodes mount their portals into a stable parent.
// MemoryRouter is required because every menu item is a <Link>.
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';

function renderMenu() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <DropdownMenu defaultOpen>
        <DropdownMenuTrigger>open</DropdownMenuTrigger>
        <DropdownMenuContent>
          <UserMenuItems />
        </DropdownMenuContent>
      </DropdownMenu>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  permState.hasPermission = (_: string) => false;
  permState.hasSystemRole = false;
});

describe('UserMenuItems — Account surfaces present in dropdown (2026-06-02)', () => {
  it('renders Profile linking to /settings/profile', () => {
    renderMenu();
    const profile = screen.getByRole('menuitem', { name: /Profile/i });
    expect(profile).toBeInTheDocument();
    // Radix DropdownMenuItem + asChild + Link means the menuitem element
    // IS the <a> (no nested <a>). Query href directly.
    expect(profile.getAttribute('href')).toBe('/settings/profile');
  });

  it('renders Preferences linking to /settings/preferences', () => {
    renderMenu();
    const item = screen.getByRole('menuitem', { name: /Preferences/i });
    expect(item).toBeInTheDocument();
    expect(item.getAttribute('href')).toBe('/settings/preferences');
  });

  it('renders Settings linking to /settings/account', () => {
    renderMenu();
    const item = screen.getByRole('menuitem', { name: /^Settings$/i });
    expect(item).toBeInTheDocument();
    expect(item.getAttribute('href')).toBe('/settings/account');
  });

  it('renders "My reports" linking to /reports', () => {
    renderMenu();
    const item = screen.getByRole('menuitem', { name: /My reports/i });
    expect(item).toBeInTheDocument();
    expect(item.getAttribute('href')).toBe('/reports');
  });

  it('hides Billing when the user has no BILLING_VIEW permission', () => {
    permState.hasPermission = () => false;
    renderMenu();
    expect(screen.queryByRole('menuitem', { name: /Billing/i })).toBeNull();
  });

  it('renders Billing when the user has BILLING_VIEW permission', () => {
    // PERMISSIONS.BILLING_VIEW resolves to the string 'billing.view' in
    // src/lib/permissions.ts — match on the value, not the constant name.
    permState.hasPermission = (p: string) => p === 'billing.view';
    renderMenu();
    expect(screen.getByRole('menuitem', { name: /Billing/i })).toBeInTheDocument();
  });

  it('orders the 5 account items Profile → Preferences → Settings → My reports → Billing', () => {
    permState.hasPermission = (p: string) => p === 'billing.view';
    renderMenu();

    const items = screen.getAllByRole('menuitem');
    const labels = items.map((el) => el.textContent ?? '');

    const profileIdx = labels.findIndex((s) => /^Profile/.test(s));
    const prefIdx = labels.findIndex((s) => /^Preferences/.test(s));
    const settingsIdx = labels.findIndex((s) => /^Settings$/.test(s));
    const myReportsIdx = labels.findIndex((s) => /^My reports/.test(s));
    const billingIdx = labels.findIndex((s) => /^Billing/.test(s));

    expect(profileIdx).toBeGreaterThanOrEqual(0);
    expect(prefIdx).toBeGreaterThan(profileIdx);
    expect(settingsIdx).toBeGreaterThan(prefIdx);
    expect(myReportsIdx).toBeGreaterThan(settingsIdx);
    expect(billingIdx).toBeGreaterThan(myReportsIdx);
  });
});
