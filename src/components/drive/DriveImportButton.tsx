// DriveImportButton — import a file-bearing tool's input straight from Google
// Drive (Google Drive Phase 2 — Import; Part A reality fix).
//
// Two states, gated on the Phase 1 connection (`useDriveConnection`):
//   - Connected  → "Import from Google Drive" → opens the Picker → on pick,
//     hands the picked file + the picker's short-lived Drive access token to
//     the host page via `onDriveImport(...)`. The host wires that into the
//     REAL media pipeline (node-processor-app `/uploads/from-drive` → job →
//     poll) via `useMediaConvert.startFromDrive`. We never build a parallel
//     poller and we no longer POST the Hono `/api/tools/:slug/run` no-op.
//   - Not connected → "Connect Google Drive" deep-link to /settings/connections.
//
// i18n: the `integrations.drive` namespace (Phase 1). Import-button copy lives
// under `importButton.*`; Drive error codes render via the existing
// `errors.code.<CODE>` map with a generic fallback (PRD-19 §8.1).
//
// Caller contract: render this ONLY for file-bearing tools — gate with
// `toolSupportsDrive(toolId)` at the call site (the catalog category isn't
// available here, only the slug).

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { HardDrive, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api';
import { useDriveConnection } from '@/features/drive/useDriveConnection';
import { useDriveEntitlement } from '@/features/drive/useDriveEntitlement';
import { useDrivePicker, type PickedDriveFile } from '@/features/drive/useDrivePicker';

const CONNECTIONS_PATH = '/settings/connections';
const PRICING_PATH = '/pricing';

/** A Drive call rejected because the user's plan doesn't include Drive. */
const PLAN_REQUIRED_CODE = 'DRIVE_PLAN_REQUIRED';

/** The payload the host page forwards to the node Drive ingest. */
export interface DriveImportPayload {
  fileId: string;
  /** Short-lived `drive.file` access token (from the Hono picker-token). */
  accessToken: string;
  name: string;
  mimeType: string;
  /** Advisory only — node re-fetches authoritative Drive metadata. May be 0. */
  sizeBytes: number;
}

export interface DriveImportButtonProps {
  /**
   * Called with the picked Drive file + the picker access token once the user
   * confirms a selection. The host page wires this into the real media
   * pipeline (`useMediaConvert.startFromDrive`) so its existing progress /
   * download UI lights up — identical to a device upload, minus the upload.
   */
  onDriveImport: (payload: DriveImportPayload) => void;
  /** Optional MIME filter for the Picker (advisory; node re-validates). */
  mimeTypes?: string[];
  /** Visual variant override; defaults to `outline` to sit beside a dropzone. */
  variant?: 'default' | 'outline' | 'secondary';
}

export function DriveImportButton({
  onDriveImport,
  mimeTypes,
  variant = 'outline',
}: DriveImportButtonProps) {
  const { t } = useTranslation('integrations.drive');
  const connection = useDriveConnection();
  const { driveEnabled, isLoading: entitlementLoading } = useDriveEntitlement();
  const { openPicker, loading: pickerLoading } = useDrivePicker();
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
  function handlePickerError(err: unknown) {
    const { code, message } = describeError(err);
    if (code === PLAN_REQUIRED_CODE) {
      // Defense in depth: the UI is gated below, but a stale entitlement cache
      // could still let a non-entitled user reach the picker. Map the backend
      // 403 to an upgrade toast → /pricing (mirrors the reconnect pattern).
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

  async function handleImport() {
    setSubmitting(true);
    try {
      await openPicker({
        mimeTypes,
        onPicked: (files, creds) => {
          const first = files[0];
          if (!first) return;
          forwardToHost(first, creds.accessToken);
        },
      });
    } catch (err) {
      // Credential fetch / SDK load failures land here (e.g. an expired Drive
      // connection surfaced by the picker-token route).
      handlePickerError(err);
    } finally {
      setSubmitting(false);
    }
  }

  function forwardToHost(file: PickedDriveFile, accessToken: string) {
    onDriveImport({
      fileId: file.fileId,
      accessToken,
      name: file.name,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
    });
  }

  // While the connection OR entitlement status is loading, render a disabled
  // placeholder so the layout doesn't shift (and we never flash the wrong CTA).
  if (connection.isLoading || entitlementLoading) {
    return (
      <Button type="button" variant={variant} disabled className="gap-2">
        <HardDrive className="h-4 w-4" aria-hidden="true" />
        {t('importButton.idle')}
      </Button>
    );
  }

  // Plan doesn't include Drive → upgrade CTA instead of the picker. Takes
  // precedence over the connect prompt: a non-entitled user can't usefully
  // connect, so we send them to pricing first.
  if (!driveEnabled) {
    return (
      <Button asChild type="button" variant={variant} className="gap-2" data-testid="drive-import-upgrade">
        <Link to={PRICING_PATH}>
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          {t('importButton.upgrade')}
        </Link>
      </Button>
    );
  }

  if (!isConnected) {
    return (
      <Button asChild type="button" variant={variant} className="gap-2">
        <Link to={CONNECTIONS_PATH}>
          <HardDrive className="h-4 w-4" aria-hidden="true" />
          {t('importButton.connect')}
        </Link>
      </Button>
    );
  }

  const busy = pickerLoading || submitting;
  return (
    <Button
      type="button"
      variant={variant}
      className="gap-2"
      onClick={() => void handleImport()}
      disabled={busy}
      aria-label={t('importButton.idle')}
    >
      <HardDrive className="h-4 w-4" aria-hidden="true" />
      {busy ? t('importButton.loading') : t('importButton.idle')}
    </Button>
  );
}

export default DriveImportButton;
