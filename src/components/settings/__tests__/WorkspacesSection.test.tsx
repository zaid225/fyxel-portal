// WorkspacesSection smoke tests (2026-06-03 user-requested feature).
//
// Workspaces are our CUSTOM organization model — not Clerk's
// `<Organization>` SDK. Data comes from `/api/me` (`useWorkspaces`),
// counts from `/api/me/nav-summary` (`useNavSummary`), and the active-org
// switch goes through Clerk's `setActive` (because the JWT is the
// single source of truth for the active context — see
// `useWorkspaces.ts` for the design notes).
//
// What this pins
// ─────────────────────────────────────────────────────────────────────────
//   1. Feature-flag gating: when `nx.orgs.enabled` is FALSE the section
//      renders the "coming soon" disabled card and never queries the
//      workspace data.
//   2. Personal row always renders. When `isPersonalActive` is true the
//      Activate button is replaced by an Active badge.
//   3. Each membership renders with name + role; the active one shows
//      the Active badge.
//   4. Clicking "Activate" on the personal row calls
//      `clerk.setActive({ organization: null })`. Clicking it on an
//      org row calls `clerk.setActive({ organization: <orgId> })`.
//   5. The pending-invitations panel reads the count from
//      `useNavSummary` and renders different copy for `> 0` vs `=== 0`.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const mockUseClerk = vi.fn();
vi.mock('@clerk/clerk-react', () => ({
  useClerk: () => mockUseClerk(),
}));

const mockUseFlag = vi.fn();
vi.mock('@/hooks/useFlag', () => ({
  useFlag: (key: string) => mockUseFlag(key),
}));

const mockUseWorkspaces = vi.fn();
vi.mock('@/hooks/useWorkspaces', () => ({
  useWorkspaces: () => mockUseWorkspaces(),
}));

const mockUseNavSummary = vi.fn();
vi.mock('@/hooks/useNavSummary', () => ({
  useNavSummary: () => mockUseNavSummary(),
}));

vi.mock('@/lib/accessibility', () => ({
  useAnnounce: () => ({ announce: vi.fn() }),
}));

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

import { WorkspacesSection } from '@/components/settings/WorkspacesSection';

interface MembershipFixture {
  id: string;
  slug: string;
  name: string;
  role: 'owner' | 'admin' | 'member';
  is_personal: false;
}

interface ActiveOrgFixture {
  id: string;
  slug: string;
  name: string;
  role: 'owner' | 'admin' | 'member';
  members_count: number;
  image_url: string | null;
}

function setup({
  flagOn = true,
  isLoaded = true,
  isPersonalActive = true,
  activeOrg = null,
  organizations = [],
  pendingInvitations = 0,
  setActive = vi.fn().mockResolvedValue(undefined),
}: {
  flagOn?: boolean;
  isLoaded?: boolean;
  isPersonalActive?: boolean;
  activeOrg?: ActiveOrgFixture | null;
  organizations?: MembershipFixture[];
  pendingInvitations?: number;
  setActive?: ReturnType<typeof vi.fn>;
} = {}) {
  mockUseFlag.mockImplementation((key: string) =>
    key === 'nx.orgs.enabled' ? flagOn : false,
  );
  mockUseClerk.mockReturnValue({ setActive });
  mockUseWorkspaces.mockReturnValue({
    isLoaded,
    isPersonalActive,
    activeOrg,
    organizations,
    personal: { id: 'personal_test' },
  });
  mockUseNavSummary.mockReturnValue({
    data: { pending_invitations: pendingInvitations },
  });
  return { setActive };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('WorkspacesSection — feature flag gating', () => {
  it('renders the disabled "coming soon" card when nx.orgs.enabled is false', () => {
    setup({ flagOn: false });
    render(<WorkspacesSection />);
    expect(screen.getByTestId('workspaces-disabled-card')).toBeInTheDocument();
    expect(screen.queryByTestId('workspaces-list')).not.toBeInTheDocument();
  });
});

describe('WorkspacesSection — enabled flag', () => {
  it('renders the personal row + each membership with role + member count when active', () => {
    setup({
      isPersonalActive: false,
      activeOrg: {
        id: 'org_a',
        slug: 'acme',
        name: 'Acme',
        role: 'admin',
        members_count: 7,
        image_url: null,
      },
      organizations: [
        { id: 'org_a', slug: 'acme', name: 'Acme', role: 'admin', is_personal: false },
        { id: 'org_b', slug: 'beta', name: 'Beta', role: 'member', is_personal: false },
      ],
    });
    render(<WorkspacesSection />);

    expect(screen.getByTestId('workspace-row-personal')).toBeInTheDocument();
    expect(screen.getByTestId('workspace-row-acme')).toBeInTheDocument();
    expect(screen.getByTestId('workspace-row-beta')).toBeInTheDocument();
    expect(screen.getByText('Acme')).toBeInTheDocument();
    // Active org shows role + member count
    expect(screen.getByText(/Admin · 7 members/)).toBeInTheDocument();
    // Non-active membership shows just the role
    expect(screen.getByText(/^Member$/)).toBeInTheDocument();
  });

  it('shows the Active badge on the personal row when no org is active', () => {
    setup({ isPersonalActive: true, activeOrg: null });
    render(<WorkspacesSection />);
    expect(
      screen.queryByTestId('workspace-activate-personal'),
    ).not.toBeInTheDocument();
  });

  it('switches to an org via clerk.setActive when its Activate button is clicked', async () => {
    const { setActive } = setup({
      isPersonalActive: true,
      activeOrg: null,
      organizations: [
        { id: 'org_a', slug: 'acme', name: 'Acme', role: 'admin', is_personal: false },
      ],
    });
    render(<WorkspacesSection />);

    fireEvent.click(screen.getByTestId('workspace-activate-acme'));
    await waitFor(() => {
      expect(setActive).toHaveBeenCalledTimes(1);
    });
    expect(setActive).toHaveBeenCalledWith({ organization: 'org_a' });
  });

  it('switches to personal via clerk.setActive(null) when the Activate button is clicked', async () => {
    const { setActive } = setup({
      isPersonalActive: false,
      activeOrg: {
        id: 'org_a',
        slug: 'acme',
        name: 'Acme',
        role: 'admin',
        members_count: 1,
        image_url: null,
      },
      organizations: [
        { id: 'org_a', slug: 'acme', name: 'Acme', role: 'admin', is_personal: false },
      ],
    });
    render(<WorkspacesSection />);

    fireEvent.click(screen.getByTestId('workspace-activate-personal'));
    await waitFor(() => {
      expect(setActive).toHaveBeenCalledTimes(1);
    });
    expect(setActive).toHaveBeenCalledWith({ organization: null });
  });

  it('shows the loading skeleton when /api/me has not yet resolved', () => {
    setup({ isLoaded: false });
    render(<WorkspacesSection />);
    expect(screen.getByTestId('workspaces-loading')).toBeInTheDocument();
  });

  it('shows the membership empty state when the user belongs to no orgs', () => {
    setup({ organizations: [] });
    render(<WorkspacesSection />);
    expect(
      screen.getByTestId('workspaces-empty-memberships'),
    ).toBeInTheDocument();
  });
});

describe('WorkspacesSection — pending invitations', () => {
  it('renders the pending-invitations panel when nav-summary count > 0', () => {
    setup({ pendingInvitations: 3 });
    render(<WorkspacesSection />);
    const panel = screen.getByTestId('workspaces-pending-invites');
    expect(panel).toBeInTheDocument();
    expect(panel.textContent).toMatch(/3 pending invitations/);
  });

  it('singular copy when there is exactly one pending invitation', () => {
    setup({ pendingInvitations: 1 });
    render(<WorkspacesSection />);
    const panel = screen.getByTestId('workspaces-pending-invites');
    // Match the singular form — `\b` won't work because `.textContent`
    // concatenates sibling <p> nodes without a space, so the next char
    // after `invitation` is another word char. Use a negative lookahead
    // instead to assert "invitation NOT followed by an 's'".
    expect(panel.textContent).toMatch(/1 pending invitation(?!s)/);
  });

  it('renders the empty copy when nav-summary reports zero pending', () => {
    setup({ pendingInvitations: 0 });
    render(<WorkspacesSection />);
    expect(screen.getByTestId('workspaces-empty-invites')).toBeInTheDocument();
    expect(
      screen.queryByTestId('workspaces-pending-invites'),
    ).not.toBeInTheDocument();
  });
});
