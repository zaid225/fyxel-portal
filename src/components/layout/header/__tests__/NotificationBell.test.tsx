// NotificationBell — supersedes the T-HDR-07 HeaderBell test suite. Pins the
// merged badge (notifications unread + nav-summary), mark-read-on-open, the
// recent list, the preserved T-278 rows, and the empty state. The provider
// is stubbed via the real NotificationsContext; react-i18next resolves
// defaultValue with naive {token} interpolation (ICU plurals are exercised
// by the locale parity suite, not here).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const navState = {
  data: null as null | { open_user_reports: number; pending_invitations: number; total_badge_count: number },
};

vi.mock('@/hooks/useNavSummary', () => ({
  useNavSummary: () => ({
    data: navState.data,
    isPending: false,
    isError: false,
    isSuccess: navState.data !== null,
  }),
  NAV_SUMMARY_POLL_MS: 60_000,
}));

vi.mock('@/lib/telemetry', () => ({
  telemetry: { bellOpened: vi.fn() },
}));
vi.mock('@/lib/accessibility', () => ({
  useAnnounce: () => ({ announce: vi.fn() }),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => {
      const template = typeof opts?.defaultValue === 'string' ? opts.defaultValue : key;
      return template.replace(/\{(\w+)(?:,[^}]*)?\}/g, (_m, name: string) =>
        opts && name in opts ? String(opts[name]) : `{${name}}`,
      );
    },
    i18n: { language: 'en-US' },
  }),
}));

import { NotificationBell } from '../NotificationBell';
import { NotificationsContext, type NotificationsContextValue } from '@/hooks/useNotifications';
import type { UserNotification } from '@/lib/notifications-api';

function notif(partial: Partial<UserNotification>): UserNotification {
  return {
    id: 'n1',
    kind: 'blog.comment.received',
    category: 'community',
    title: 'New comment',
    body: null,
    actionUrl: null,
    payload: null,
    readAt: null,
    dismissedAt: null,
    createdAt: new Date().toISOString(),
    expiresAt: null,
    ...partial,
  };
}

function makeCtx(partial: Partial<NotificationsContextValue> = {}): NotificationsContextValue {
  return {
    enabled: true,
    unreadCount: 0,
    recent: [],
    recentLoading: false,
    realtimeActive: false,
    markRead: vi.fn(),
    markAllRead: vi.fn(),
    dismiss: vi.fn(),
    ...partial,
  };
}

function renderBell(ctx: NotificationsContextValue) {
  return render(
    <NotificationsContext.Provider value={ctx}>
      <MemoryRouter>
        <NotificationBell />
      </MemoryRouter>
    </NotificationsContext.Provider>,
  );
}

beforeEach(() => {
  navState.data = null;
});

describe('NotificationBell', () => {
  it('renders without a badge when there is nothing unread anywhere', () => {
    renderBell(makeCtx());
    expect(screen.getByTestId('header-bell-trigger')).toBeInTheDocument();
    expect(screen.queryByTestId('header-bell-badge')).not.toBeInTheDocument();
  });

  it('badge totals notifications unread + nav-summary badge count', () => {
    navState.data = { open_user_reports: 1, pending_invitations: 1, total_badge_count: 2 };
    renderBell(makeCtx({ unreadCount: 3 }));
    expect(screen.getByTestId('header-bell-badge').textContent).toBe('5');
  });

  it('caps the badge at 99+', () => {
    renderBell(makeCtx({ unreadCount: 200 }));
    expect(screen.getByTestId('header-bell-badge').textContent).toBe('99+');
  });

  it('marks all read when opened with unread items (mark-read-on-open)', () => {
    const ctx = makeCtx({ unreadCount: 2, recent: [notif({})] });
    renderBell(ctx);
    fireEvent.click(screen.getByTestId('header-bell-trigger'));
    expect(ctx.markAllRead).toHaveBeenCalledTimes(1);
  });

  it('does NOT call markAllRead when nothing is unread', () => {
    const ctx = makeCtx({ unreadCount: 0, recent: [notif({ readAt: new Date().toISOString() })] });
    renderBell(ctx);
    fireEvent.click(screen.getByTestId('header-bell-trigger'));
    expect(ctx.markAllRead).not.toHaveBeenCalled();
  });

  it('lists the recent notifications in the dropdown', async () => {
    renderBell(
      makeCtx({
        unreadCount: 1,
        recent: [notif({ id: 'a', title: 'You were mentioned' }), notif({ id: 'b', title: 'New comment', readAt: '2026-07-13T09:00:00Z' })],
      }),
    );
    fireEvent.click(screen.getByTestId('header-bell-trigger'));
    expect(await screen.findByTestId('notification-row-a')).toHaveTextContent('You were mentioned');
    expect(screen.getByTestId('notification-row-b')).toHaveTextContent('New comment');
    // Unread dot only on the unread row.
    expect(screen.getByTestId('notification-unread-dot-a')).toBeInTheDocument();
    expect(screen.queryByTestId('notification-unread-dot-b')).not.toBeInTheDocument();
  });

  it('preserves the T-278 nav-summary rows (reports + invitations)', async () => {
    navState.data = { open_user_reports: 2, pending_invitations: 3, total_badge_count: 5 };
    renderBell(makeCtx());
    fireEvent.click(screen.getByTestId('header-bell-trigger'));
    expect(await screen.findByTestId('header-bell-row-reports')).toHaveTextContent('2');
    expect(screen.getByTestId('header-bell-row-invites')).toHaveTextContent('3');
  });

  it('shows the friendly empty state when there is nothing at all', async () => {
    navState.data = { open_user_reports: 0, pending_invitations: 0, total_badge_count: 0 };
    renderBell(makeCtx());
    fireEvent.click(screen.getByTestId('header-bell-trigger'));
    expect(await screen.findByText(/No notifications yet/)).toBeInTheDocument();
    expect(screen.queryByTestId('header-bell-list')).not.toBeInTheDocument();
  });

  it('links to the full /notifications page', async () => {
    renderBell(makeCtx({ recent: [notif({})], unreadCount: 1 }));
    fireEvent.click(screen.getByTestId('header-bell-trigger'));
    const link = await screen.findByTestId('header-bell-view-all');
    expect(link).toHaveAttribute('href', '/notifications');
  });
});
