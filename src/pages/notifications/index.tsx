// /notifications — full in-app notifications inbox (PRD-23 §3 / blog-pillars
// spec §3.1). Protected route inside Layout (App.tsx); the bell's "View all"
// links here.
//
//   • Infinite offset-paged list over GET /api/me/notifications (the backend
//     paginates with limit/offset/total/hasMore — NOT cursors).
//   • Per-row mark-read + dismiss (optimistic on the page cache; the
//     provider's settle-invalidate resyncs everything).
//   • Read-all header action; friendly empty state; graceful degradation
//     when the backend surface is not deployed (provider feature-detect →
//     the page renders the empty state, never an error).

import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { Bell, Check, CheckCheck, ExternalLink, Loader2, X } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { formatRelativeTime } from '@/components/layout/header/NotificationBell';
import { notificationsKeys, useNotifications, useNotificationsList } from '@/hooks/useNotifications';
import type { NotificationsPage, UserNotification } from '@/lib/notifications-api';

// ── Row ─────────────────────────────────────────────────────────────────────

interface RowProps {
  notification: UserNotification;
  onMarkRead: (id: string) => void;
  onDismiss: (id: string) => void;
}

function NotificationListRow({ notification, onMarkRead, onDismiss }: RowProps) {
  const { t, i18n } = useTranslation('notifications');
  const unread = !notification.readAt;
  const time = formatRelativeTime(notification.createdAt, i18n.language);
  const action = notification.actionUrl;

  return (
    <li
      className="flex flex-wrap items-start gap-3 px-4 py-4"
      data-testid={`notifications-row-${notification.id}`}
    >
      <span
        aria-hidden="true"
        className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${unread ? 'bg-primary' : 'bg-transparent'}`}
      />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className={`text-sm ${unread ? 'font-semibold' : 'font-medium'}`}>{notification.title}</p>
          {unread ? (
            <Badge variant="secondary" data-testid={`notifications-unread-${notification.id}`}>
              {t('unread_badge', { defaultValue: 'Unread' })}
            </Badge>
          ) : null}
        </div>
        {notification.body ? <p className="text-sm text-muted-foreground">{notification.body}</p> : null}
        <p className="text-xs text-muted-foreground">{time}</p>
        {action ? (
          action.startsWith('/') ? (
            <Link
              to={action}
              className="inline-flex items-center gap-1.5 text-sm text-primary underline-offset-4 hover:underline"
              data-testid={`notifications-action-${notification.id}`}
              onClick={() => (unread ? onMarkRead(notification.id) : undefined)}
            >
              {t('open_action', { defaultValue: 'Open' })}
            </Link>
          ) : (
            <a
              href={action}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-sm text-primary underline-offset-4 hover:underline"
              data-testid={`notifications-action-${notification.id}`}
              onClick={() => (unread ? onMarkRead(notification.id) : undefined)}
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              {t('open_action', { defaultValue: 'Open' })}
            </a>
          )
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {unread ? (
          <Button
            variant="ghost"
            size="sm"
            className="gap-1.5"
            onClick={() => onMarkRead(notification.id)}
            data-testid={`notifications-read-${notification.id}`}
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            {t('mark_read', { defaultValue: 'Mark as read' })}
          </Button>
        ) : null}
        <Button
          variant="ghost"
          size="sm"
          className="gap-1.5 text-muted-foreground"
          onClick={() => onDismiss(notification.id)}
          aria-label={t('dismiss_aria', { defaultValue: 'Dismiss notification' })}
          data-testid={`notifications-dismiss-${notification.id}`}
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
          {t('dismiss', { defaultValue: 'Dismiss' })}
        </Button>
      </div>
    </li>
  );
}

// ── Page ────────────────────────────────────────────────────────────────────

export default function NotificationsPage() {
  const { t } = useTranslation('notifications');
  const queryClient = useQueryClient();
  const { enabled, unreadCount, markRead, markAllRead, dismiss } = useNotifications();
  const list = useNotificationsList(enabled);

  const items = (list.data?.pages ?? []).flatMap((p) => p.items);

  /** Optimistic page-cache patch so rows respond instantly (settle resyncs). */
  const patchListCache = useCallback(
    (fn: (item: UserNotification) => UserNotification | null) => {
      queryClient.setQueryData<InfiniteData<NotificationsPage>>(notificationsKeys.list, (prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          pages: prev.pages.map((page) => ({
            ...page,
            items: page.items.map(fn).filter((i): i is UserNotification => i !== null),
          })),
        };
      });
    },
    [queryClient],
  );

  const onMarkRead = useCallback(
    (id: string) => {
      patchListCache((item) => (item.id === id ? { ...item, readAt: item.readAt ?? new Date().toISOString() } : item));
      markRead(id);
    },
    [markRead, patchListCache],
  );

  const onDismiss = useCallback(
    (id: string) => {
      patchListCache((item) => (item.id === id ? null : item));
      dismiss(id);
    },
    [dismiss, patchListCache],
  );

  const onMarkAllRead = useCallback(() => {
    const now = new Date().toISOString();
    patchListCache((item) => ({ ...item, readAt: item.readAt ?? now }));
    markAllRead();
  }, [markAllRead, patchListCache]);

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t('title', { defaultValue: 'Notifications' })}</h1>
          <p className="text-sm text-muted-foreground">
            {t('subtitle', { defaultValue: 'Everything that needs your attention, in one place.' })}
          </p>
        </div>
        {unreadCount > 0 ? (
          <Button variant="outline" size="sm" className="gap-1.5" onClick={onMarkAllRead} data-testid="notifications-read-all">
            <CheckCheck className="h-4 w-4" aria-hidden="true" />
            {t('mark_all_read', { defaultValue: 'Mark all as read' })}
          </Button>
        ) : null}
      </div>

      <Card>
        <CardHeader className="border-b">
          <CardTitle className="text-base">
            {t('list_heading', { defaultValue: 'Recent activity' })}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {enabled && list.isPending ? (
            <div className="space-y-3 p-4" data-testid="notifications-skeleton">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          ) : enabled && list.isError ? (
            <div className="flex flex-col items-center gap-3 px-4 py-12 text-center" data-testid="notifications-error">
              <p className="text-sm font-medium">{t('error', { defaultValue: "Couldn't load notifications right now." })}</p>
              <Button variant="outline" size="sm" onClick={() => void list.refetch()}>
                {t('retry', { defaultValue: 'Try again' })}
              </Button>
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-4 py-12 text-center" data-testid="notifications-empty">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
                <Bell className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
              </div>
              <p className="text-sm font-medium">{t('empty_title', { defaultValue: 'No notifications yet' })}</p>
              <p className="text-xs text-muted-foreground">
                {t('empty_body', { defaultValue: "We'll let you know when something needs your attention." })}
              </p>
            </div>
          ) : (
            <>
              <ul className="divide-y divide-border" data-testid="notifications-list">
                {items.map((n) => (
                  <NotificationListRow key={n.id} notification={n} onMarkRead={onMarkRead} onDismiss={onDismiss} />
                ))}
              </ul>
              {list.hasNextPage ? (
                <div className="border-t px-4 py-3 text-center">
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                    disabled={list.isFetchingNextPage}
                    onClick={() => void list.fetchNextPage()}
                    data-testid="notifications-load-more"
                  >
                    {list.isFetchingNextPage ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
                    {list.isFetchingNextPage
                      ? t('loading', { defaultValue: 'Loading…' })
                      : t('load_more', { defaultValue: 'Load more' })}
                  </Button>
                </div>
              ) : null}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
