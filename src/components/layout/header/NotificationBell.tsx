// NotificationBell — the header notification surface (PRD-23 §3 / blog-pillars
// spec §3.1). Supersedes the PRD-14 T-HDR-07 HeaderBell placeholder.
//
// Composition:
//   • Real in-app notifications from NotificationsProvider (unread badge +
//     newest 10 in the dropdown, mark-all-read on open, "View all" → the
//     /notifications page).
//   • The T-278 nav-summary rows (open reports / pending invitations) are
//     PRESERVED — they are a different backend surface (/api/me/nav-summary)
//     and still deserve badge weight, so the badge total = notifications
//     unread + nav-summary total.
//   • Graceful degradation: when the notifications backend is not deployed
//     (feature-detected by the provider) the dropdown quietly renders the
//     empty state / nav-summary rows only — exactly the pre-PRD-23 behavior.
//
// i18n: all display strings via t('nav:header.*') — nav.json is EAGER-loaded
// so header chrome never suspends (PRD-17 §5.10). a11y announcements are
// localized too (PRD-19 §20).

import { useCallback, useEffect, useId, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useAnnounce } from '@/lib/accessibility';
import { telemetry } from '@/lib/telemetry';
import { cn } from '@/lib/utils';
import { useNavSummary } from '@/hooks/useNavSummary';
import { useNotifications } from '@/hooks/useNotifications';
import type { UserNotification } from '@/lib/notifications-api';

export interface NotificationBellProps {
  className?: string;
}

/** Localized coarse relative time ("5m ago"); falls back to a date. */
export function formatRelativeTime(iso: string, language: string, now = Date.now()): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const diffMs = t - now;
  const abs = Math.abs(diffMs);
  const rtf = new Intl.RelativeTimeFormat(language, { numeric: 'auto', style: 'narrow' });
  const MIN = 60_000;
  const HOUR = 60 * MIN;
  const DAY = 24 * HOUR;
  if (abs < MIN) return rtf.format(Math.round(diffMs / 1000), 'second');
  if (abs < HOUR) return rtf.format(Math.round(diffMs / MIN), 'minute');
  if (abs < DAY) return rtf.format(Math.round(diffMs / HOUR), 'hour');
  if (abs < 30 * DAY) return rtf.format(Math.round(diffMs / DAY), 'day');
  return new Date(t).toLocaleDateString(language, { year: 'numeric', month: 'short', day: 'numeric' });
}

function NotificationRow({ notification, onNavigate }: { notification: UserNotification; onNavigate: () => void }) {
  const { i18n } = useTranslation('nav');
  const navigate = useNavigate();
  const unread = !notification.readAt;
  const time = formatRelativeTime(notification.createdAt, i18n.language);
  const action = notification.actionUrl;

  const open = () => {
    onNavigate();
    if (!action) return;
    if (action.startsWith('/')) navigate(action);
    else window.open(action, '_blank', 'noopener,noreferrer');
  };

  return (
    <li className="px-4 py-3" data-testid={`notification-row-${notification.id}`}>
      <button
        type="button"
        onClick={open}
        className="block w-full text-left"
        data-testid={`notification-row-open-${notification.id}`}
      >
        <span className="flex items-start gap-2">
          {unread ? (
            <span
              aria-hidden="true"
              data-testid={`notification-unread-dot-${notification.id}`}
              className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary"
            />
          ) : (
            <span aria-hidden="true" className="mt-1.5 h-2 w-2 shrink-0" />
          )}
          <span className="min-w-0 flex-1">
            <span className={cn('block truncate text-sm', unread ? 'font-semibold' : 'font-medium')}>
              {notification.title}
            </span>
            {notification.body ? (
              <span className="mt-0.5 block truncate text-xs text-muted-foreground">{notification.body}</span>
            ) : null}
            {time ? <span className="mt-0.5 block text-xs text-muted-foreground">{time}</span> : null}
          </span>
        </span>
      </button>
    </li>
  );
}

export function NotificationBell({ className }: NotificationBellProps) {
  const { t } = useTranslation('nav');
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const descriptionId = useId();
  const { announce } = useAnnounce();

  const { unreadCount, recent, markAllRead } = useNotifications();

  // T-278 rows preserved: reports + invitations ride the nav-summary poll.
  const nav = useNavSummary();
  const navTotal = nav.data?.total_badge_count ?? 0;
  const openReports = nav.data?.open_user_reports ?? 0;
  const pendingInvites = nav.data?.pending_invitations ?? 0;

  const total = unreadCount + navTotal;
  const badgeText = total > 99 ? '99+' : String(total);
  const hasRows = recent.length > 0 || openReports > 0 || pendingInvites > 0;

  useEffect(() => {
    if (!open) return;
    telemetry.bellOpened({ notif_count: total });
    announce(
      total === 0
        ? t('header.notifications_announce_none', { defaultValue: 'No notifications' })
        : t('header.notifications_announce_some', {
            count: total,
            defaultValue: '{count, plural, one {# notification} other {# notifications}}',
          }),
      'polite',
    );
    // Mark-read on open (spec §3.1): opening the dropdown acknowledges the
    // in-app items — the badge clears; per-item read state syncs server-side.
    if (unreadCount > 0) markAllRead();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fire once per open
  }, [open]);

  const close = useCallback(() => setOpen(false), []);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={
            total > 0
              ? t('header.notifications_unread_aria', {
                  count: total,
                  defaultValue: 'Notifications, {count} unread',
                })
              : t('header.notifications', { defaultValue: 'Notifications' })
          }
          aria-haspopup="dialog"
          aria-expanded={open}
          className={cn('relative', className)}
          data-testid="header-bell-trigger"
        >
          <Bell className="h-5 w-5" />
          {total > 0 ? (
            <span
              data-testid="header-bell-badge"
              aria-hidden="true"
              className="absolute -right-1 -top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold leading-none text-destructive-foreground"
            >
              {badgeText}
            </span>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-80 p-0"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
      >
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          <h2 id={titleId} className="text-sm font-semibold text-foreground">
            {t('header.notifications', { defaultValue: 'Notifications' })}
          </h2>
          {recent.some((r) => !r.readAt) ? (
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground" data-testid="header-bell-read-all">
              <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
              {t('header.notifications_marked_read', { defaultValue: 'Marked as read' })}
            </span>
          ) : null}
        </div>

        {hasRows ? (
          <ul
            role="status"
            aria-live="polite"
            aria-atomic="true"
            className="max-h-96 divide-y divide-border overflow-y-auto"
            id={descriptionId}
            data-testid="header-bell-list"
          >
            {recent.map((n) => (
              <NotificationRow key={n.id} notification={n} onNavigate={close} />
            ))}
            {openReports > 0 ? (
              <li className="px-4 py-3">
                <Link
                  to="/reports"
                  className="block text-sm font-medium hover:underline"
                  data-testid="header-bell-row-reports"
                  onClick={close}
                >
                  {t('header.notifications_open_reports', {
                    count: openReports,
                    defaultValue: '{count, plural, one {# open report} other {# open reports}}',
                  })}
                </Link>
                <p className="text-xs text-muted-foreground">
                  {t('header.notifications_reports_hint', {
                    defaultValue: 'Track status and admin replies on the reports page.',
                  })}
                </p>
              </li>
            ) : null}
            {pendingInvites > 0 ? (
              <li className="px-4 py-3">
                <Link
                  to="/dashboard"
                  className="block text-sm font-medium hover:underline"
                  data-testid="header-bell-row-invites"
                  onClick={close}
                >
                  {t('header.notifications_pending_invites', {
                    count: pendingInvites,
                    defaultValue: '{count, plural, one {# pending invitation} other {# pending invitations}}',
                  })}
                </Link>
                <p className="text-xs text-muted-foreground">
                  {t('header.notifications_invites_hint', {
                    defaultValue: 'Accept or decline from your dashboard.',
                  })}
                </p>
              </li>
            ) : null}
          </ul>
        ) : (
          <div
            role="status"
            aria-live="polite"
            aria-atomic="true"
            className="flex flex-col items-center justify-center gap-2 px-4 py-8 text-center"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
              <Bell className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
            </div>
            <p id={descriptionId} className="text-sm font-medium text-foreground">
              {t('header.notifications_empty_title', { defaultValue: 'No notifications yet' })}
            </p>
            <p className="text-xs text-muted-foreground">
              {t('header.notifications_empty_body', {
                defaultValue: "We'll let you know when something needs your attention.",
              })}
            </p>
          </div>
        )}

        <div className="border-t border-border px-4 py-2.5">
          <Link
            to="/notifications"
            className="block text-center text-sm font-medium text-primary underline-offset-4 hover:underline"
            data-testid="header-bell-view-all"
            onClick={close}
          >
            {t('header.notifications_view_all', { defaultValue: 'View all notifications' })}
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
