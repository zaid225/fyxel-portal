// SaveToDriveButton — export a completed output asset straight to Google Drive
// (Google Drive Phase 3 — Export / Part B Task B2).
//
// Two states, gated on the Phase 1 connection (`useDriveConnection`):
//   - Connected  → "Save to Google Drive" → on click, fetch a FRESH picker
//     access token (Drive `drive.file` tokens are short-lived, so we never
//     reuse one) and hand it + the output asset id to node-processor-app
//     (`/assets/:id/export-to-drive`). Node downloads the asset from its R2 and
//     uploads it to Drive. On success we toast with an "Open" action linking the
//     returned `webViewLink` (when Drive supplies one).
//   - Not connected → "Connect Google Drive" deep-link to /settings/connections.
//
// Mirrors `DriveImportButton`'s connection gating, error mapping, and toast
// patterns. i18n: the `integrations.drive` namespace — Save-button copy lives
// under `saveToDrive.*`; Drive error codes render via the existing
// `errors.code.<CODE>` map with a generic fallback (PRD-19 §8.1).

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@clerk/clerk-react';
import { toast } from 'sonner';
import { HardDrive, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api';
import { exportToDrive } from '@/lib/mediaApi';
import { useDriveConnection } from '@/features/drive/useDriveConnection';
import { useDriveEntitlement } from '@/features/drive/useDriveEntitlement';
import { fetchPickerCredentials } from '@/features/drive/useDrivePicker';

const CONNECTIONS_PATH = '/settings/connections';
const PRICING_PATH = '/pricing';

/** A Drive call rejected because the user's plan doesn't include Drive. */
const PLAN_REQUIRED_CODE = 'DRIVE_PLAN_REQUIRED';

export interface SaveToDriveButtonProps {
  /** The completed job's primary output asset id (node `assets` table). */
  assetId: string;
  /** Optional target filename in Drive; node falls back to the asset filename. */
  filename?: string;
  /** Visual variant override; defaults to `outline` to sit beside Download. */
  variant?: 'default' | 'outline' | 'secondary';
}

export function SaveToDriveButton({
  assetId,
  filename,
  variant = 'outline',
}: SaveToDriveButtonProps) {
  const { t } = useTranslation('integrations.drive');
  const { getToken } = useAuth();
  const connection = useDriveConnection();
  const { driveEnabled, isLoading: entitlementLoading } = useDriveEntitlement();
  const [submitting, setSubmitting] = useState(false);

  const isConnected = connection.data?.connected === true;

  /** Render a backend error code via the localized drive error map. */
  function describeError(err: unknown): { code: string; message: string } {
    const code = err instanceof ApiError ? err.code : 'DRIVE_UNKNOWN';
    const message = t([`errors.code.${code}`, 'errors.code.DRIVE_UNKNOWN'], {
      defaultValue: code,
    });
    return { code, message };
  }

  /** A revoked/expired Drive token → reconnect prompt with a deep-link. */
  function handleError(err: unknown) {
    const { code, message } = describeError(err);
    if (code === PLAN_REQUIRED_CODE) {
      // Defense in depth: the button is gated below, but a stale entitlement
      // cache could still let a non-entitled user click through. Map the
      // backend 403 to an upgrade toast → /pricing (mirrors reconnect).
      toast.error(message, {
        action: {
          label: t('errors.action.upgrade', { defaultValue: 'Upgrade to Pro' }),
          onClick: () => {
            window.location.assign(PRICING_PATH);
          },
        },
      });
    } else if (code === 'DRIVE_RECONNECT_REQUIRED' || code === 'DRIVE_NOT_CONNECTED') {
      toast.error(message, {
        action: {
          label: t('errors.action.reconnect', { defaultValue: 'Reconnect Drive' }),
          onClick: () => {
            window.location.assign(CONNECTIONS_PATH);
          },
        },
      });
      void connection.refetch();
    } else {
      toast.error(message);
    }
  }

  async function handleSave() {
    setSubmitting(true);
    try {
      // 1. Pull a Clerk token (for node auth) + a FRESH short-lived Drive access
      //    token (the picker-token route re-mints it; tokens expire ~1h so we
      //    never cache one across clicks).
      const clerkToken = await getToken();
      if (!clerkToken) throw new Error('Not signed in');
      const creds = await fetchPickerCredentials(clerkToken);

      // 2. Node downloads the output asset from R2 and uploads it to Drive.
      const res = await exportToDrive(clerkToken, {
        assetId,
        driveAccessToken: creds.accessToken,
        ...(filename ? { filename } : {}),
      });

      // 3. Toast success — link the result when Drive supplies a webViewLink.
      if (res.webViewLink) {
        const link = res.webViewLink;
        toast.success(t('saveToDrive.saved'), {
          action: {
            label: t('saveToDrive.open'),
            onClick: () => {
              window.open(link, '_blank', 'noopener,noreferrer');
            },
          },
        });
      } else {
        toast.success(t('saveToDrive.saved'));
      }
    } catch (err) {
      handleError(err);
    } finally {
      setSubmitting(false);
    }
  }

  // While the connection OR entitlement status is loading, render a disabled
  // placeholder so the layout doesn't shift (and we never flash the wrong CTA).
  if (connection.isLoading || entitlementLoading) {
    return (
      <Button type="button" variant={variant} disabled className="gap-2">
        <HardDrive className="h-4 w-4" aria-hidden="true" />
        {t('saveToDrive.idle')}
      </Button>
    );
  }

  // Plan doesn't include Drive → upgrade CTA instead of the export action.
  if (!driveEnabled) {
    return (
      <Button asChild type="button" variant={variant} className="gap-2" data-testid="save-to-drive-upgrade">
        <Link to={PRICING_PATH}>
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          {t('saveToDrive.upgrade')}
        </Link>
      </Button>
    );
  }

  if (!isConnected) {
    return (
      <Button asChild type="button" variant={variant} className="gap-2">
        <Link to={CONNECTIONS_PATH}>
          <HardDrive className="h-4 w-4" aria-hidden="true" />
          {t('saveToDrive.connect')}
        </Link>
      </Button>
    );
  }

  return (
    <Button
      type="button"
      variant={variant}
      className="gap-2"
      onClick={() => void handleSave()}
      disabled={submitting}
      aria-label={t('saveToDrive.idle')}
    >
      <HardDrive className="h-4 w-4" aria-hidden="true" />
      {submitting ? t('saveToDrive.loading') : t('saveToDrive.idle')}
    </Button>
  );
}

export default SaveToDriveButton;
