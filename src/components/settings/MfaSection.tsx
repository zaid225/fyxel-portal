// MfaSection (T-SEC-10).
//
// User-side MFA surface inside /settings/account?tab=security.
// Spec: PRD-15 §9.2 (User MFA — optional) + §9.6 (recovery-code fallback)
// + §9.7 (audit events) + §19.9 (recovery codes re-fetch contract).
//
// Decision (PRD §9.1): MFA is OPTIONAL for personal users; MANDATORY for
// admins (admin enrolment lives in admin-portal T-SEC-11 / T-SEC-12). This
// file is the USER surface only — it never gates the route, it just lets
// the user opt in/out.
//
// Anatomy:
//
//   ┌─ "Multi-factor authentication" card heading
//   ├─ DISABLED branch  (user.twoFactorEnabled === false):
//   │    🔓  MFA is not enabled
//   │        Add an authenticator app …
//   │        [ Enable MFA ]      → opens enrolment Dialog
//   └─ ENABLED branch  (user.twoFactorEnabled === true):
//        🔒  MFA is enabled (TOTP authenticator)
//        Backup codes available · N codes
//        [ Show recovery codes ] [ Disable MFA ]
//
// Enrolment flow:
//   Per PRD §9.2 the spec calls for Clerk's `<UserProfile/>` mounted
//   "inline (modal or expander) scoped to the MFA card via appearance
//   config". The cleanest implementation that still respects Clerk's
//   internal nav: mount `<UserProfile routing="virtual">` inside a
//   shadcn Dialog. The user lands on Clerk's Security panel and walks
//   the existing TOTP QR + verify + recovery-codes flow. Once
//   `user.twoFactorEnabled` flips to true, the card auto-flips to the
//   enabled branch (Clerk pushes the change through `useUser()` so a
//   manual refetch isn't required).
//
//   We deliberately do NOT roll our own TOTP enrolment (`user.createTOTP()`
//   + QR rendering + `attemptVerification`) here — Clerk's widget already
//   handles QR rendering, secret display, verification, AND recovery-code
//   surfacing in one cohesive flow. Re-implementing it would duplicate
//   ~300 lines of Clerk-aware UI and drift over time. The Dialog wrapper
//   keeps the chrome consistent with the rest of /settings/account.
//
// Recovery-code surface:
//   PRD §9.2 enabled-branch lists [View recovery codes] AND [Regenerate
//   recovery codes] as separate buttons. In practice Clerk does not
//   expose "view existing" — `user.createBackupCode()` is the only call,
//   and it ALWAYS issues fresh codes (invalidating the previous set).
//   PRD §19.9 acknowledges this: "Recovery codes are displayed once and
//   only once on enrolment; 'View recovery codes' link re-fetches them
//   from Clerk (rather than us storing them)."
//
//   Practical reading: View == Regenerate. We collapse the two CTAs
//   into one button labelled "Show recovery codes" that, on click, opens
//   a Dialog with a clear warning ("Generating new codes will replace
//   any previous codes") and a confirm button. Confirm runs
//   `createBackupCode()` and renders the 10 codes with a Copy-all CTA.
//
// Disable-MFA freshness gate (PRD §9.2 + §11.1 last row):
//   The spec says "Disable MFA on own account → fresh MFA challenge <30 s".
//   The user-side <PasswordChallengeDialog> / sensitive-action gate is
//   T-SEC-15 (not yet built). For v1 we rely on Clerk's session-level
//   freshness rules (the Clerk dashboard's "step-up auth for sensitive
//   user actions" enforces a re-auth before `disableTOTP()` succeeds when
//   the session is stale). Once T-SEC-15 lands, this component will wrap
//   the disable call in <PasswordChallengeDialog> the same way refund
//   buttons in admin will wrap in <MfaSensitiveActionDialog>. The hook
//   point is the `handleDisable` function below — kept narrow so the
//   future swap is a 5-line change.
//
// Audit events (PRD §9.7):
//   Clerk fires these server-side on its end (`auth.mfa.enrolled`,
//   `auth.mfa.disabled`, `auth.mfa.recovery_codes_regenerated`). Backend
//   T-SEC-17 picks them up via the existing Clerk webhook. No FE work.
//
// data-testid markers throughout for the T-SEC-19 E2E suite.

import { useMemo, useState } from 'react';
import { UserProfile, useUser } from '@clerk/clerk-react';
import {
  Copy,
  Loader2,
  Lock,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Unlock,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { clerkAppearance } from '@/lib/clerk-appearance';
import { parseClerkError } from '@/lib/clerk-errors';
import { useAnnounce } from '@/lib/accessibility';

export function MfaSection() {
  const { isLoaded, user } = useUser();
  const { announce } = useAnnounce();

  /* ----------------------------- dialog state ----------------------------- */

  /** Clerk <UserProfile/> enrolment dialog. */
  const [enrolOpen, setEnrolOpen] = useState(false);
  /** Recovery-code (view/regenerate) dialog. */
  const [codesOpen, setCodesOpen] = useState(false);
  /** Disable-MFA confirmation dialog. */
  const [disableOpen, setDisableOpen] = useState(false);

  /** Local copy of the most-recently-issued backup codes (one-shot display). */
  const [codes, setCodes] = useState<string[] | null>(null);
  const [codesLoading, setCodesLoading] = useState(false);
  const [disableLoading, setDisableLoading] = useState(false);

  /* ----------------------------- loading / null --------------------------- */

  if (!isLoaded) {
    return (
      <Card data-testid="mfa-card-loading" className="border-border bg-card">
        <CardHeader>
          <Skeleton className="h-5 w-56" />
          <Skeleton className="mt-2 h-4 w-72" />
        </CardHeader>
        <CardContent className="space-y-3">
          <Skeleton className="h-10 w-full" />
        </CardContent>
      </Card>
    );
  }

  // Defensive — the Security tab lives inside ProtectedRoute. A null user
  // here means Clerk is mid-logout; render nothing rather than a broken card.
  if (!user) return null;

  /* ----------------------------- derived flags ---------------------------- */

  // `twoFactorEnabled` is Clerk's umbrella flag — true if ANY second-factor
  // strategy is registered. We surface MFA as TOTP-only in the enabled-state
  // copy because TOTP is the only strategy our enrolment flow supports right
  // now; phone-SMS / WebAuthn would each need their own branch (Phase 4).
  const isEnabled = user.twoFactorEnabled === true;

  /* ------------------------- recovery-code handler ------------------------ */

  const handleShowCodes = async () => {
    if (codesLoading) return;
    setCodesLoading(true);
    setCodes(null);
    try {
      // Clerk's `createBackupCode()` ALWAYS issues a fresh set of 10 codes
      // and invalidates the previous set on the server. See PRD §19.9: this
      // is the documented "view == regenerate" model.
      const result = await user.createBackupCode();
      // Result shape (Clerk v5): { codes: string[] }. We pluck defensively.
      const list = Array.isArray((result as { codes?: unknown }).codes)
        ? ((result as { codes: string[] }).codes)
        : [];
      if (list.length === 0) {
        throw new Error('Clerk returned no recovery codes. Please try again.');
      }
      setCodes(list);
      announce('Recovery codes generated', 'polite');
    } catch (err) {
      const parsed = parseClerkError(err, 'Could not generate recovery codes.');
      toast.error(parsed.message);
      setCodesOpen(false);
    } finally {
      setCodesLoading(false);
    }
  };

  const handleCopyCodes = async () => {
    if (!codes || codes.length === 0) return;
    try {
      await navigator.clipboard.writeText(codes.join('\n'));
      toast.success('Recovery codes copied to clipboard.');
      announce('Recovery codes copied', 'polite');
    } catch {
      // Clipboard API unavailable (e.g. http preview) — give the user a
      // path that still works: tell them to select + Cmd-C the visible grid.
      toast.error('Clipboard unavailable. Select the codes below to copy them manually.');
    }
  };

  const handleCodesDialogOpenChange = (open: boolean) => {
    setCodesOpen(open);
    // When the dialog closes, drop the codes from memory so a stale set
    // isn't shown on the next open — the user must explicitly regenerate.
    if (!open) {
      setCodes(null);
      setCodesLoading(false);
    }
  };

  /* --------------------------- disable handler ---------------------------- */

  const handleDisable = async () => {
    if (disableLoading) return;
    setDisableLoading(true);
    try {
      // PRD §9.2: "Disable MFA requires a fresh MFA challenge". V1 relies
      // on Clerk's server-side session-step-up rule for sensitive actions.
      // T-SEC-15 (<PasswordChallengeDialog>) will wrap this call once it
      // lands — swap point is right here.
      await user.disableTOTP();
      announce('Multi-factor authentication disabled', 'polite');
      toast.success('Multi-factor authentication has been turned off.');
      setDisableOpen(false);
      // `useUser()` re-emits `twoFactorEnabled === false` automatically —
      // no manual refetch needed; the card flips to the disabled branch
      // on the next render.
    } catch (err) {
      const parsed = parseClerkError(err, 'Could not disable MFA. Please try again.');
      toast.error(parsed.message);
    } finally {
      setDisableLoading(false);
    }
  };

  /* ----------------------------- render ----------------------------------- */

  return (
    <>
      <Card
        data-testid="mfa-card"
        data-mfa-enabled={isEnabled ? 'true' : 'false'}
        className="border-border bg-card"
      >
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck
              className="h-4 w-4 text-muted-foreground"
              aria-hidden="true"
            />
            Multi-factor authentication
          </CardTitle>
          <CardDescription>
            Protect your account with a second sign-in step from your
            authenticator app.
          </CardDescription>
        </CardHeader>

        <CardContent>
          {isEnabled ? (
            <EnabledBody
              onShowCodes={() => setCodesOpen(true)}
              onDisable={() => setDisableOpen(true)}
            />
          ) : (
            <DisabledBody onEnable={() => setEnrolOpen(true)} />
          )}
        </CardContent>
      </Card>

      {/* -------------------- Enrolment dialog (Clerk UI) -------------------- */}
      <Dialog open={enrolOpen} onOpenChange={setEnrolOpen}>
        <DialogContent
          className="max-h-[90vh] overflow-y-auto p-0 sm:max-w-3xl"
          data-testid="mfa-enrol-dialog"
        >
          <DialogHeader className="px-6 pt-6">
            <DialogTitle>Enable multi-factor authentication</DialogTitle>
            <DialogDescription>
              Use the Security panel below to set up your authenticator app.
              When you finish, close this window — the card will update
              automatically.
            </DialogDescription>
          </DialogHeader>
          {/* `routing="virtual"` keeps Clerk's nav INSIDE the widget so it
              doesn't push URLs we don't own. Same pattern used by the
              Identity tab. */}
          <div className="px-2 pb-2 sm:px-4 sm:pb-4">
            <UserProfile routing="virtual" appearance={clerkAppearance} />
          </div>
        </DialogContent>
      </Dialog>

      {/* ------------------- Recovery-codes dialog (regen + show) ----------- */}
      <Dialog open={codesOpen} onOpenChange={handleCodesDialogOpenChange}>
        <DialogContent
          className="sm:max-w-md"
          data-testid="mfa-codes-dialog"
        >
          <DialogHeader>
            <DialogTitle>Recovery codes</DialogTitle>
            <DialogDescription>
              Use a recovery code if you ever lose access to your
              authenticator app. Each code works once.
            </DialogDescription>
          </DialogHeader>

          {codes === null ? (
            // Pre-generate state — explicit warning that the previous
            // set will be invalidated (PRD §9.6 + §19.9).
            <CodesGeneratePrompt
              loading={codesLoading}
              onConfirm={handleShowCodes}
              onCancel={() => setCodesOpen(false)}
            />
          ) : (
            <CodesDisplay
              codes={codes}
              onCopy={handleCopyCodes}
              onDone={() => setCodesOpen(false)}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* ----------------------- Disable-MFA confirm ------------------------ */}
      <AlertDialog open={disableOpen} onOpenChange={setDisableOpen}>
        <AlertDialogContent data-testid="mfa-disable-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>
              Turn off multi-factor authentication?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Your account will no longer require a code at sign-in. You can
              turn MFA back on at any time from this page.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={disableLoading}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              data-testid="mfa-disable-confirm"
              disabled={disableLoading}
              onClick={(e) => {
                // Block the default close-on-click so the button can render
                // its in-flight spinner until the request resolves — same
                // pattern as SessionsList's revoke-all confirmation.
                e.preventDefault();
                handleDisable();
              }}
            >
              {disableLoading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
                  Turning off
                </>
              ) : (
                <>
                  <ShieldOff className="mr-2 h-4 w-4" aria-hidden />
                  Turn off MFA
                </>
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/*  Body — disabled branch                                                    */
/* -------------------------------------------------------------------------- */

function DisabledBody({ onEnable }: { onEnable: () => void }) {
  return (
    <div
      data-testid="mfa-body-disabled"
      className="flex flex-col gap-3 rounded-md border border-border/60 bg-muted/30 p-4 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start gap-3">
        <Unlock
          className="h-5 w-5 mt-0.5 flex-shrink-0 text-amber-500"
          aria-hidden="true"
        />
        <div>
          <p className="text-sm font-medium text-foreground">
            MFA is not enabled
          </p>
          <p className="text-xs text-muted-foreground">
            Add an authenticator app (Authy, 1Password, Google Authenticator)
            for an extra layer of protection.
          </p>
        </div>
      </div>
      <Button
        type="button"
        size="sm"
        onClick={onEnable}
        data-testid="mfa-enable-button"
        className="self-start sm:self-auto"
      >
        <ShieldCheck className="mr-2 h-4 w-4" aria-hidden />
        Enable MFA
      </Button>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Body — enabled branch                                                     */
/* -------------------------------------------------------------------------- */

interface EnabledBodyProps {
  onShowCodes: () => void;
  onDisable: () => void;
}

function EnabledBody({ onShowCodes, onDisable }: EnabledBodyProps) {
  return (
    <div
      data-testid="mfa-body-enabled"
      className="space-y-3"
    >
      <div className="flex items-start gap-3 rounded-md border border-emerald-500/30 bg-emerald-500/5 p-4">
        <Lock
          className="h-5 w-5 mt-0.5 flex-shrink-0 text-emerald-500"
          aria-hidden="true"
        />
        <div>
          <p className="text-sm font-medium text-foreground">
            MFA is enabled
          </p>
          <p className="text-xs text-muted-foreground">
            Authenticator app (TOTP). You'll need a 6-digit code from your
            app each time you sign in on a new device.
          </p>
        </div>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={onShowCodes}
          data-testid="mfa-show-codes-button"
        >
          Show recovery codes
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={onDisable}
          data-testid="mfa-disable-button"
          className="text-destructive hover:bg-destructive/10 hover:text-destructive"
        >
          <ShieldOff className="mr-2 h-4 w-4" aria-hidden />
          Disable MFA
        </Button>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Recovery-codes — generate-prompt + display                                */
/* -------------------------------------------------------------------------- */

interface CodesGeneratePromptProps {
  loading: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

function CodesGeneratePrompt({ loading, onConfirm, onCancel }: CodesGeneratePromptProps) {
  return (
    <div className="space-y-4" data-testid="mfa-codes-prompt">
      <div className="flex items-start gap-3 rounded-md border border-amber-500/30 bg-amber-500/5 p-3">
        <ShieldAlert
          className="h-5 w-5 mt-0.5 flex-shrink-0 text-amber-500"
          aria-hidden="true"
        />
        <p className="text-xs text-muted-foreground">
          Generating new recovery codes will <strong>invalidate any codes
          you've saved before</strong>. Continue only if you're ready to
          save the new set.
        </p>
      </div>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onCancel}
          disabled={loading}
        >
          Cancel
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={onConfirm}
          disabled={loading}
          data-testid="mfa-codes-generate-confirm"
        >
          {loading ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
              Generating
            </>
          ) : (
            'Generate new codes'
          )}
        </Button>
      </div>
    </div>
  );
}

interface CodesDisplayProps {
  codes: string[];
  onCopy: () => void;
  onDone: () => void;
}

function CodesDisplay({ codes, onCopy, onDone }: CodesDisplayProps) {
  // Memo isn't load-bearing here (codes is stable for the open duration),
  // but it keeps the literal array reference stable across re-renders so
  // child <code> nodes don't churn keys.
  const items = useMemo(() => codes, [codes]);
  return (
    <div className="space-y-4" data-testid="mfa-codes-display">
      <div className="rounded-md border border-border bg-muted/40 p-3">
        <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Save these codes somewhere safe
        </p>
        <ul
          className="grid grid-cols-2 gap-1 font-mono text-sm text-foreground"
          aria-label="Recovery codes"
        >
          {items.map((c, idx) => (
            <li
              key={`${c}-${idx}`}
              data-testid="mfa-recovery-code"
              className="select-all rounded bg-background/60 px-2 py-1"
            >
              {c}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted-foreground">
          They won't be shown again. Each code works once.
        </p>
      </div>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onCopy}
          data-testid="mfa-codes-copy"
        >
          <Copy className="mr-2 h-4 w-4" aria-hidden />
          Copy all
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={onDone}
          data-testid="mfa-codes-done"
        >
          I've saved them
        </Button>
      </div>
    </div>
  );
}

export default MfaSection;
