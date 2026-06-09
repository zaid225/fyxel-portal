// TotpEnrollDialog (T-SEC-10 — custom enrolment).
//
// Custom, fully-owned TOTP (authenticator-app) enrolment flow that REPLACES
// the previously-embedded Clerk `<UserProfile routing="virtual">` widget in
// MfaSection. No Clerk hosted UI is mounted anywhere anymore.
//
// Flow (Clerk JS v5 custom-flow API):
//   1. On open → `user.createTOTP()` → { secret, uri }. We render the
//      `otpauth://` URI as a QR code (lazy-imported `qrcode`, the same lib +
//      ~50 KB async chunk the qr-code-generator tool uses) and surface the
//      base32 `secret` for manual entry.
//   2. User scans / keys it into their app, types the 6-digit code →
//      `user.verifyTOTP({ code })`. On success the TOTP factor is activated.
//   3. We `user.reload()` (so `twoFactorEnabled` flips for the parent card)
//      then `user.createBackupCode()` → 10 one-time recovery codes, shown
//      once with a copy-all CTA.
//
// Cancel semantics: closing before step 2 verifies leaves an *unverified*
// TOTP on the Clerk side. We best-effort `user.disableTOTP()` on cancel so a
// half-finished enrolment never lingers (mirrors Clerk's own widget).
//
// Freshness gate: Clerk enforces session step-up server-side for createTOTP /
// disableTOTP when configured (PRD-15 §11.1). T-SEC-15's <PasswordChallenge>
// will later wrap the open trigger; the hook point is the parent's onEnable.
//
// data-testid markers mirror the T-SEC-19 E2E selectors.

import { useCallback, useEffect, useRef, useState } from 'react';
import { useUser } from '@clerk/clerk-react';
import { Copy, Loader2, ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from '@/components/ui/input-otp';
import { Skeleton } from '@/components/ui/skeleton';
import { parseClerkError } from '@/lib/clerk-errors';
import { useAnnounce } from '@/lib/accessibility';

/** Minimal shape of Clerk's TOTPResource we depend on (v5). */
interface TotpResource {
  secret?: string | null;
  uri?: string | null;
}

type Step = 'preparing' | 'scan' | 'backup';

export interface TotpEnrollDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Fired once the factor is verified + active (card should flip to enabled). */
  onEnabled?: () => void;
}

export function TotpEnrollDialog({
  open,
  onOpenChange,
  onEnabled,
}: TotpEnrollDialogProps) {
  const { user } = useUser();
  const { t } = useTranslation('profile');
  const { announce } = useAnnounce();

  const [step, setStep] = useState<Step>('preparing');
  const [secret, setSecret] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [prepareError, setPrepareError] = useState<string | null>(null);

  // Guards against React 18 StrictMode double-invoke + repeat prepares while
  // a dialog stays open. `verified` lets the close handler know it must NOT
  // tear down a now-active factor.
  const preparingRef = useRef(false);
  const verifiedRef = useRef(false);

  /* ----------------------------- prepare (step 1) ------------------------- */

  const prepare = useCallback(async () => {
    if (!user || preparingRef.current) return;
    preparingRef.current = true;
    setPrepareError(null);
    try {
      const totp = (await user.createTOTP()) as TotpResource;
      const uri = totp.uri ?? '';
      setSecret(totp.secret ?? null);

      // Lazy-import qrcode (~50 KB) into its own chunk — same precedent as
      // generators-runner. Render the otpauth:// URI as a PNG data URL.
      if (uri) {
        try {
          const mod = await import('qrcode');
          const QRCode = (mod as { default?: unknown }).default ?? mod;
          const toDataURL = (
            QRCode as {
              toDataURL?: (
                text: string,
                opts: Record<string, unknown>,
              ) => Promise<string>;
            }
          ).toDataURL;
          if (typeof toDataURL === 'function') {
            setQrDataUrl(
              await toDataURL(uri, { margin: 1, width: 200, errorCorrectionLevel: 'M' }),
            );
          }
        } catch {
          // QR render failure is non-fatal — the manual key still works.
          setQrDataUrl(null);
        }
      }
      setStep('scan');
    } catch (err) {
      const parsed = parseClerkError(err, t('mfa.enroll.prepare_failed'));
      setPrepareError(parsed.message);
    } finally {
      preparingRef.current = false;
    }
  }, [user, t]);

  // Kick off prepare when the dialog opens; reset everything when it closes.
  useEffect(() => {
    if (open) {
      verifiedRef.current = false;
      void prepare();
    } else {
      // Full reset so a reopen starts clean.
      setStep('preparing');
      setSecret(null);
      setQrDataUrl(null);
      setCode('');
      setCodes(null);
      setVerifying(false);
      setPrepareError(null);
    }
    // `prepare` is stable per (user, t); intentionally not resetting on its
    // identity change to avoid re-preparing a live dialog.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  /* ----------------------------- finish / cancel -------------------------- */

  const finish = useCallback(() => {
    onEnabled?.();
    onOpenChange(false);
  }, [onEnabled, onOpenChange]);

  /* ----------------------------- verify (step 2) -------------------------- */

  const handleVerify = useCallback(async () => {
    if (!user || verifying || code.length !== 6) return;
    setVerifying(true);
    try {
      await user.verifyTOTP({ code });
      verifiedRef.current = true;
      await user.reload();
      announce(t('mfa.enroll.enabled_toast'), 'polite');

      // Factor is active. Issue recovery codes — best-effort: if this fails
      // MFA is still ON, so we surface a soft warning and finish rather than
      // rolling back.
      try {
        const result = (await user.createBackupCode()) as { codes?: unknown };
        const list = Array.isArray(result.codes) ? (result.codes as string[]) : [];
        if (list.length > 0) {
          setCodes(list);
          setStep('backup');
        } else {
          throw new Error('no codes');
        }
      } catch {
        toast.success(t('mfa.enroll.enabled_toast'));
        toast.warning(t('mfa.enroll.backup_failed'));
        finish();
      }
    } catch (err) {
      const parsed = parseClerkError(err, t('mfa.enroll.verify_failed'));
      toast.error(parsed.message);
      setCode('');
    } finally {
      setVerifying(false);
    }
  }, [user, verifying, code, t, announce, finish]);

  // Close handler: if the user bails BEFORE verifying, best-effort remove the
  // dangling unverified TOTP so the next attempt starts fresh.
  const handleOpenChange = useCallback(
    (next: boolean) => {
      if (!next && !verifiedRef.current && user) {
        void user.disableTOTP().catch(() => {
          /* nothing was enrolled yet, or it's already gone — ignore */
        });
      }
      onOpenChange(next);
    },
    [onOpenChange, user],
  );

  const handleCopySecret = useCallback(async () => {
    if (!secret) return;
    try {
      await navigator.clipboard.writeText(secret);
      toast.success(t('mfa.enroll.manual_copied'));
    } catch {
      toast.error(t('mfa.enroll.manual_copied'));
    }
  }, [secret, t]);

  const handleCopyCodes = useCallback(async () => {
    if (!codes || codes.length === 0) return;
    try {
      await navigator.clipboard.writeText(codes.join('\n'));
      toast.success(t('mfa.enroll.backup_copied'));
      announce(t('mfa.enroll.backup_copied'), 'polite');
    } catch {
      toast.error(t('mfa.enroll.backup_copied'));
    }
  }, [codes, t, announce]);

  /* ------------------------------- render --------------------------------- */

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className="max-h-[90vh] overflow-y-auto sm:max-w-md"
        data-testid="mfa-enrol-dialog"
      >
        <DialogHeader>
          <DialogTitle>
            {step === 'backup'
              ? t('mfa.enroll.step_backup_heading')
              : t('mfa.enroll.title')}
          </DialogTitle>
          <DialogDescription>
            {step === 'backup'
              ? t('mfa.enroll.backup_description')
              : t('mfa.enroll.description')}
          </DialogDescription>
        </DialogHeader>

        {/* ---- error preparing ---- */}
        {prepareError ? (
          <div className="space-y-4" data-testid="mfa-enrol-error">
            <p className="text-sm text-destructive">{prepareError}</p>
            <div className="flex justify-end">
              <Button type="button" size="sm" onClick={() => void prepare()}>
                {t('mfa.enroll.verify')}
              </Button>
            </div>
          </div>
        ) : step === 'preparing' ? (
          /* ---- preparing skeleton ---- */
          <div
            className="flex flex-col items-center gap-3 py-6"
            data-testid="mfa-enrol-preparing"
          >
            <Skeleton className="h-[200px] w-[200px] rounded-md" />
            <p className="text-sm text-muted-foreground">
              {t('mfa.enroll.preparing')}
            </p>
          </div>
        ) : step === 'scan' ? (
          /* ---- step 1+2: scan QR + verify code ---- */
          <div className="space-y-5" data-testid="mfa-enrol-scan">
            <div className="space-y-2">
              <p className="text-sm font-medium text-foreground">
                {t('mfa.enroll.step_scan_heading')}
              </p>
              <div className="flex justify-center rounded-md border border-border bg-white p-3">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={t('mfa.enroll.qr_alt')}
                    width={200}
                    height={200}
                    data-testid="mfa-enrol-qr"
                  />
                ) : (
                  <div className="flex h-[200px] w-[200px] items-center justify-center">
                    <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-hidden />
                  </div>
                )}
              </div>
              {secret ? (
                <div className="rounded-md border border-border bg-muted/40 p-3">
                  <p className="mb-1 text-xs text-muted-foreground">
                    {t('mfa.enroll.manual_heading')}
                  </p>
                  <div className="flex items-center justify-between gap-2">
                    <code
                      data-testid="mfa-enrol-secret"
                      className="select-all break-all font-mono text-sm text-foreground"
                    >
                      {secret}
                    </code>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleCopySecret}
                      data-testid="mfa-enrol-copy-secret"
                    >
                      <Copy className="mr-2 h-4 w-4" aria-hidden />
                      {t('mfa.enroll.manual_copy')}
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium text-foreground" id="mfa-code-label">
                {t('mfa.enroll.code_label')}
              </p>
              <div className="flex justify-center">
                <InputOTP
                  maxLength={6}
                  value={code}
                  onChange={setCode}
                  disabled={verifying}
                  aria-labelledby="mfa-code-label"
                  data-testid="mfa-enrol-code"
                >
                  <InputOTPGroup>
                    {Array.from({ length: 6 }, (_, i) => (
                      <InputOTPSlot key={i} index={i} className="h-12 w-10 text-base" />
                    ))}
                  </InputOTPGroup>
                </InputOTP>
              </div>
            </div>

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => handleOpenChange(false)}
                disabled={verifying}
              >
                {t('mfa.enroll.cancel')}
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => void handleVerify()}
                disabled={verifying || code.length !== 6}
                data-testid="mfa-enrol-verify"
              >
                {verifying ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
                    {t('mfa.enroll.verifying')}
                  </>
                ) : (
                  <>
                    <ShieldCheck className="mr-2 h-4 w-4" aria-hidden />
                    {t('mfa.enroll.verify')}
                  </>
                )}
              </Button>
            </div>
          </div>
        ) : (
          /* ---- step 3: recovery codes ---- */
          <div className="space-y-4" data-testid="mfa-enrol-backup">
            <div className="rounded-md border border-border bg-muted/40 p-3">
              <ul
                className="grid grid-cols-2 gap-1 font-mono text-sm text-foreground"
                aria-label={t('mfa.enroll.step_backup_heading')}
              >
                {(codes ?? []).map((c, idx) => (
                  <li
                    key={`${c}-${idx}`}
                    data-testid="mfa-recovery-code"
                    className="select-all rounded bg-background/60 px-2 py-1"
                  >
                    {c}
                  </li>
                ))}
              </ul>
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCopyCodes}
                data-testid="mfa-enrol-backup-copy"
              >
                <Copy className="mr-2 h-4 w-4" aria-hidden />
                {t('mfa.enroll.backup_copy')}
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={finish}
                data-testid="mfa-enrol-done"
              >
                {t('mfa.enroll.done')}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default TotpEnrollDialog;
