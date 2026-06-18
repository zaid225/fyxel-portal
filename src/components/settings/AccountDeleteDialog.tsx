// AccountDeleteDialog (T-403 / PRD-20 §8.1-§8.3).
//
// Self-serve account deletion dialog. Wraps the full confirmation + re-auth +
// API call + success/cancel state. Hosted in DangerZoneCard (dialog-from-card
// is cleaner than a dedicated route — the /settings/account/delete path still
// exists in the router for deep-linking, but the card is the primary entry).
//
// Flow:
//  1. User clicks "Delete account" → this dialog opens.
//  2. User reads the impact summary, types "DELETE", and ticks the checkbox
//     → the primary confirm button enables.
//  3. Clicking confirm opens PasswordChallengeDialog (T-SEC-15 re-auth).
//     On Clerk-verified success:
//       a. `getToken({ skipCache: true })` fetches a fresh Clerk JWT whose
//          `iat` is ≤120 s old — the backend gate checks
//          `__clerk_re_auth === true` AND `iat` freshness (PRD-20 §8.1).
//          Clerk emits the `__clerk_re_auth` claim after a successful
//          in-page re-prompt (the throwaway `signIn.create` inside
//          PasswordChallengeDialog triggers it).
//       b. POST /api/me/account/delete with the fresh bearer token.
//  4. Success state shows the cancellation deadline and "Cancel deletion"
//     which calls POST /api/me/account/delete/cancel with the Clerk
//     session JWT (no bearer-token required when still signed-in).
//
// Error governance (PRD-19 §8.1):
//  - Backend errors surface via t('errors:<CODE>') — never handwritten copy.
//  - REAUTH_REQUIRED: the fresh-token window may have expired; tell user
//    to try again.
//  - ORG_OWNER_BLOCKED: backend embeds the org slugs in `message`; we show
//    the code-keyed translation and encourage the user to transfer ownership.
//  - Network errors: visible alert, never swallowed.
//
// i18n: `profile` namespace (`profile.danger_zone.delete.*`).

import { useState } from 'react';
import { useAuth } from '@clerk/clerk-react';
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
import { PasswordChallengeDialog } from '@/components/auth/PasswordChallengeDialog';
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

type Step = 'confirm' | 'reauth' | 'submitting' | 'success' | 'cancelling';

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

  function handleConfirmIntent() {
    if (!confirmGatePassed) return;
    setError(null);
    setStep('reauth');
  }

  // Called by PasswordChallengeDialog after Clerk accepts the password.
  // At this point Clerk has emitted the `__clerk_re_auth` claim. We get
  // a fresh token so the iat is within the 120 s window.
  async function handleReauthVerified() {
    setStep('submitting');
    try {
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

      if (!json.success) {
        const code = json.error?.code ?? 'UNKNOWN';
        // Use errors namespace (cross-namespace key) — falls back to the code
        // itself so the user always sees something meaningful even if the
        // errors.json key isn't added yet.
        setError(t(code, { ns: 'errors', defaultValue: code }));
        setStep('confirm');
        return;
      }

      setDeletionResult(json.data ?? null);
      setStep('success');
    } catch {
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
  /*  Confirm + re-auth steps (primary dialog + PasswordChallengeDialog)     */
  /* ---------------------------------------------------------------------- */

  const reauthOpen = step === 'reauth' || step === 'submitting';

  return (
    <>
      {/* Primary confirmation dialog — hidden while re-auth overlay is open
          so the two dialogs don't stack visually (Radix portals render
          both in the body; hiding the parent prevents a z-index fight). */}
      <Dialog open={open && !reauthOpen} onOpenChange={handleOpenChange}>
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
              disabled={!confirmGatePassed}
              onClick={handleConfirmIntent}
              data-testid="account-delete-submit"
            >
              <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />
              {t('danger_zone.delete.dialog_confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Re-auth challenge. Opens after the user passes the confirm gate.
          PasswordChallengeDialog handles the throwaway signIn.create() that
          prompts Clerk to emit __clerk_re_auth on the next token issuance.
          onVerified calls handleReauthVerified which then fetches the fresh
          token and issues the delete request. */}
      <PasswordChallengeDialog
        open={reauthOpen}
        onOpenChange={(next) => {
          if (!next && step === 'reauth') {
            // User dismissed the re-auth — return to confirm step
            setStep('confirm');
          }
        }}
        onVerified={handleReauthVerified}
        title={t('danger_zone.delete.reauth_title')}
        description={t('danger_zone.delete.reauth_description')}
        confirmLabel={t('danger_zone.delete.reauth_confirm_label')}
        testId="account-delete-reauth"
      />
    </>
  );
}
