// Tests for HeaderBell (T-278 wiring).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// useNavSummary is the only data dependency — stub it directly.
const navState = { data: null as null | { open_user_reports: number; pending_invitations: number; total_badge_count: number } };

vi.mock('@/hooks/useNavSummary', () => ({
  useNavSummary: () => ({
    data: navState.data,
    isPending: false,
    isError: false,
    isSuccess: navState.data !== null,
  }),
  NAV_SUMMARY_POLL_MS: 60_000,
}));

vi.mock('@clerk/clerk-react', () => ({
  useAuth: () => ({ isSignedIn: true, isLoaded: true, userId: 'u_1' }),
  useUser: () => ({ isSignedIn: true, isLoaded: true, user: null }),
}));

// Telemetry + announcer — stub both since neither matters to the test.
vi.mock('@/lib/telemetry', () => ({
  telemetry: { bellOpened: vi.fn() },
}));
vi.mock('@/lib/accessibility', () => ({
  useAnnounce: () => ({ announce: vi.fn() }),
}));

import { HeaderBell } from '../HeaderBell';

function renderBell() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <HeaderBell />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  navState.data = null;
});

describe('HeaderBell', () => {
  it('renders without a badge when the count is 0 (or data is still loading)', () => {
    navState.data = null;
    renderBell();
    expect(screen.getByTestId('header-bell-trigger')).toBeInTheDocument();
    expect(screen.queryByTestId('header-bell-badge')).not.toBeInTheDocument();
  });

  it('renders the badge with exact count when total > 0', () => {
    navState.data = { open_user_reports: 2, pending_invitations: 1, total_badge_count: 3 };
    renderBell();
    const badge = screen.getByTestId('header-bell-badge');
    expect(badge.textContent).toBe('3');
  });

  it('renders the badge as 99+ when the count exceeds 99', () => {
    navState.data = { open_user_reports: 200, pending_invitations: 0, total_badge_count: 200 };
    renderBell();
    expect(screen.getByTestId('header-bell-badge').textContent).toBe('99+');
  });

  it('aria-label reflects unread count when > 0', () => {
    navState.data = { open_user_reports: 1, pending_invitations: 0, total_badge_count: 1 };
    renderBell();
    expect(screen.getByLabelText(/Notifications, 1 unread/)).toBeInTheDocument();
  });

  it('opens the popover and lists each kind of unread row', async () => {
    navState.data = { open_user_reports: 2, pending_invitations: 3, total_badge_count: 5 };
    renderBell();
    fireEvent.click(screen.getByTestId('header-bell-trigger'));
    expect(await screen.findByTestId('header-bell-list')).toBeInTheDocument();
    expect(screen.getByTestId('header-bell-row-reports').textContent).toMatch(/2 open reports/);
    expect(screen.getByTestId('header-bell-row-invites').textContent).toMatch(/3 pending invitations/);
  });

  it('omits a row when its specific count is 0', async () => {
    navState.data = { open_user_reports: 1, pending_invitations: 0, total_badge_count: 1 };
    renderBell();
    fireEvent.click(screen.getByTestId('header-bell-trigger'));
    expect(await screen.findByTestId('header-bell-row-reports')).toBeInTheDocument();
    expect(screen.queryByTestId('header-bell-row-invites')).not.toBeInTheDocument();
  });

  it('shows the empty state in the popover when there are 0 notifications', async () => {
    navState.data = { open_user_reports: 0, pending_invitations: 0, total_badge_count: 0 };
    renderBell();
    fireEvent.click(screen.getByTestId('header-bell-trigger'));
    // No list, instead the friendly empty state.
    expect(await screen.findByText(/No notifications yet/)).toBeInTheDocument();
    expect(screen.queryByTestId('header-bell-list')).not.toBeInTheDocument();
  });
});
