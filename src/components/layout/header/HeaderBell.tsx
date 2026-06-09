// HeaderBell — notification bell with empty-state popover (T-HDR-07).
//
// PRD-14 §9.3 + §13: this is the "present-but-quiet" notification surface for
// the MVP. The bell is always rendered (in Header.tsx it is gated by the
// signed-in check that matches §5 row "Bell — always when signed in"), and
// clicking it opens a small popover that shows a friendly empty state:
// "No notifications yet". A real data source will land with PRD-19; until
// then this component trains users where notifications will live and avoids
// the "where do notifications appear?" question after launch (PRD-14 §9.3).
//
// Acceptance criteria addressed (§15):
//   - #10  bell popover empty state renders the friendly message; clicking
//          the bell opens a popover and does NOT navigate anywhere.
//   - §11  popover content carries a polite aria-live region so screen
//          readers announce the empty state when the popover opens (the
//          global ScreenReaderAnnouncer in src/lib/accessibility.tsx also
//          carries a polite live region — that one fires the verb form
//          "No notifications" via useAnnounce on open as a redundant
//          confirmation for AT users whose virtual-cursor stayed on the
//          trigger).
//   - §12  emits header.bell.opened on open. T-HDR-13 centralises the seven
//          §12 events into `src/lib/telemetry.ts`; this file now delegates
//          to `telemetry.bellOpened(...)` instead of the previous inline
//          window.posthog feature-detect.

import { useEffect, useId, useState } from 'react';
import { Bell } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useAnnounce } from '@/lib/accessibility';
import { telemetry } from '@/lib/telemetry';
import { cn } from '@/lib/utils';
import { useNavSummary } from '@/hooks/useNavSummary';

export interface HeaderBellProps {
  /**
   * Optional override for the rendered className on the trigger button. The
   * default already matches the other Header chrome buttons (icon-ghost,
   * fixed 40 px square per PRD-14 §5); pass extra utility classes if you
   * need to.
   */
  className?: string;
}

export function HeaderBell({ className }: HeaderBellProps) {
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const descriptionId = useId();
  const { announce } = useAnnounce();

  // T-278: poll /api/me/nav-summary so the bell renders an unread badge
  // when the user has open reports or pending org invitations. The hook
  // returns `undefined` until the first fetch settles; we treat that as 0.
  const nav = useNavSummary();
  const total = nav.data?.total_badge_count ?? 0;
  const openReports = nav.data?.open_user_reports ?? 0;
  const pendingInvites = nav.data?.pending_invitations ?? 0;
  const badgeText = total > 99 ? '99+' : String(total);

  useEffect(() => {
    if (!open) return;
    telemetry.bellOpened({ notif_count: total });
    announce(
      total === 0
        ? 'No notifications'
        : `${total} notification${total === 1 ? '' : 's'}`,
      'polite',
    );
  }, [open, announce, total]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={total > 0 ? `Notifications, ${total} unread` : 'Notifications'}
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
        <div className="border-b border-border px-4 py-3">
          <h2 id={titleId} className="text-sm font-semibold text-foreground">
            Notifications
          </h2>
        </div>
        {total > 0 ? (
          <ul
            role="status"
            aria-live="polite"
            aria-atomic="true"
            className="divide-y divide-border"
            id={descriptionId}
            data-testid="header-bell-list"
          >
            {openReports > 0 ? (
              <li className="px-4 py-3">
                <Link
                  to="/reports"
                  className="block text-sm font-medium hover:underline"
                  data-testid="header-bell-row-reports"
                  onClick={() => setOpen(false)}
                >
                  {openReports === 1 ? '1 open report' : `${openReports} open reports`}
                </Link>
                <p className="text-xs text-muted-foreground">
                  Track status and admin replies on the reports page.
                </p>
              </li>
            ) : null}
            {pendingInvites > 0 ? (
              <li className="px-4 py-3">
                <Link
                  to="/dashboard"
                  className="block text-sm font-medium hover:underline"
                  data-testid="header-bell-row-invites"
                  onClick={() => setOpen(false)}
                >
                  {pendingInvites === 1
                    ? '1 pending invitation'
                    : `${pendingInvites} pending invitations`}
                </Link>
                <p className="text-xs text-muted-foreground">
                  Accept or decline from your dashboard.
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
              No notifications yet
            </p>
            <p className="text-xs text-muted-foreground">
              We&apos;ll let you know when something needs your attention.
            </p>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
