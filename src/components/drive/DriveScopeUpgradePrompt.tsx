// DriveScopeUpgradePrompt (T-GDRIVE-70) — an inline banner shown when a Drive
// feature needs a broader OAuth scope than the user originally granted (e.g. a
// surface that requires `drive.readonly` over the baseline `drive.file`).
//
// Click "Grant access" → POST /api/drive/scope-upgrade with the required
// scopes → the backend returns an incremental-consent Google authorize URL →
// we navigate the top frame to it (same pattern as the initial connect: a
// bearer-authed JSON fetch, never a backend 302, because a full-page nav can't
// carry the bearer token — see useDriveConnection header).
//
// Edge cases:
//   - DRIVE_SCOPE_ALREADY_GRANTED (409): every requested scope is already
//     present. We treat it as success (the feature is usable), fire the
//     success callback, and dismiss — no Google round-trip.
//   - any other failure → an inline <DriveErrorAlert> with the mapped action
//     (most scope-upgrade failures map to retry / reconnect).
//
// a11y: the banner is a polite live region (it appears in response to entering
// a gated feature, not a hard error). The error path swaps in the assertive
// <Alert>. Reduced motion: the only motion is the button spinner, which
// degrades via prefers-reduced-motion.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { ApiError } from '@/lib/api';
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion';
import { useDriveScopeUpgrade } from '@/features/drive/useDriveConnection';
import { DriveErrorAlert } from '@/components/drive/DriveErrorAlert';

/** Scope was already granted — backend says nothing to upgrade. */
const ALREADY_GRANTED_CODE = 'DRIVE_SCOPE_ALREADY_GRANTED';

export interface DriveScopeUpgradePromptProps {
  /** The OAuth scopes this feature needs (e.g. ['https://www.googleapis.com/auth/drive.readonly']). */
  scopes: string[];
  /** Called when scopes are already granted (no redirect needed). */
  onAlreadyGranted?: () => void;
  /** Called to dismiss the banner ("Not now"). */
  onDismiss?: () => void;
  className?: string;
}

export function DriveScopeUpgradePrompt({
  scopes,
  onAlreadyGranted,
  onDismiss,
  className,
}: DriveScopeUpgradePromptProps) {
  const { t } = useTranslation('integrations.drive');
  const reducedMotion = usePrefersReducedMotion();
  const upgrade = useDriveScopeUpgrade();
  const [error, setError] = useState<unknown>(null);

  function handleGrant() {
    setError(null);
    upgrade.mutate(scopes, {
      onSuccess: (data) => {
        // The backend returns the authorize URL; hand off the top frame.
        window.location.assign(data.url);
      },
      onError: (err) => {
        if (err instanceof ApiError && err.code === ALREADY_GRANTED_CODE) {
          toast.success(t('scopeUpgrade.success'));
          onAlreadyGranted?.();
          return;
        }
        // Surface the mapped recovery alert; retry re-runs the grant.
        setError(err);
      },
    });
  }

  if (error) {
    return (
      <DriveErrorAlert
        error={error}
        onRetry={() => {
          setError(null);
          handleGrant();
        }}
        onDismiss={onDismiss}
        className={className}
      />
    );
  }

  return (
    <div
      className={cn(
        'flex flex-col gap-3 rounded-lg border border-border bg-muted/40 px-4 py-3 sm:flex-row sm:items-center sm:justify-between',
        className,
      )}
      role="status"
      data-testid="drive-scope-upgrade-prompt"
    >
      <div className="flex items-start gap-2">
        <ShieldCheck className="mt-0.5 h-4 w-4 text-primary" aria-hidden="true" />
        <div className="flex flex-col">
          <span className="text-sm font-medium">{t('scopeUpgrade.banner.title')}</span>
          <span className="text-sm text-muted-foreground">
            {t('scopeUpgrade.banner.body')}
          </span>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {onDismiss ? (
          <Button variant="ghost" size="sm" onClick={onDismiss}>
            {t('scopeUpgrade.banner.dismiss')}
          </Button>
        ) : null}
        <Button
          size="sm"
          className="gap-2"
          disabled={upgrade.isPending}
          onClick={handleGrant}
        >
          {upgrade.isPending ? (
            <Loader2
              className={cn('h-4 w-4', reducedMotion ? '' : 'animate-spin')}
              aria-hidden="true"
            />
          ) : null}
          {t('scopeUpgrade.banner.cta')}
        </Button>
      </div>
    </div>
  );
}

export default DriveScopeUpgradePrompt;
