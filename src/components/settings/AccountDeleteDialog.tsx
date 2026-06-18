// AccountDeleteDialog (T-403 / PRD-20 §8.1-§8.3).
//
// Self-serve account deletion dialog. Wraps the full confirmation + re-auth +
// API call + success/cancel state. Hosted in DangerZoneCard (dialog-from-card
// is cleaner than a dedicated route — the /settings/account/delete path still
// exists in the router for deep-linking, but the card is the primary entry).
//
// Re-auth strategy — Clerk useReverification (v5.25.1+)
// -------------------------------------------------------
//
// The previous implementation used a custom PasswordChallengeDialog that did a
// throwaway `signIn.create()`. That approach does NOT set the `__clerk_re_auth`
// claim on the user's live session JWT — Clerk only emits that claim after a
// genuine in-page reverification (the mechanism behind `useReverification`).
//
// The canonical path:
//   1. Wrap the delete action with `useReverification(fetchDeleteAction)`.
//   2. On "Confirm" click, call the enhanced fetcher.
//   3. The fetcher calls the backend. If the backend returns REAUTH_REQUIRED
//      (i.e. no `__clerk_re_auth` on the JWT yet), the fetcher returns the
//      Clerk reverification-hint shape so `useReverification` can intercept it.
//   4. `useReverification` opens Clerk's native reverification modal
//      (password / MFA — matches account's auth strategy automatically).
//   5. After the user passes reverification, Clerk updates the live session so
//      the next `getToken({ skipCache: true })` returns a JWT with
//      `__clerk_re_auth: true` and a fresh `iat`.
//   6. `useReverification` automatically retries the fetcher. The retry now
//      sends the fresh token; the backend gate passes; deletion is scheduled.
//   7. If the user dismisses the modal (cancellation), `useReverification`
//      throws a ClerkRuntimeError with code `reverification_cancelled`. We
//      catch that via `isReverificationCancelledError` and abort silently.
//
// ⚠️  NEEDS LIVE VERIFICATION: The `__clerk_re_auth` claim is emitted by Clerk
// after the user completes the `useReverification` modal. The backend gate at
// `hasFreshReauth()` checks `clerkPayload.__clerk_re_auth === true && iat ≤ 120s`.
// These are both standard Clerk session-token claims documented for the
// reverification feature. However, the exact claim name emitted by Clerk's
// reverification flow vs. what the backend's Clerk JWT parse sees has not been
// verified end-to-end against a real Clerk session in this environment. A
// manual dev test (sign in → delete → pass reverification modal → watch the
// backend log for the payload) is required before considering this production-
// ready. See PRD-20 §8.1 and the account-delete.ts hasFreshReauth() comment.
//
// Flow:
//  1. User clicks "Delete account" → this dialog opens.
//  2. User reads the impact summary, types "DELETE", and ticks the checkbox
//     → the primary confirm button enables.
//  3. Clicking confirm invokes the useReverification-enhanced fetcher which:
//       a. Calls POST /api/me/account/delete with the current bearer token.
//       b. If REAUTH_REQUIRED, returns the Clerk reverification hint so the
//          hook shows the native modal.
//       c. After reverification, retries with a fresh token carrying
//          `__clerk_re_auth === true` (PRD-20 §8.1 gate).
//  4. Success state shows the cancellation deadline and "Cancel deletion"
//     which calls POST /api/me/account/delete/cancel with the Clerk
//     session JWT (no bearer-token required when still signed-in).
//
// Error governance (PRD-19 §8.1):
//  - Backend errors surface via t('errors:<CODE>') — never handwritten copy.
//  - REAUTH_REQUIRED: only seen if the reverification flow itself fails to
//    emit the claim (e.g. Clerk emits a different claim name); tell user to
//    try again.
//  - ORG_OWNER_BLOCKED: backend embeds the org slugs in `message`; we show
//    the code-keyed translation and encourage the user to transfer ownership.
//  - Network errors: visible alert, never swallowed.
//  - Reverification cancellation: silent abort (no error toast).
//
// i18n: `profile` namespace (`profile.danger_zone.delete.*`).

import { useState } from 'react';
import { useAuth, useReverification } from '@clerk/clerk-react';
import { isReverificationCancelledError } from '@clerk/clerk-react/errors';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, AlertCircle, CheckCircle2, Loader2, Trash2 } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { backendFetch } from '@/lib/runners/backend-fetch';

/* -------------------------------------------------------------------------- */
/*  Types                                                                      */
/* -------------------------------------------------------------------------- */

interface DeletionResult {
  requestId: string;
  cancellationDeadline: string;
  status: string;
  alreadyRequested?: boolean;
}

export interface AccountDeleteDialogProps {
  open: boolean;
  onOpenChange: (next: boolean) => void;
}

/* -------------------------------------------------------------------------- */
/*  Helpers                                                                    */
/* -------------------------------------------------------------------------- */

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

// The shape that `useReverification` looks for in the fetcher's return value
// to trigger the native modal. Matches Clerk's `reverificationError()` helper
// from @clerk/shared — we reproduce the literal shape here to avoid a direct
// import of an unstable internal path.
const CLERK_REVERIFICATION_HINT = {
  clerk_error: {
    type: 'forbidden' as const,
    reason: 'reverification-error' as const,
    metadata: { reverification: undefined },
  },
};

function formatDeadline(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  } catch {
    return iso;
  }
}

type Step = 'confirm' | 'submitting' | 'success' | 'cancelling';

/* -------------------------------------------------------------------------- */
/*  Component                                                                  */
/* -------------------------------------------------------------------------- */

export function AccountDeleteDialog({ open, onOpenChange }: AccountDeleteDialogProps) {
  const { t } = useTranslation('profile');
  const { getToken } = useAuth();

  // Confirmation gate state
  const [confirmText, setConfirmText] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);

  const [step, setStep] = useState<Step>('confirm');
  const [error, setError] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [deletionResult, setDeletionResult] = useState<DeletionResult | null>(null);

  // Reset all local state when dialog closes (unless mid-flight)
  function handleOpenChange(next: boolean) {
    if (!next && step !== 'submitting' && step !== 'cancelling') {
      setConfirmText('');
      setAcknowledged(false);
      setStep('confirm');
      setError(null);
      setCancelError(null);
      setDeletionResult(null);
    }
    onOpenChange(next);
  }

  const confirmGatePassed = confirmText === 'DELETE' && acknowledged;

  // ---------------------------------------------------------------------------
  // The raw delete fetcher — wrapped by useReverification below.
  //
  // Contract for useReverification compatibility:
  //   - On success: return the parsed JSON (hook sees it as-is).
  //   - On REAUTH_REQUIRED: return the Clerk reverification hint object.
  //     The hook detects `clerk_error.reason === 'reverification-error'` and
  //     opens the native modal, then retries the fetcher. On the retry,
  //     `getToken({ skipCache: true })` yields a JWT with `__clerk_re_auth: true`
  //     (emitted by Clerk after reverification) and a fresh `iat` ≤ 120s.
  //   - On any other non-success: return the original JSON so the caller can
  //     surface the error code.
  //   - On network failure: throw so the hook propagates the error.
  // ---------------------------------------------------------------------------
  async function rawDeleteFetcher() {
    // skipCache: true is critical — we always want the most recently minted
    // token so the backend's iat freshness window (120s) is honoured.
    const freshToken = await getToken({ skipCache: true });

    const resp = await fetch(`${API_BASE}/api/me/account/delete`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(freshToken ? { Authorization: `Bearer ${freshToken}` } : {}),
      },
      body: JSON.stringify({ reasonCategory: 'other' }),
    });

    const json = (await resp.json()) as {
      success: boolean;
      data?: DeletionResult;
      error?: { code?: string };
    };

    // REAUTH_REQUIRED → signal useReverification to open the native modal.
    // After the user completes reverification, the hook retries this function.
    // On retry, getToken({ skipCache: true }) returns a JWT with
    // __clerk_re_auth: true from Clerk's session, which the backend accepts.
    if (!json.success && json.error?.code === 'REAUTH_REQUIRED') {
      return CLERK_REVERIFICATION_HINT;
    }

    return json;
  }

  // Wrap the fetcher with useReverification. The enhanced fetcher:
  //   - Calls rawDeleteFetcher().
  //   - If it returns the reverification hint, shows Clerk's native modal.
  //   - On verification success, retries rawDeleteFetcher() automatically.
  //   - On modal cancellation, throws ClerkRuntimeError { code: 'reverification_cancelled' }.
  //
  // Note: useReverification returns the enhanced fetcher directly (not a
  // tuple). The returned function has the same signature as the original.
  const enhancedDeleteFetcher = useReverification(rawDeleteFetcher);

  async function handleConfirmIntent() {
    if (!confirmGatePassed) return;
    setError(null);
    setStep('submitting');

    try {
      const result = await enhancedDeleteFetcher();

      // At this point, if we arrive here the reverification hint was NOT
      // returned (i.e. the first attempt already had a valid re_auth claim or
      // the retry after Clerk's modal succeeded). `result` is our API response.
      const json = result as {
        success: boolean;
        data?: DeletionResult;
        error?: { code?: string };
      };

      if (!json.success) {
        const code = json.error?.code ?? 'UNKNOWN';
        setError(t(code, { ns: 'errors', defaultValue: code }));
        setStep('confirm');
        return;
      }

      setDeletionResult(json.data ?? null);
      setStep('success');
    } catch (err) {
      // Reverification was cancelled (user closed the modal) — abort silently.
      if (isReverificationCancelledError(err)) {
        setStep('confirm');
        return;
      }
      // Any other error (network failure, unexpected Clerk error) — show it.
      setError(t('NETWORK_ERROR', { ns: 'errors', defaultValue: 'NETWORK_ERROR' }));
      setStep('confirm');
    }
  }

  async function handleCancelDeletion() {
    setCancelError(null);
    setStep('cancelling');
    try {
      const resp = await backendFetch('/api/me/account/delete/cancel', { method: 'POST' });
      const json = (await resp.json()) as {
        success: boolean;
        error?: { code?: string };
      };
      if (!json.success) {
        const code = json.error?.code ?? 'UNKNOWN';
        setCancelError(t(code, { ns: 'errors', defaultValue: code }));
        setStep('success');
        return;
      }
      // Cancel succeeded — close dialog; user is back to normal
      handleOpenChange(false);
    } catch {
      setCancelError(t('NETWORK_ERROR', { ns: 'errors', defaultValue: 'NETWORK_ERROR' }));
      setStep('success');
    }
  }

  /* ---------------------------------------------------------------------- */
  /*  Success state                                                           */
  /* ---------------------------------------------------------------------- */

  if ((step === 'success' || step === 'cancelling') && deletionResult) {
    const deadline = formatDeadline(deletionResult.cancellationDeadline);

    return (
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="sm:max-w-md" data-testid="account-delete-success-dialog">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              {t('danger_zone.delete.success_title')}
            </DialogTitle>
            <DialogDescription>
              {t('danger_zone.delete.success_body', { deadline })}
            </DialogDescription>
          </DialogHeader>

          {cancelError && (
            <Alert variant="destructive" role="alert" data-testid="account-delete-cancel-error">
              <AlertCircle className="h-4 w-4" aria-hidden="true" />
              <AlertDescription>{cancelError}</AlertDescription>
            </Alert>
          )}

          <p className="text-sm text-muted-foreground">
            {t('danger_zone.delete.success_cancel_hint')}
          </p>

          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              variant="ghost"
              onClick={() => handleOpenChange(false)}
              disabled={step === 'cancelling'}
              data-testid="account-delete-success-close"
            >
              {t('danger_zone.delete.success_close')}
            </Button>
            <Button
              variant="destructive"
              onClick={handleCancelDeletion}
              disabled={step === 'cancelling'}
              data-testid="account-delete-cancel-btn"
            >
              {step === 'cancelling' ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                  {t('danger_zone.delete.cancelling')}
                </>
              ) : (
                t('danger_zone.delete.cancel_deletion')
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  /* ---------------------------------------------------------------------- */
  /*  Confirm step (primary dialog)                                           */
  /* ---------------------------------------------------------------------- */

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className="sm:max-w-lg"
        data-testid="account-delete-dialog"
        onEscapeKeyDown={(e) => {
          if (step === 'submitting') e.preventDefault();
        }}
        onInteractOutside={(e) => {
          if (step === 'submitting') e.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            {t('danger_zone.delete.dialog_title')}
          </DialogTitle>
          <DialogDescription>
            {t('danger_zone.delete.dialog_description')}
          </DialogDescription>
        </DialogHeader>

        {/* Impact summary */}
        <div className="rounded-md border border-destructive/30 bg-destructive/5 p-4 text-sm space-y-2">
          <p className="font-medium text-destructive">
            {t('danger_zone.delete.impact_heading')}
          </p>
          <ul className="list-disc list-inside space-y-1 text-muted-foreground">
            <li>{t('danger_zone.delete.impact_subscription')}</li>
            <li>{t('danger_zone.delete.impact_data')}</li>
            <li>{t('danger_zone.delete.impact_grace', { days: 14 })}</li>
          </ul>
        </div>

        {/* Error alert from a prior submit attempt */}
        {error && (
          <Alert variant="destructive" role="alert" data-testid="account-delete-error">
            <AlertCircle className="h-4 w-4" aria-hidden="true" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {/* Confirmation inputs */}
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="account-delete-confirm-input">
              {t('danger_zone.delete.type_label')}
            </Label>
            <Input
              id="account-delete-confirm-input"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder="DELETE"
              autoComplete="off"
              spellCheck={false}
              data-testid="account-delete-confirm-input"
              aria-label={t('danger_zone.delete.type_aria_label')}
            />
          </div>

          <div className="flex items-start gap-3">
            <Checkbox
              id="account-delete-acknowledge"
              checked={acknowledged}
              onCheckedChange={(v) => setAcknowledged(Boolean(v))}
              data-testid="account-delete-acknowledge"
              aria-label={t('danger_zone.delete.ack_aria_label')}
            />
            <Label
              htmlFor="account-delete-acknowledge"
              className="leading-relaxed text-sm font-normal cursor-pointer"
            >
              {t('danger_zone.delete.ack_label')}
            </Label>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            type="button"
            variant="ghost"
            onClick={() => handleOpenChange(false)}
            data-testid="account-delete-cancel"
          >
            {t('danger_zone.delete.dialog_cancel')}
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={!confirmGatePassed || step === 'submitting'}
            onClick={handleConfirmIntent}
            data-testid="account-delete-submit"
          >
            {step === 'submitting' ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                {t('danger_zone.delete.dialog_confirm')}
              </>
            ) : (
              <>
                <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />
                {t('danger_zone.delete.dialog_confirm')}
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
