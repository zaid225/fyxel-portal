// DriveConnectionCard — connect / disconnect / status for Google Drive
// (Google Drive Phase 1 — Connect; portal Task 6).
//
// States rendered:
//   - loading  → skeleton in place of the action row.
//   - error    → inline retry (status read failed).
//   - connected → "Connected as {email}" + Disconnect (with confirm dialog).
//   - disconnected → primary "Connect Google Drive" button.
//
// All user-visible copy flows through t('settings.connections', …) per
// PRD-19. Backend error codes render via t('settings.connections',
// 'drive.errors.<CODE>') with a generic fallback.

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, CheckCircle2, Loader2, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@clerk/clerk-react';
import { ApiError } from '@/lib/api';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import {
  useDriveConnection,
  useDriveDisconnect,
  startDriveConnect,
} from '@/features/drive/useDriveConnection';
import { useDriveEntitlement } from '@/features/drive/useDriveEntitlement';

const PRICING_PATH = '/pricing';

export function DriveConnectionCard() {
  const { t } = useTranslation('settings.connections');
  const { getToken } = useAuth();
  const { data, isLoading, isError, isFetching, refetch } = useDriveConnection();
  const { driveEnabled, isLoading: entitlementLoading } = useDriveEntitlement();
  const disconnect = useDriveDisconnect();
  const [connecting, setConnecting] = useState(false);

  /** Resolve a backend error code to localized copy, falling back to generic. */
  const errorCopy = (err: unknown): string => {
    const code = err instanceof ApiError ? err.code : undefined;
    return t([`drive.errors.${code}`, 'drive.errors.generic'].filter(Boolean) as string[]);
  };

  const handleConnect = async () => {
    setConnecting(true);
    try {
      const token = await getToken();
      // On success the page navigates away; only the failure path returns here.
      await startDriveConnect(token);
    } catch (err) {
      setConnecting(false);
      toast.error(errorCopy(err));
    }
  };

  const handleDisconnect = () => {
    disconnect.mutate(undefined, {
      onSuccess: () => toast.success(t('drive.disconnectSuccess')),
      onError: (err) => toast.error(errorCopy(err)),
    });
  };

  return (
    <Card data-testid="drive-connection-card">
      <CardHeader>
        <CardTitle>{t('drive.title')}</CardTitle>
        <CardDescription>{t('drive.description')}</CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <Skeleton className="h-10 w-48 rounded-md" />
        ) : isError ? (
          <div
            className="flex flex-col items-start gap-3 sm:flex-row sm:items-center"
            role="alert"
          >
            <span className="flex items-center gap-2 text-sm text-muted-foreground">
              <AlertTriangle
                className="h-4 w-4 text-destructive"
                aria-hidden="true"
              />
              {t('drive.statusError')}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={isFetching}
              onClick={() => void refetch()}
            >
              {isFetching ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                  {t('drive.retrying')}
                </>
              ) : (
                t('drive.retry')
              )}
            </Button>
          </div>
        ) : data?.connected ? (
          <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span className="flex items-center gap-2 text-sm">
              <CheckCircle2
                className="h-4 w-4 text-primary"
                aria-hidden="true"
              />
              {data.accountEmail
                ? t('drive.connectedAs', { email: data.accountEmail })
                : t('drive.connected')}
            </span>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={disconnect.isPending}
                >
                  {disconnect.isPending ? (
                    <>
                      <Loader2
                        className="h-4 w-4 animate-spin motion-reduce:animate-none"
                        aria-hidden="true"
                      />
                      {t('drive.disconnecting')}
                    </>
                  ) : (
                    t('drive.disconnect')
                  )}
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>
                    {t('drive.disconnectConfirm.title')}
                  </AlertDialogTitle>
                  <AlertDialogDescription>
                    {t('drive.disconnectConfirm.body')}
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>
                    {t('drive.disconnectConfirm.cancel')}
                  </AlertDialogCancel>
                  <AlertDialogAction onClick={handleDisconnect}>
                    {t('drive.disconnectConfirm.ok')}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        ) : !driveEnabled ? (
          // Not connected AND plan doesn't include Drive → swap the connect
          // action for an upgrade affordance. (The connected branch above stays
          // available regardless of entitlement so a downgraded user can still
          // disconnect — mirrors the backend leaving /status + /disconnect open.)
          <div
            className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between"
            data-testid="drive-upgrade-cta"
          >
            <span className="flex items-center gap-2 text-sm text-muted-foreground">
              <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
              {t('drive.upgrade.body')}
            </span>
            <Button asChild disabled={entitlementLoading}>
              <Link to={PRICING_PATH}>{t('drive.upgrade.cta')}</Link>
            </Button>
          </div>
        ) : (
          <Button onClick={() => void handleConnect()} disabled={connecting}>
            {connecting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                {t('drive.connecting')}
              </>
            ) : (
              t('drive.connect')
            )}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
