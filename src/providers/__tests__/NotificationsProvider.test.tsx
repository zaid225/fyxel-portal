// NotificationsProvider — provider state machine: polling caches, sticky
// feature-detect, realtime cache updates, optimistic mutations. All network
// modules are mocked (NO live API calls, NO real sockets).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('@clerk/clerk-react', () => ({
  useAuth: () => ({ isLoaded: true, isSignedIn: true, userId: 'u_1' }),
}));

const api = {
  getUnreadCount: vi.fn(),
  listNotifications: vi.fn(),
  markNotificationRead: vi.fn(),
  markAllNotificationsRead: vi.fn(),
  dismissNotification: vi.fn(),
};

vi.mock('@/lib/notifications-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/notifications-api')>();
  return {
    ...actual,
    getUnreadCount: (...a: unknown[]) => api.getUnreadCount(...a),
    listNotifications: (...a: unknown[]) => api.listNotifications(...a),
    markNotificationRead: (...a: unknown[]) => api.markNotificationRead(...a),
    markAllNotificationsRead: (...a: unknown[]) => api.markAllNotificationsRead(...a),
    dismissNotification: (...a: unknown[]) => api.dismissNotification(...a),
  };
});

const realtime = {
  connect: vi.fn(),
  disabled: false,
  lastOnInsert: null as null | ((row: Record<string, unknown>) => void),
};

vi.mock('@/lib/realtime-notifications', () => ({
  isRealtimeDisabledThisSession: () => realtime.disabled,
  connectRealtimeNotifications: (opts: { onInsert: (row: Record<string, unknown>) => void }) => {
    realtime.lastOnInsert = opts.onInsert;
    return realtime.connect(opts);
  },
}));

import { NotificationsProvider } from '../NotificationsProvider';
import { useNotifications } from '@/hooks/useNotifications';
import { NotificationsApiUnavailableError } from '@/lib/notifications-api';

function Probe() {
  const { enabled, unreadCount, recent, markAllRead, dismiss } = useNotifications();
  return (
    <div>
      <span data-testid="enabled">{String(enabled)}</span>
      <span data-testid="unread">{unreadCount}</span>
      <span data-testid="recent-count">{recent.length}</span>
      <span data-testid="first-title">{recent[0]?.title ?? ''}</span>
      <button data-testid="read-all" onClick={markAllRead} />
      <button data-testid="dismiss-first" onClick={() => recent[0] && dismiss(recent[0].id)} />
    </div>
  );
}

function renderProvider() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <NotificationsProvider>
          <Probe />
        </NotificationsProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const ROW = {
  id: 'n1',
  kind: 'blog.comment.received',
  category: 'community',
  title: 'New comment',
  body: null,
  actionUrl: null,
  payload: null,
  readAt: null,
  dismissedAt: null,
  createdAt: '2026-07-13T10:00:00.000Z',
  expiresAt: null,
};

beforeEach(() => {
  api.getUnreadCount.mockReset().mockResolvedValue(3);
  api.listNotifications.mockReset().mockResolvedValue({
    items: [ROW],
    pagination: { limit: 10, offset: 0, total: 1, hasMore: false },
  });
  api.markNotificationRead.mockReset().mockResolvedValue(undefined);
  api.markAllNotificationsRead.mockReset().mockResolvedValue(3);
  api.dismissNotification.mockReset().mockResolvedValue(undefined);
  realtime.connect.mockReset().mockResolvedValue({ dispose: vi.fn() });
  realtime.disabled = false;
  realtime.lastOnInsert = null;
});

describe('NotificationsProvider', () => {
  it('exposes unread count + recent list from the polled queries', async () => {
    renderProvider();
    await waitFor(() => expect(screen.getByTestId('unread').textContent).toBe('3'));
    expect(screen.getByTestId('recent-count').textContent).toBe('1');
    expect(screen.getByTestId('first-title').textContent).toBe('New comment');
    expect(screen.getByTestId('enabled').textContent).toBe('true');
  });

  it('feature-detects a missing backend ONCE and goes quiet (sticky off)', async () => {
    api.getUnreadCount.mockRejectedValue(new NotificationsApiUnavailableError('404'));
    api.listNotifications.mockRejectedValue(new NotificationsApiUnavailableError('404'));
    renderProvider();
    await waitFor(() => expect(screen.getByTestId('enabled').textContent).toBe('false'));
    expect(screen.getByTestId('unread').textContent).toBe('0');
    expect(screen.getByTestId('recent-count').textContent).toBe('0');
  });

  it('a realtime INSERT bumps the unread badge and prepends the row', async () => {
    renderProvider();
    await waitFor(() => expect(screen.getByTestId('unread').textContent).toBe('3'));
    await waitFor(() => expect(realtime.lastOnInsert).not.toBeNull());

    realtime.lastOnInsert?.({
      id: 'n2',
      kind: 'blog.mention.post',
      category: 'community',
      title: 'You were mentioned',
      action_url: '/blog/x',
      read_at: null,
      created_at: '2026-07-13T11:00:00.000Z',
    });

    await waitFor(() => expect(screen.getByTestId('unread').textContent).toBe('4'));
    expect(screen.getByTestId('recent-count').textContent).toBe('2');
    expect(screen.getByTestId('first-title').textContent).toBe('You were mentioned');
  });

  it('markAllRead optimistically zeroes the badge', async () => {
    renderProvider();
    await waitFor(() => expect(screen.getByTestId('unread').textContent).toBe('3'));
    // Post-mutation resync returns the settled server state.
    api.getUnreadCount.mockResolvedValue(0);
    fireEvent.click(screen.getByTestId('read-all'));
    await waitFor(() => expect(screen.getByTestId('unread').textContent).toBe('0'));
    expect(api.markAllNotificationsRead).toHaveBeenCalledTimes(1);
  });

  it('dismiss removes the row optimistically and decrements unread', async () => {
    renderProvider();
    await waitFor(() => expect(screen.getByTestId('recent-count').textContent).toBe('1'));
    api.getUnreadCount.mockResolvedValue(2);
    api.listNotifications.mockResolvedValue({
      items: [],
      pagination: { limit: 10, offset: 0, total: 0, hasMore: false },
    });
    fireEvent.click(screen.getByTestId('dismiss-first'));
    await waitFor(() => expect(screen.getByTestId('recent-count').textContent).toBe('0'));
    expect(api.dismissNotification).toHaveBeenCalledWith('n1');
    await waitFor(() => expect(screen.getByTestId('unread').textContent).toBe('2'));
  });

  it('does not open the realtime channel when the session kill switch is on', async () => {
    realtime.disabled = true;
    renderProvider();
    await waitFor(() => expect(screen.getByTestId('unread').textContent).toBe('3'));
    expect(realtime.connect).not.toHaveBeenCalled();
  });
});
