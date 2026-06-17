// DrivePickerStates (T-GDRIVE-28) — the empty / error / loading state surfaces
// for the Drive Picker flow, plus a classifier that maps a picker failure to
// the right state.
//
// The native Google Picker owns its own in-iframe browsing UI, so these states
// cover the moments AROUND it that live in OUR chrome:
//   - loading       → fetching picker-token / loading the SDK (before the
//                     iframe shows). Spinner + "Loading your Drive…".
//   - errorNetwork  → couldn't reach Google (the token fetch network-failed, or
//                     the SDK script failed to load). Retryable.
//   - errorForbidden→ Google denied access to the folder/scope (403). Reconnect.
//   - emptyFolder   → host-managed selection surface has no files in the folder.
//   - emptySearch   → host search returned nothing (carries the {query}).
//   - connectPrompt → no Drive connection yet → connect deep-link.
//
// emptyFolder/emptySearch are for hosts that render their OWN file list around
// the picker token (a custom tray); for the bare native picker they're inert.
// All six map 1:1 onto the existing `picker.states.*` i18n keys (no new copy).
//
// a11y: each state is a polite live region with an icon (decorative) and an
// actionable recovery where one exists. Errors route their retry through
// <DriveRetryButton> so backoff/exhaustion is consistent with every other
// Drive surface. No essential motion (spinner degrades under reduced-motion).

import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { FolderOpen, Loader2, Lock, SearchX, WifiOff } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion';
import { DriveRetryButton } from '@/components/drive/DriveRetryButton';

const CONNECTIONS_PATH = '/settings/connections';

export type DrivePickerState =
  | 'loading'
  | 'errorNetwork'
  | 'errorForbidden'
  | 'emptyFolder'
  | 'emptySearch'
  | 'connectPrompt';

/**
 * Classify a thrown picker failure into the state the UI should show.
 *
 * - DRIVE_NOT_CONNECTED → connectPrompt (no grant at all).
 * - DRIVE_RECONNECT_REQUIRED / 401 / 403 → errorForbidden (grant revoked or
 *   Google denied the scope/folder).
 * - everything else (network error, SDK load failure, 5xx) → errorNetwork
 *   (retryable transient). Pure + tested directly.
 */
export function classifyPickerError(error: unknown): DrivePickerState {
  if (error instanceof ApiError) {
    if (error.code === 'DRIVE_NOT_CONNECTED') return 'connectPrompt';
    if (
      error.code === 'DRIVE_RECONNECT_REQUIRED' ||
      error.status === 401 ||
      error.status === 403
    ) {
      return 'errorForbidden';
    }
  }
  return 'errorNetwork';
}

export interface DrivePickerStatesProps {
  state: DrivePickerState;
  /** Required for the two error states; runs through <DriveRetryButton>. */
  onRetry?: () => void | Promise<void>;
  /** The search term, interpolated into the emptySearch copy. */
  query?: string;
  className?: string;
}

export function DrivePickerStates({
  state,
  onRetry,
  query,
  className,
}: DrivePickerStatesProps) {
  const { t } = useTranslation('integrations.drive');
  const reducedMotion = usePrefersReducedMotion();

  const wrapperClass = cn(
    'flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border px-6 py-10 text-center',
    className,
  );

  // Loading is a `status` live region; the others are `alert`-ish but the
  // empties aren't failures, so keep them polite.
  switch (state) {
    case 'loading':
      return (
        <div className={wrapperClass} role="status" aria-live="polite" data-testid="drive-picker-state" data-state="loading">
          <Loader2
            className={cn('h-6 w-6 text-muted-foreground', reducedMotion ? '' : 'animate-spin')}
            aria-hidden="true"
          />
          <p className="text-sm text-muted-foreground">{t('picker.states.loading')}</p>
        </div>
      );

    case 'errorNetwork':
      return (
        <div className={wrapperClass} role="alert" data-testid="drive-picker-state" data-state="errorNetwork">
          <WifiOff className="h-6 w-6 text-destructive" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">{t('picker.states.errorNetwork')}</p>
          {onRetry ? <DriveRetryButton onRetry={onRetry} /> : null}
        </div>
      );

    case 'errorForbidden':
      return (
        <div className={wrapperClass} role="alert" data-testid="drive-picker-state" data-state="errorForbidden">
          <Lock className="h-6 w-6 text-destructive" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">{t('picker.states.errorForbidden')}</p>
          <Button asChild variant="outline" size="sm">
            <Link to={CONNECTIONS_PATH}>{t('errors.action.reconnect')}</Link>
          </Button>
        </div>
      );

    case 'emptyFolder':
      return (
        <div className={wrapperClass} role="status" aria-live="polite" data-testid="drive-picker-state" data-state="emptyFolder">
          <FolderOpen className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">{t('picker.states.emptyFolder')}</p>
        </div>
      );

    case 'emptySearch':
      return (
        <div className={wrapperClass} role="status" aria-live="polite" data-testid="drive-picker-state" data-state="emptySearch">
          <SearchX className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">
            {t('picker.states.emptySearch', { query: query ?? '' })}
          </p>
        </div>
      );

    case 'connectPrompt':
    default:
      return (
        <div className={wrapperClass} role="status" data-testid="drive-picker-state" data-state="connectPrompt">
          <FolderOpen className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">{t('picker.states.connectPrompt')}</p>
          <Button asChild variant="outline" size="sm">
            <Link to={CONNECTIONS_PATH}>{t('connect.button.idle')}</Link>
          </Button>
        </div>
      );
  }
}

export default DrivePickerStates;
