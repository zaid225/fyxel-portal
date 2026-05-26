// AnnouncementBanner (T-109 + RATE-LIMIT-FOLLOWUP-02, OQ-40 portal-side).
//
// Renders the top active announcement returned by GET /api/announcements/active.
//   - Backend returns the list pre-sorted by priority asc → starts_at desc,
//     so we render announcements[0] (single banner at a time; future
//     enhancement can stack — see planning/004-batch-04).
//   - Sticky banners cannot be dismissed (no X icon, no auto-dismiss).
//   - Dismissible banners write to localStorage + (if signed-in) POST the
//     server dismissal.
//   - Ephemeral banners auto-dismiss after 10s on the client; the timer
//     is cleared on unmount so a re-render does not leak.
//   - CTA click + view tracking: when the /active payload carries an
//     HMAC `track_token` (RATE-LIMIT-FOLLOWUP-02), both events fire
//     regardless of auth state — the token is the single-use abuse
//     gate. When the token is absent (current backend state), we keep
//     the OQ-40 conservative default: click-only, signed-in-only.
//   - Body is rendered as plain text. Raw HTML render is forbidden by
//     Standards S26; no `marked` / `DOMPurify` is currently in the bundle
//     and we did not add one to keep the gz budget (< 5 KiB delta).
//
// Replaces the Batch 01 placeholder.

import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertOctagon, AlertTriangle, Info, Sparkles, Wrench, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  useActiveAnnouncements,
  useDismissAnnouncement,
  useTrackAnnouncement,
  type Announcement,
  type AnnouncementType,
} from '@/hooks/useAnnouncements';
import { cn } from '@/lib/utils';

const EPHEMERAL_AUTO_DISMISS_MS = 10_000;

type TypeStyle = {
  wrapper: string;
  icon: typeof Info;
  iconColor: string;
};

// Tailwind v4 token classes only (no raw hex). Each type pairs a tinted
// background with a foreground that meets WCAG AA in both light/dark.
const TYPE_STYLES: Record<AnnouncementType, TypeStyle> = {
  info: {
    wrapper:
      'border-blue-200 bg-blue-50 text-blue-950 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-50',
    iconColor: 'text-blue-600 dark:text-blue-300',
    icon: Info,
  },
  warning: {
    wrapper:
      'border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-50',
    iconColor: 'text-amber-600 dark:text-amber-300',
    icon: AlertTriangle,
  },
  incident: {
    wrapper:
      'border-red-200 bg-red-50 text-red-950 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-50',
    iconColor: 'text-red-600 dark:text-red-300',
    icon: AlertOctagon,
  },
  maintenance: {
    wrapper:
      'border-purple-200 bg-purple-50 text-purple-950 dark:border-purple-900/60 dark:bg-purple-950/40 dark:text-purple-50',
    iconColor: 'text-purple-600 dark:text-purple-300',
    icon: Wrench,
  },
  product_update: {
    wrapper:
      'border-emerald-200 bg-emerald-50 text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-50',
    iconColor: 'text-emerald-600 dark:text-emerald-300',
    icon: Sparkles,
  },
};

export function AnnouncementBannerContainer() {
  const { data: announcements, isLoading, isError } = useActiveAnnouncements();

  // AC: Loading should not reserve layout space (no skeleton).
  // AC: Errors fail silently — banner is non-critical UI.
  // AC: Empty list renders nothing.
  if (isLoading || isError) return null;
  const top = announcements?.[0];
  if (!top) return null;

  // `key` on the inner banner ensures effects (auto-dismiss timer) reset
  // cleanly when the backend swaps in a new top announcement.
  return <AnnouncementBanner key={top.id} announcement={top} />;
}

interface BannerProps {
  announcement: Announcement;
}

function AnnouncementBanner({ announcement }: BannerProps) {
  const { t } = useTranslation(['nav']);
  const dismiss = useDismissAnnouncement();
  const track = useTrackAnnouncement();
  const style = TYPE_STYLES[announcement.type] ?? TYPE_STYLES.info;
  const Icon = style.icon;
  const isSticky = announcement.visibility_mode === 'sticky';
  const isEphemeral = announcement.visibility_mode === 'ephemeral';
  const hasCta = Boolean(announcement.cta_label && announcement.cta_url);

  // Ephemeral banners self-dismiss after a fixed 10s window. We don't
  // tie this to `ends_at` because ephemeral is a UX category ("I want
  // this gone shortly after the user sees it"), not a time window.
  useEffect(() => {
    if (!isEphemeral) return;
    const id = announcement.id;
    const timer = window.setTimeout(() => {
      dismiss.mutate(id);
    }, EPHEMERAL_AUTO_DISMISS_MS);
    return () => window.clearTimeout(timer);
    // `dismiss.mutate` is referentially stable across renders (TanStack
    // Query guarantee); we depend on the id so a swap re-arms the timer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [announcement.id, isEphemeral]);

  // RATE-LIMIT-FOLLOWUP-02 — fire view-on-mount when the announcement
  // carries an HMAC track_token. The hook is a no-op for view when no
  // token is present (OQ-40 conservative default), so this effect is
  // safe to leave unconditional. AnnouncementBannerContainer remounts
  // this component with a fresh `key={top.id}` whenever the top item
  // changes, so each banner appearance fires exactly one view.
  useEffect(() => {
    track(announcement.id, 'view', announcement.track_token);
    // We intentionally depend on the id only — `track` is referentially
    // stable across renders (useCallback) and re-firing on every render
    // would over-count views.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [announcement.id]);

  const handleCtaClick = () => {
    track(announcement.id, 'click', announcement.track_token);
  };

  const handleDismiss = () => {
    dismiss.mutate(announcement.id);
  };

  return (
    <div
      role="status"
      aria-live="polite"
      data-announcement-id={announcement.id}
      className={cn(
        'flex w-full items-center gap-3 border-b px-3 py-2 text-sm sm:px-4',
        style.wrapper,
      )}
    >
      <Icon
        className={cn('h-4 w-4 flex-shrink-0', style.iconColor)}
        aria-hidden="true"
      />

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="truncate font-medium">{announcement.title}</span>
          {announcement.body && (
            <span className="truncate text-current/80 sm:flex-1">
              {announcement.body}
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-shrink-0 items-center gap-1.5">
        {hasCta && (
          <Button asChild size="sm" variant="secondary" className="h-7 px-2.5 text-xs">
            <a
              href={announcement.cta_url ?? '#'}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleCtaClick}
            >
              {announcement.cta_label}
            </a>
          </Button>
        )}
        {!isSticky && (
          <button
            type="button"
            aria-label={t('nav:announcement.dismiss')}
            onClick={handleDismiss}
            disabled={dismiss.isPending}
            className={cn(
              'inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors',
              'hover:bg-current/10 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-current',
              'disabled:pointer-events-none disabled:opacity-50',
            )}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
