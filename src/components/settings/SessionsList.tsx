// SessionsList (T-SEC-07).
//
// Renders the multi-device sessions surface inside the
// /settings/account?tab=sessions slot. Spec: PRD-15 §8.4 (the ASCII
// mockup) + §8.5 (refresh strategy) + §8.6 (mobile) + §19.3 (a11y).
//
// Anatomy:
//
//   ┌─ Header ("Active sessions" + small caption)
//   ├─ "This device" card (always the current session, even if alone)
//   ├─ "Other sessions (N)" section, present iff N > 0:
//   │    Stack of cards, each with a [Revoke] button
//   │    Bottom CTA: [Sign out of all other sessions]
//   │    AlertDialog confirms revoke-all
//   └─ Loading / error / empty-other states
//
// Optimistic UI:
//   - Per-row revoke: button shows spinner; the row is NOT removed from
//     the cache locally (the hook does the cache invalidation on success
//     so a single source of truth refetches the list). If we did
//     speculative remove + restore-on-failure, a fast double-click could
//     race the cache; the spinner-on-button pattern is the same shape
//     the existing FeedbackModal uses for in-flight submit.
//   - Revoke-all: button shows spinner inside the dialog primary
//     action; on success the dialog closes and the success toast fires.
//
// Pagination (§19.1): if a user has >20 sessions we show only the first
// 20 with a "Show all" toggle that flips a local boolean. Revoke-all
// still revokes EVERYTHING server-side (it ignores FE pagination per
// §19.1) so users with 100 sessions don't need to paginate just to nuke.
//
// A11y:
//   - useAnnounce fires "Session revoked" and "All other sessions
//     signed out" per §19.3.
//   - The dialog uses Radix AlertDialog (focus-trap + Esc-close built-in).
//   - The revoke button on each row carries aria-label that includes the
//     row's browser/os string so a screen-reader user gets unambiguous
//     context: "Revoke session Safari on iPhone, Mumbai".

import { useMemo, useState } from 'react';
import {
  Loader2,
  LogOut,
  Monitor,
  Smartphone,
  Tablet,
  RefreshCw,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useAnnounce } from '@/lib/accessibility';
import {
  useRefetchSessions,
  useRevokeAllOtherSessions,
  useRevokeSession,
  useSessions,
  type UserSession,
} from '@/hooks/useSessions';

/** §19.1: cap visible rows at 20; "Show all" expands. */
const PAGE_SIZE = 20;

/* -------------------------------------------------------------------------- */
/*  Helpers                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Compact "x ago" / "in x" using Intl.RelativeTimeFormat. No date-fns
 * dep — keeps the bundle small (RTF is native). Picks the largest unit
 * that yields a non-zero magnitude so the label reads like "Active 14
 * hours ago" rather than "Active 50400 seconds ago".
 */
const RELATIVE_UNITS: Array<{ unit: Intl.RelativeTimeFormatUnit; ms: number }> = [
  { unit: 'year', ms: 365 * 24 * 60 * 60 * 1000 },
  { unit: 'month', ms: 30 * 24 * 60 * 60 * 1000 },
  { unit: 'week', ms: 7 * 24 * 60 * 60 * 1000 },
  { unit: 'day', ms: 24 * 60 * 60 * 1000 },
  { unit: 'hour', ms: 60 * 60 * 1000 },
  { unit: 'minute', ms: 60 * 1000 },
  { unit: 'second', ms: 1000 },
];

const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });

function relativeTimeFrom(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '—';
  const deltaMs = ts - Date.now();
  const absMs = Math.abs(deltaMs);
  // Under a minute we display "Active now" / "Just now" via the caller's
  // own label, but for safety this helper returns "just now" for tiny deltas.
  if (absMs < 30_000) return 'just now';
  for (const { unit, ms } of RELATIVE_UNITS) {
    if (absMs >= ms) {
      const value = Math.round(deltaMs / ms);
      return rtf.format(value, unit);
    }
  }
  return rtf.format(Math.round(deltaMs / 1000), 'second');
}

/** "Active now" if within 60 s, else relative; per §8.4 mockup ("Active now"). */
function formatLastActive(iso: string): string {
  const ageMs = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ageMs)) return '—';
  if (ageMs < 60_000) return 'Active now';
  return `Last active ${relativeTimeFrom(iso)}`;
}

/** "Started 2 days ago"; for very old ones falls back to a localised date. */
function formatStarted(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '—';
  const ageMs = Date.now() - ts;
  // Over 90 days: drop relative wording (loses meaning).
  if (ageMs > 90 * 24 * 60 * 60 * 1000) {
    return `Started ${new Date(ts).toLocaleDateString()}`;
  }
  return `Started ${relativeTimeFrom(iso)}`;
}

function locationLine(geo: UserSession['geo']): string {
  if (geo.city && geo.country) return `${geo.city}, ${geo.country}`;
  if (geo.country) return geo.country;
  if (geo.city) return geo.city;
  return 'Location unavailable';
}

function DeviceIcon({ kind, className }: { kind: string | null | undefined; className?: string }) {
  const normalized = (kind ?? '').toLowerCase();
  if (normalized === 'mobile') return <Smartphone className={className} aria-hidden />;
  if (normalized === 'tablet') return <Tablet className={className} aria-hidden />;
  return <Monitor className={className} aria-hidden />;
}

/**
 * "Browser on OS" — but the upstream (Clerk) session activity often has no OS
 * (and occasionally no browser). NEVER interpolate raw null/undefined — that
 * rendered the literal "Chrome 145 on null" to users. Degrade gracefully:
 * both → "Chrome 145 on Windows"; browser only → "Chrome 145"; os only →
 * "Windows"; neither → "Unknown device".
 */
export function chromeLine(s: UserSession): string {
  const browser = s.client.browser?.trim() ?? '';
  const os = s.client.os?.trim() ?? '';
  if (browser && os) return `${browser} on ${os}`;
  if (browser) return browser;
  if (os) return os;
  return 'Unknown device';
}

/* -------------------------------------------------------------------------- */
/*  Row                                                                       */
/* -------------------------------------------------------------------------- */

interface SessionRowProps {
  session: UserSession;
  /** When true the row hides the [Revoke] button and shows a "Current" badge. */
  isCurrent?: boolean;
  /** True while THIS row's revoke is in flight. */
  isRevoking?: boolean;
  /** Disable [Revoke] (e.g. while revoke-all is in flight). */
  disabled?: boolean;
  onRevoke?: () => void;
}

function SessionRow({ session, isCurrent, isRevoking, disabled, onRevoke }: SessionRowProps) {
  const chrome = chromeLine(session);
  return (
    <Card
      className="p-4 sm:p-5"
      data-testid={isCurrent ? 'sessions-row-current' : 'sessions-row-other'}
      data-session-id={session.id}
    >
      <div className="flex items-start gap-4">
        <div className="rounded-md bg-muted p-2 text-muted-foreground">
          <DeviceIcon kind={session.client.device_type} className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-medium text-foreground truncate">{chrome}</p>
            {isCurrent ? (
              <Badge variant="secondary" data-testid="sessions-current-badge">
                Current
              </Badge>
            ) : null}
          </div>
          <p className="mt-1 text-sm text-muted-foreground truncate">
            {locationLine(session.geo)}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {formatLastActive(session.last_active_at)}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground/80">
            {formatStarted(session.created_at)}
          </p>
        </div>
        {!isCurrent && onRevoke ? (
          <Button
            variant="outline"
            size="sm"
            onClick={onRevoke}
            disabled={disabled || isRevoking}
            aria-label={`Revoke session ${chrome}, ${locationLine(session.geo)}`}
            data-testid="sessions-revoke-button"
          >
            {isRevoking ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
                Revoking
              </>
            ) : (
              'Revoke'
            )}
          </Button>
        ) : null}
      </div>
    </Card>
  );
}

/* -------------------------------------------------------------------------- */
/*  States                                                                    */
/* -------------------------------------------------------------------------- */

function LoadingState() {
  return (
    <div className="space-y-4" data-testid="sessions-loading">
      <Skeleton className="h-5 w-32" />
      <Skeleton className="h-24 w-full rounded-xl" />
      <Skeleton className="h-5 w-40" />
      <Skeleton className="h-24 w-full rounded-xl" />
      <Skeleton className="h-24 w-full rounded-xl" />
    </div>
  );
}

function ErrorState({ onRetry }: { onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="rounded-lg border border-destructive/50 bg-destructive/5 p-4 text-sm text-destructive"
      data-testid="sessions-error"
    >
      <div className="flex items-start gap-3">
        <div className="flex-1">
          <p className="font-medium">Couldn't load sessions.</p>
          <p className="mt-1 text-destructive/90">
            Check your connection and try again.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={onRetry}
          data-testid="sessions-error-retry"
        >
          <RefreshCw className="mr-2 h-4 w-4" aria-hidden />
          Try again
        </Button>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Main                                                                      */
/* -------------------------------------------------------------------------- */

export function SessionsList() {
  const { announce } = useAnnounce();
  const { data: sessions, isLoading, isError } = useSessions();
  const refetch = useRefetchSessions();

  const revokeOne = useRevokeSession();
  const revokeAll = useRevokeAllOtherSessions();

  const [showAll, setShowAll] = useState(false);
  const [revokeAllOpen, setRevokeAllOpen] = useState(false);
  /** Set of session ids whose individual revoke is in flight (component-owned). */
  const [inFlight, setInFlight] = useState<Set<string>>(() => new Set());

  // Defensive split. The backend should already return the current session
  // first per §8.1, but if the contract changes we still produce sensible UI.
  const { current, others } = useMemo(() => {
    if (!sessions) return { current: null as UserSession | null, others: [] as UserSession[] };
    let curr: UserSession | null = null;
    const rest: UserSession[] = [];
    for (const s of sessions) {
      if (s.is_current && curr === null) curr = s;
      else rest.push(s);
    }
    return { current: curr, others: rest };
  }, [sessions]);

  const visibleOthers = useMemo(
    () => (showAll ? others : others.slice(0, PAGE_SIZE)),
    [others, showAll],
  );
  const hiddenCount = others.length - visibleOthers.length;

  // Display fallback for the "current" slot — if the backend forgot to
  // flag `is_current` on any row, we fall back to the first session so the
  // user still sees something. Computed before early-returns so the
  // narrowing below is type-stable.
  const displayCurrent: UserSession | undefined = current ?? sessions?.[0];

  if (isLoading) return <LoadingState />;
  if (isError) return <ErrorState onRetry={refetch} />;
  if (!sessions || sessions.length === 0 || !displayCurrent) {
    // Defensive: signed-in users always have at least 1 session (their own).
    // If the contract returns empty (e.g. backend bug), show an empty card
    // rather than nothing — gives the user something to retry from.
    return (
      <div className="text-sm text-muted-foreground" data-testid="sessions-empty">
        No active sessions found.
        <Button variant="link" size="sm" onClick={refetch} className="ml-1 px-1">
          Refresh
        </Button>
      </div>
    );
  }

  const handleRevokeOne = (session: UserSession) => {
    setInFlight((prev) => {
      const next = new Set(prev);
      next.add(session.id);
      return next;
    });
    revokeOne.mutate(session.id, {
      onSuccess: () => {
        announce('Session revoked');
        toast.success(`Signed out ${chromeLine(session)}`);
      },
      onError: (err) => {
        toast.error(err.message || 'Could not revoke session. Please try again.');
      },
      onSettled: () => {
        setInFlight((prev) => {
          const next = new Set(prev);
          next.delete(session.id);
          return next;
        });
      },
    });
  };

  const handleRevokeAll = () => {
    revokeAll.mutate(undefined, {
      onSuccess: (count) => {
        setRevokeAllOpen(false);
        announce('All other sessions signed out');
        toast.success(
          count === 1
            ? 'Signed out of 1 other session.'
            : `Signed out of ${count} other sessions.`,
        );
      },
      onError: (err) => {
        toast.error(err.message || 'Could not sign out other sessions.');
      },
    });
  };

  const anyRowRevoking = inFlight.size > 0;
  const revokeAllInFlight = revokeAll.isPending;

  return (
    <div className="space-y-6" data-testid="sessions-list">
      {/* THIS DEVICE — always present whenever sessions has any entries. */}
      <section aria-labelledby="sessions-current-heading" className="space-y-3">
        <h3
          id="sessions-current-heading"
          className="text-sm font-medium text-muted-foreground"
        >
          This device
        </h3>
        {/* `displayCurrent` is `current ?? sessions[0]` — guaranteed
            defined here because the empty-list branch returned above.
            The fallback covers the edge case where the backend forgets
            to flag any row with `is_current: true`. */}
        <SessionRow session={displayCurrent} isCurrent />
        {current === null ? (
          <p className="text-xs text-muted-foreground/80">
            Couldn't determine your current device; showing the most recent session.
          </p>
        ) : null}
      </section>

      {/* OTHER SESSIONS — omitted entirely when only the current session exists (§8.4). */}
      {others.length > 0 ? (
        <section aria-labelledby="sessions-others-heading" className="space-y-3">
          <h3
            id="sessions-others-heading"
            className="text-sm font-medium text-muted-foreground"
          >
            Other sessions ({others.length})
          </h3>
          <div className="space-y-3">
            {visibleOthers.map((s) => (
              <SessionRow
                key={s.id}
                session={s}
                isRevoking={inFlight.has(s.id)}
                disabled={revokeAllInFlight}
                onRevoke={() => handleRevokeOne(s)}
              />
            ))}
          </div>
          {hiddenCount > 0 ? (
            <div className="pt-1">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowAll(true)}
                data-testid="sessions-show-all"
              >
                Show all ({others.length})
              </Button>
            </div>
          ) : null}
          <div className="pt-2 sm:pt-3">
            <Button
              variant="destructive"
              className="w-full sm:w-auto"
              onClick={() => setRevokeAllOpen(true)}
              disabled={anyRowRevoking || revokeAllInFlight}
              data-testid="sessions-revoke-all"
            >
              <LogOut className="mr-2 h-4 w-4" aria-hidden />
              Sign out of all other sessions
            </Button>
          </div>
        </section>
      ) : null}

      {/* Revoke-all confirmation dialog (§8.4 "Revoking all others"). */}
      <AlertDialog open={revokeAllOpen} onOpenChange={setRevokeAllOpen}>
        <AlertDialogContent data-testid="sessions-revoke-all-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>
              Sign out from {others.length} other{' '}
              {others.length === 1 ? 'device' : 'devices'}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This will end all sessions other than your current one. You'll
              stay signed in here.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={revokeAllInFlight}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                // Prevent the default close-on-click so the button can show
                // its in-flight state until the request resolves.
                e.preventDefault();
                handleRevokeAll();
              }}
              disabled={revokeAllInFlight}
              data-testid="sessions-revoke-all-confirm"
            >
              {revokeAllInFlight ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
                  Signing out
                </>
              ) : (
                'Sign out all'
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export default SessionsList;
