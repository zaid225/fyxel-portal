// DriveConnectStatus (T-GDRIVE-70) — a small, reusable status pill that reports
// the live Google Drive connection state. Other surfaces (the settings card, a
// tool runner header, the export tray) drop this in to show "where do I stand"
// without re-implementing the three-way state read.
//
// Three states, derived purely from `useDriveConnection()`:
//   connected            → green check + "Connected as {email}".
//   error-needs-reconnect → the connection exists but is broken (Google
//                           revoked the grant → backend marks status:'error',
//                           i.e. DRIVE_RECONNECT_REQUIRED). Shows a warning +
//                           a reconnect deep-link, because a plain "connect"
//                           wouldn't convey that re-auth is required.
//   not-connected         → muted dot + "Not connected".
//
// Loading renders a skeleton-height placeholder so the row doesn't shift. A
// failed STATUS READ (the query itself errored, distinct from a connection in
// state:'error') surfaces a <DriveErrorAlert> with retry.
//
// This is intentionally display-only — it does NOT own the connect button (the
// settings card does). It exposes the state so hosts can compose their own CTA,
// and offers a reconnect link only for the broken-grant case where that is the
// single correct recovery.

import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { useDriveConnection } from '@/features/drive/useDriveConnection';
import { DriveErrorAlert } from '@/components/drive/DriveErrorAlert';

const CONNECTIONS_PATH = '/settings/connections';

/** The resolved three-way connection state, exported for hosts that compose CTAs. */
export type DriveConnectionState = 'connected' | 'error' | 'not-connected';

/** Pure mapping from a DriveStatus to the display state. Tested directly. */
export function deriveConnectionState(status: {
  connected: boolean;
  status?: string;
}): DriveConnectionState {
  // A connection row can exist but be broken: the backend sets status:'error'
  // when Google rejected the refresh token (invalid_grant). Treat that as
  // needs-reconnect even though `connected` may still be true on a stale row.
  if (status.status === 'error') return 'error';
  return status.connected ? 'connected' : 'not-connected';
}

export interface DriveConnectStatusProps {
  /** Show the inline reconnect button in the error state. Default true. */
  showReconnect?: boolean;
  className?: string;
}

export function DriveConnectStatus({
  showReconnect = true,
  className,
}: DriveConnectStatusProps) {
  const { t } = useTranslation('integrations.drive');
  const { data, isLoading, isError, error, refetch } = useDriveConnection();

  if (isLoading) {
    return <Skeleton className={cn('h-6 w-44 rounded-md', className)} data-testid="drive-status-loading" />;
  }

  // The status READ itself failed (network / 5xx) — distinct from a connection
  // that is present-but-broken. Offer retry via the shared error alert.
  if (isError || !data) {
    return (
      <DriveErrorAlert
        error={error ?? 'DRIVE_OAUTH_STATUS_READ_FAIL'}
        onRetry={() => refetch().then(() => undefined)}
        autoFocus={false}
        className={className}
      />
    );
  }

  const state = deriveConnectionState(data);

  if (state === 'connected') {
    return (
      <span
        className={cn('inline-flex items-center gap-2 text-sm', className)}
        data-testid="drive-status"
        data-state="connected"
      >
        <CheckCircle2 className="h-4 w-4 text-primary" aria-hidden="true" />
        {data.accountEmail
          ? t('status.connectedAs', { email: data.accountEmail })
          : t('status.connected')}
      </span>
    );
  }

  if (state === 'error') {
    return (
      <span
        className={cn('inline-flex flex-wrap items-center gap-2 text-sm', className)}
        role="status"
        data-testid="drive-status"
        data-state="error"
      >
        <AlertTriangle className="h-4 w-4 text-destructive" aria-hidden="true" />
        <span className="text-muted-foreground">{t('status.revoked')}</span>
        {showReconnect ? (
          <Button asChild variant="outline" size="sm">
            <Link to={CONNECTIONS_PATH}>{t('connect.button.reconnect')}</Link>
          </Button>
        ) : null}
      </span>
    );
  }

  return (
    <span
      className={cn('inline-flex items-center gap-2 text-sm text-muted-foreground', className)}
      data-testid="drive-status"
      data-state="not-connected"
    >
      <span
        className="h-2 w-2 rounded-full bg-muted-foreground/50"
        aria-hidden="true"
      />
      {t('status.disconnected')}
    </span>
  );
}

export default DriveConnectStatus;
