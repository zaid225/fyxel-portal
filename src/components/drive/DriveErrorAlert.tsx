// DriveErrorAlert (T-GDRIVE-70) — maps a Drive error (an `ApiError`, a raw
// code string, or any thrown value) to a friendly, accessible alert with a
// SINGLE primary recovery action.
//
// It is a thin, presentational consumer of the `driveErrorMap` table
// (T-GDRIVE-72): the table decides title/message/action; this component renders
// them and wires the action's behaviour. Centralising the decision means the
// alert never hard-codes per-code copy or branching.
//
// Action wiring:
//   retry          → calls the host-supplied `onRetry` via <DriveRetryButton>
//                    (backoff/cooldown/exhaustion handled there).
//   reconnect      → link to /settings/connections.
//   upgrade        → link to /pricing.
//   openSettings   → link to /settings/connections.
//   openDrive      → external link to drive.google.com.
//   contactSupport → link to the support route.
//   dismiss        → calls `onDismiss` (host removes the alert).
//   none           → message-only, no button.
//
// a11y: rendered through the shadcn <Alert> (role="alert" — an assertive live
// region), so screen readers announce the failure on mount. Focus is moved to
// the alert container on mount so keyboard users land on the recovery action
// next in tab order. No essential motion.

import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertTriangle } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
  resolveDriveError,
  type DriveErrorAction,
} from '@/features/drive/driveErrorMap';
import { DriveRetryButton } from '@/components/drive/DriveRetryButton';

const CONNECTIONS_PATH = '/settings/connections';
const PRICING_PATH = '/pricing';
const SUPPORT_PATH = '/support';
const DRIVE_HOME_URL = 'https://drive.google.com';

export interface DriveErrorAlertProps {
  /** The failure: an `ApiError`, a raw/friendly code string, or any thrown value. */
  error: unknown;
  /** Retry work — required when the resolved action is `retry`. */
  onRetry?: () => void | Promise<void>;
  /** Dismiss handler — required when the resolved action is `dismiss`. */
  onDismiss?: () => void;
  /** Move focus to the alert on mount (keyboard handoff). Default true. */
  autoFocus?: boolean;
  className?: string;
}

/** Extract a Drive error code from whatever was thrown. */
function codeOf(error: unknown): string | undefined {
  if (error instanceof ApiError) return error.code;
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object' && 'code' in error) {
    const c = (error as { code?: unknown }).code;
    if (typeof c === 'string') return c;
  }
  return undefined;
}

export function DriveErrorAlert({
  error,
  onRetry,
  onDismiss,
  autoFocus = true,
  className,
}: DriveErrorAlertProps) {
  const { t } = useTranslation('integrations.drive');
  const containerRef = useRef<HTMLDivElement>(null);

  const code = codeOf(error);
  const ui = resolveDriveError(code);

  useEffect(() => {
    // Move focus to the alert on mount so the failure is announced (assertive
    // live region) AND a keyboard user lands adjacent to the recovery action.
    // Skip when the alert is embedded (autoFocus=false) so it doesn't steal
    // focus from a surrounding flow.
    if (autoFocus) containerRef.current?.focus();
  }, [autoFocus]);

  function buildAction(action: DriveErrorAction) {
    switch (action) {
      case 'retry':
        // If the host didn't supply a retry fn, fall back to message-only
        // rather than a button that does nothing.
        return onRetry ? <DriveRetryButton onRetry={onRetry} /> : null;
      case 'reconnect':
        return (
          <Button asChild variant="outline" size="sm">
            <Link to={CONNECTIONS_PATH}>{t('errors.action.reconnect')}</Link>
          </Button>
        );
      case 'openSettings':
        return (
          <Button asChild variant="outline" size="sm">
            <Link to={CONNECTIONS_PATH}>{t('errors.action.openSettings')}</Link>
          </Button>
        );
      case 'upgrade':
        return (
          <Button asChild size="sm">
            <Link to={PRICING_PATH}>{t('errors.action.upgrade')}</Link>
          </Button>
        );
      case 'openDrive':
        return (
          <Button asChild variant="outline" size="sm">
            <a href={DRIVE_HOME_URL} target="_blank" rel="noopener noreferrer">
              {t('errors.action.openDrive')}
            </a>
          </Button>
        );
      case 'contactSupport':
        return (
          <Button asChild variant="outline" size="sm">
            <Link to={SUPPORT_PATH}>{t('errors.action.contactSupport')}</Link>
          </Button>
        );
      case 'dismiss':
        return onDismiss ? (
          <Button variant="outline" size="sm" onClick={onDismiss}>
            {t('errors.action.dismiss')}
          </Button>
        ) : null;
      case 'none':
      default:
        return null;
    }
  }

  // Build the recovery control ONCE — calling buildAction() inline twice (a
  // guard call + a render call) would construct a throwaway element each render
  // and, for stateful actions like <DriveRetryButton>, mount two independent
  // instances. Compute it once and reuse.
  const actionNode = buildAction(ui.action);

  return (
    <Alert
      ref={containerRef}
      variant="destructive"
      tabIndex={-1}
      className={cn('outline-none', className)}
      data-testid="drive-error-alert"
      data-error-code={code ?? 'UNKNOWN'}
      data-error-action={ui.action}
    >
      <AlertTriangle className="h-4 w-4" aria-hidden="true" />
      <AlertTitle>{t(ui.titleKey)}</AlertTitle>
      <AlertDescription className="flex flex-col gap-3">
        <span>{t(ui.messageKey)}</span>
        {actionNode ? (
          <div className="flex flex-wrap items-center gap-2">{actionNode}</div>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}

export default DriveErrorAlert;
