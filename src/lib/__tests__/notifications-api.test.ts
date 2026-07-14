// notifications-api — envelope normalization + feature-detect contract
// (mirrors the blog-api posture). Global fetch is stubbed; NO live calls.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import {
  dismissNotification,
  getUnreadCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  notificationFromDbRow,
  NotificationsApiError,
  NotificationsApiUnavailableError,
} from '@/lib/notifications-api';

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function htmlResponse(status = 404): Response {
  return new Response('<!doctype html><html></html>', {
    status,
    headers: { 'content-type': 'text/html' },
  });
}

const ROW = {
  id: 'n1',
  kind: 'blog.comment.received',
  category: 'community',
  title: 'New comment',
  body: 'Someone commented.',
  actionUrl: '/blog/my-post',
  payload: { postId: 'p1' },
  readAt: null,
  dismissedAt: null,
  createdAt: '2026-07-13T10:00:00.000Z',
  expiresAt: null,
};

describe('notifications-api — feature detect', () => {
  it('bare HTML 404 (route not deployed / SPA fallback) → UnavailableError', async () => {
    fetchMock.mockResolvedValue(htmlResponse(404));
    await expect(getUnreadCount()).rejects.toBeInstanceOf(NotificationsApiUnavailableError);
  });

  it('non-JSON 200 (SPA fallback HTML) → UnavailableError', async () => {
    fetchMock.mockResolvedValue(htmlResponse(200));
    await expect(listNotifications()).rejects.toBeInstanceOf(NotificationsApiUnavailableError);
  });

  it('501 → UnavailableError', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ success: false, error: { code: 'NOT_IMPLEMENTED' } }, 501));
    await expect(getUnreadCount()).rejects.toBeInstanceOf(NotificationsApiUnavailableError);
  });

  it('network failure → UnavailableError', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(getUnreadCount()).rejects.toBeInstanceOf(NotificationsApiUnavailableError);
  });

  it('JSON 404 with a REAL code (missing row, route exists) → NotificationsApiError', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ success: false, error: { code: 'NOT_FOUND', message: 'Notification not found' } }, 404),
    );
    const err = await markNotificationRead('nope').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(NotificationsApiError);
    expect((err as NotificationsApiError).code).toBe('NOT_FOUND');
    expect((err as NotificationsApiError).status).toBe(404);
  });
});

describe('notifications-api — envelope parsing (the AS-FOUND backend contract)', () => {
  it('listNotifications parses { success, data: rows[], pagination }', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        success: true,
        data: [ROW],
        pagination: { limit: 20, offset: 0, total: 41, hasMore: true },
      }),
    );
    const page = await listNotifications({ limit: 20, offset: 0 });
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({ id: 'n1', actionUrl: '/blog/my-post', readAt: null });
    expect(page.pagination).toEqual({ limit: 20, offset: 0, total: 41, hasMore: true });
    // Offset pagination rides the querystring.
    const url = String(fetchMock.mock.calls[0]?.[0]);
    expect(url).toContain('/api/me/notifications?');
    expect(url).toContain('limit=20');
    expect(url).toContain('offset=0');
  });

  it('listNotifications drops malformed rows instead of failing the page', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        success: true,
        data: [ROW, { not: 'a row' }],
        pagination: { limit: 20, offset: 0, total: 2, hasMore: false },
      }),
    );
    const page = await listNotifications();
    expect(page.items).toHaveLength(1);
  });

  it('getUnreadCount parses { data: { count } }', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ success: true, data: { count: 7 } }));
    await expect(getUnreadCount()).resolves.toBe(7);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('/api/me/notifications/unread-count');
  });

  it('markAllNotificationsRead POSTs read-all and returns data.updated', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ success: true, data: { updated: 4 } }));
    await expect(markAllNotificationsRead()).resolves.toBe(4);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('/api/me/notifications/read-all');
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ method: 'POST' });
  });

  it('markNotificationRead / dismissNotification hit the :id routes', async () => {
    // Fresh Response per call — a body is single-use.
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ success: true, data: ROW })));
    await markNotificationRead('n 1');
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('/api/me/notifications/n%201/read');
    await dismissNotification('n2');
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain('/api/me/notifications/n2/dismiss');
  });
});

describe('notificationFromDbRow (realtime INSERT payload → wire shape)', () => {
  it('maps snake_case DB columns to the camelCase row', () => {
    const parsed = notificationFromDbRow({
      id: 'n9',
      user_id: 'u1',
      kind: 'blog.mention.post',
      category: 'community',
      title: 'You were mentioned',
      body: null,
      action_url: '/blog/x',
      payload: { a: 1 },
      read_at: null,
      dismissed_at: null,
      created_at: '2026-07-13T11:00:00.000Z',
      expires_at: null,
    });
    expect(parsed).toMatchObject({
      id: 'n9',
      kind: 'blog.mention.post',
      actionUrl: '/blog/x',
      readAt: null,
      createdAt: '2026-07-13T11:00:00.000Z',
    });
    // user_id never leaks into the FE shape.
    expect(parsed && 'user_id' in parsed).toBe(false);
  });

  it('returns null for junk', () => {
    expect(notificationFromDbRow(null)).toBeNull();
    expect(notificationFromDbRow('x')).toBeNull();
    expect(notificationFromDbRow({})).toBeNull();
  });
});
