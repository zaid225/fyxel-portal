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
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useAnnounce } from '@/lib/accessibility';
import { telemetry } from '@/lib/telemetry';
import { cn } from '@/lib/utils';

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

  // Fire telemetry + global SR announcement once per open transition. We use
  // an effect (not the onOpenChange handler alone) so the announcement only
  // happens after Radix has actually mounted the content — avoiding a stale
  // announce if React batches the state change with another update that
  // immediately closes the popover.
  useEffect(() => {
    if (!open) return;
    telemetry.bellOpened({ notif_count: 0 });
    announce('No notifications', 'polite');
  }, [open, announce]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Notifications"
          aria-haspopup="dialog"
          aria-expanded={open}
          className={cn('relative', className)}
        >
          <Bell className="h-5 w-5" />
          {/* Unread-count dot slot (PRD-19 will hydrate). Hidden at MVP. */}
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
      </PopoverContent>
    </Popover>
  );
}
