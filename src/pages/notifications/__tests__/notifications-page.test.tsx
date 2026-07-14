// /notifications page — route registration, locale parity for the new
// notifications namespace (+ the nav bell keys and blog_writer timeline keys
// this batch added), and the page's list/read/dismiss behavior over a mocked
// API (NO live calls). Mirrors the blog-public-pages.test.ts conventions.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import notifEn from '../../../../public/locales/en-US/notifications.json';
import notifEs from '../../../../public/locales/es-ES/notifications.json';
import notifHi from '../../../../public/locales/hi-IN/notifications.json';
import navEn from '../../../../public/locales/en-US/nav.json';
import navEs from '../../../../public/locales/es-ES/nav.json';
import navHi from '../../../../public/locales/hi-IN/nav.json';
import toolsEn from '../../../../public/locales/en-US/tools.json';
import toolsEs from '../../../../public/locales/es-ES/tools.json';
import toolsHi from '../../../../public/locales/hi-IN/tools.json';
import blogEn from '../../../../public/locales/en-US/blog.json';

const APP_TSX = readFileSync(resolve(__dirname, '../../../App.tsx'), 'utf8');

/** Flatten leaf string paths, skipping the translator `_meta` block. */
function leafKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    if (k === '_meta') continue;
    const path = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') out.push(path);
    else if (v && typeof v === 'object') out.push(...leafKeys(v as Record<string, unknown>, path));
  }
  return out.sort();
}

describe('/notifications route (App.tsx registration)', () => {
  it('registers the lazy route inside the protected Layout tree', () => {
    expect(APP_TSX).toContain(`path="/notifications"`);
    expect(APP_TSX).toContain(`import('@/pages/notifications')`);
    const route = APP_TSX.match(/<Route\s+element=\{([\s\S]+?)\}\s+path="\/notifications"\s*\/>/);
    expect(route?.[1]).toBeDefined();
    expect(route?.[1]).toContain('<Layout>');
    expect(route?.[1]).toContain('<S>');
  });
});

describe('locale parity — Batch 2-C keys', () => {
  it('notifications namespace: es-ES + hi-IN mirror the en-US key set', () => {
    const en = leafKeys(notifEn as Record<string, unknown>);
    expect(en.length).toBeGreaterThan(0);
    expect(leafKeys(notifEs as Record<string, unknown>)).toEqual(en);
    expect(leafKeys(notifHi as Record<string, unknown>)).toEqual(en);
  });

  it('nav namespace carries the bell keys in all three locales', () => {
    for (const [nav, locale] of [
      [navEn, 'en-US'],
      [navEs, 'es-ES'],
      [navHi, 'hi-IN'],
    ] as const) {
      const keys = leafKeys(nav as Record<string, unknown>);
      for (const required of [
        'header.notifications_unread_aria',
        'header.notifications_announce_none',
        'header.notifications_announce_some',
        'header.notifications_marked_read',
        'header.notifications_empty_title',
        'header.notifications_empty_body',
        'header.notifications_open_reports',
        'header.notifications_reports_hint',
        'header.notifications_pending_invites',
        'header.notifications_invites_hint',
        'header.notifications_view_all',
      ]) {
        expect(keys, `missing ${locale} nav.${required}`).toContain(required);
      }
    }
  });

  it('tools namespace carries the blog_writer timeline keys in all three locales', () => {
    for (const [tools, locale] of [
      [toolsEn, 'en-US'],
      [toolsEs, 'es-ES'],
      [toolsHi, 'hi-IN'],
    ] as const) {
      const keys = leafKeys(tools as Record<string, unknown>);
      for (const required of [
        'blog_writer.timeline_heading',
        'blog_writer.timeline_phase_research',
        'blog_writer.timeline_phase_outline',
        'blog_writer.timeline_phase_write_section',
        'blog_writer.timeline_phase_audit',
        'blog_writer.timeline_phase_images',
        'blog_writer.timeline_status_running',
        'blog_writer.timeline_status_done',
        'blog_writer.timeline_status_failed',
        'blog_writer.timeline_rerun',
        'blog_writer.timeline_rerun_note',
      ]) {
        expect(keys, `missing ${locale} tools.${required}`).toContain(required);
      }
    }
  });

  it('blog namespace gained the views key (parity is pinned by the blog suite)', () => {
    expect(leafKeys(blogEn as Record<string, unknown>)).toContain('views');
  });
});

// ── Page behavior (mocked API + context) ────────────────────────────────────

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => {
      const template = typeof opts?.defaultValue === 'string' ? opts.defaultValue : key;
      return template.replace(/\{(\w+)(?:,[^}]*)?[^}]*\}/g, (_m, name: string) =>
        opts && name in opts ? String(opts[name]) : `{${name}}`,
      );
    },
    i18n: { language: 'en-US' },
  }),
}));

const api = { listNotifications: vi.fn() };
vi.mock('@/lib/notifications-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/notifications-api')>();
  return { ...actual, listNotifications: (...a: unknown[]) => api.listNotifications(...a) };
});

import NotificationsPage from '../index';
import { NotificationsContext, type NotificationsContextValue } from '@/hooks/useNotifications';
import type { UserNotification } from '@/lib/notifications-api';

function notif(partial: Partial<UserNotification>): UserNotification {
  return {
    id: 'n1',
    kind: 'blog.comment.received',
    category: 'community',
    title: 'New comment',
    body: 'Someone replied to you.',
    actionUrl: '/blog/my-post',
    payload: null,
    readAt: null,
    dismissedAt: null,
    createdAt: '2026-07-13T10:00:00.000Z',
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

function renderPage(ctx: NotificationsContextValue) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <NotificationsContext.Provider value={ctx}>
        <MemoryRouter>
          <NotificationsPage />
        </MemoryRouter>
      </NotificationsContext.Provider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  api.listNotifications.mockReset().mockResolvedValue({
    items: [notif({})],
    pagination: { limit: 20, offset: 0, total: 1, hasMore: false },
  });
});

describe('NotificationsPage', () => {
  it('renders the list rows with read + dismiss actions', async () => {
    const ctx = makeCtx({ unreadCount: 1 });
    renderPage(ctx);
    expect(await screen.findByTestId('notifications-row-n1')).toHaveTextContent('New comment');

    fireEvent.click(screen.getByTestId('notifications-read-n1'));
    expect(ctx.markRead).toHaveBeenCalledWith('n1');

    fireEvent.click(screen.getByTestId('notifications-dismiss-n1'));
    expect(ctx.dismiss).toHaveBeenCalledWith('n1');
  });

  it('read-all appears only with unread items and calls markAllRead', async () => {
    const ctx = makeCtx({ unreadCount: 3 });
    renderPage(ctx);
    await screen.findByTestId('notifications-row-n1');
    fireEvent.click(screen.getByTestId('notifications-read-all'));
    expect(ctx.markAllRead).toHaveBeenCalledTimes(1);
  });

  it('hides read-all when nothing is unread', async () => {
    renderPage(makeCtx({ unreadCount: 0 }));
    await screen.findByTestId('notifications-row-n1');
    expect(screen.queryByTestId('notifications-read-all')).not.toBeInTheDocument();
  });

  it('renders the empty state when there are no notifications', async () => {
    api.listNotifications.mockResolvedValue({
      items: [],
      pagination: { limit: 20, offset: 0, total: 0, hasMore: false },
    });
    renderPage(makeCtx());
    expect(await screen.findByTestId('notifications-empty')).toBeInTheDocument();
  });

  it('renders the empty state (not an error) when the backend is feature-detected off', () => {
    renderPage(makeCtx({ enabled: false }));
    expect(screen.getByTestId('notifications-empty')).toBeInTheDocument();
    expect(api.listNotifications).not.toHaveBeenCalled();
  });

  it('pages forward with Load more (offset pagination)', async () => {
    api.listNotifications
      .mockResolvedValueOnce({
        items: [notif({ id: 'p1', title: 'Page one' })],
        pagination: { limit: 20, offset: 0, total: 2, hasMore: true },
      })
      .mockResolvedValueOnce({
        items: [notif({ id: 'p2', title: 'Page two' })],
        pagination: { limit: 20, offset: 20, total: 2, hasMore: false },
      });
    renderPage(makeCtx());
    await screen.findByTestId('notifications-row-p1');

    fireEvent.click(screen.getByTestId('notifications-load-more'));
    await screen.findByTestId('notifications-row-p2');

    // The second call carried the next offset.
    await waitFor(() => expect(api.listNotifications).toHaveBeenCalledTimes(2));
    expect(api.listNotifications.mock.calls[1]?.[0]).toMatchObject({ offset: 20 });
    expect(screen.queryByTestId('notifications-load-more')).not.toBeInTheDocument();
  });
});
