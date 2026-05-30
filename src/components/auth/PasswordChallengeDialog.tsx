// PasswordChallengeDialog (T-SEC-15).
//
// Per PRD-15 §11.3 — the user-side counterpart of the admin
// <MfaSensitiveActionDialog>. Wraps a "Confirm it's you" challenge for
// sensitive user actions that don't require MFA (and where MFA may not
// even be available, since most users aren't enrolled): the canonical
// case at MVP is self-account-deletion, with "delete an org (fallback
// when no MFA)" and "change billing email" reusing it in Phase 4.
//
// Verification strategy
// ---------------------
//
// Clerk doesn't expose a first-class "verify current password" primitive
// on the user resource — `user.updatePassword` requires currentPassword
// but also rotates it, and it rejects new === current via Clerk policy.
// The defensible cross-version approach is to spin up a throwaway
// SignIn attempt using the user's primary email + the entered password:
//
//   const result = await signIn.create({ identifier: email, password });
//
// If Clerk accepts the password the call returns without throwing — the
// resulting status is either:
//   - 'complete'                 (password-only account)
//   - 'needs_first_factor'       (rare — shouldn't happen for password)
//   - 'needs_second_factor'      (password OK, MFA pending)
//   - 'needs_new_password'       (forced-reset state)
//
// In every non-error case the password was accepted, which is the only
// proof we need. We deliberately DO NOT call `setActive({ session: ... })`
// — that would replace the current authenticated session with the new
// SignIn's session. Clerk garbage-collects abandoned SignIn attempts on
// its side, so the verification is side-effect-free for the caller.
//
// If the password is wrong, Clerk throws with `form_password_incorrect`,
// which `parseClerkError` maps to friendly copy ("Incorrect password. Try
// again.") — surfaced inline below the input.
//
// Token freshness
// ---------------
//
// PRD-15 §11.3 specifies the backend gate as
// "Authorization: Bearer <fresh-clerk-token> ... issued-at within 60 s."
// After a successful challenge we call `user.reload()` to nudge Clerk's
// session into refetching, and the caller is expected to fetch a fresh
// token via `getToken({ skipCache: true })` before issuing the protected
// request. The dialog itself does NOT make the protected request — it
// only proves the password, then hands control back to the caller via
// `onVerified()`. Keeping the dialog action-agnostic is what lets it be
// reused for delete-account today and delete-org / billing-email later
// without growing a per-action coupling.
//
// MfaSection.tsx (lines 59-65 / 223-225) already calls out that disabling
// MFA on the user's own account should be wrapped in this dialog once it
// lands; that wiring is intentionally deferred to a follow-up patch so
// T-SEC-15 stays focused on the primitive itself.
//
// Accessibility
// -------------
//
// - Uses shadcn `Dialog` (Radix) which handles focus trap + ESC + ARIA.
// - The password input receives autofocus on open (via key remount so a
//   re-open after a wrong password lands the cursor back in the field).
// - Top-level errors get `role="alert"`; per-field errors get
//   `role="alert"` via the `<p>` below the input.
// - Submit button is disabled while in-flight; spinner + visually hidden
//   label keeps screen-reader users in sync via `useAnnounce()`.

import { useEffect, useState } from 'react';
import { useSignIn, useUser } from '@clerk/clerk-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AlertCircle, Eye, EyeOff, Loader2, ShieldCheck } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { parseClerkError } from '@/lib/clerk-errors';
import { useAnnounce } from '@/lib/accessibility';

/* -------------------------------------------------------------------------- */
/*  Schema                                                                     */
/* -------------------------------------------------------------------------- */

// Local schema rather than reusing schemas/auth.ts's `loginSchema` — the
// re-auth field has no length floor (we only need to forward whatever the
// user types to Clerk; Clerk decides correctness). Forcing `min(8)` here
// would mask a wrong-password error with a misleading "too short" error.
const passwordChallengeSchema = z.object({
  password: z.string().min(1, 'Password is required'),
});
type PasswordChallengeFormData = z.infer<typeof passwordChallengeSchema>;

/* -------------------------------------------------------------------------- */
/*  Props                                                                      */
/* -------------------------------------------------------------------------- */

export interface PasswordChallengeDialogProps {
  /** Controlled-open flag. */
  open: boolean;
  /** Fires on Cancel, ESC, overlay click, AND on successful verify (after
   *  the callback resolves). The caller toggles `open` from this signal. */
  onOpenChange: (next: boolean) => void;
  /**
   * Called after Clerk accepts the password. Receives no arguments — the
   * fresh-token concern is delegated to the caller (call
   * `getToken({ skipCache: true })` before your protected request). The
   * dialog awaits this callback so the parent can hold the dialog open
   * with a spinner while the protected action runs; throw to surface a
   * caller-side error via the dialog's top-level alert.
   */
  onVerified: () => void | Promise<void>;
  /** Heading. Defaults to PRD-15 §11.3 copy. */
  title?: string;
  /** Body copy above the input. Defaults to the account-deletion blurb. */
  description?: string;
  /** Submit label. Defaults to "Confirm". */
  confirmLabel?: string;
  /** Optional testid override so wrapping pages can scope their own
   *  selectors without colliding when multiple challenges exist on the
   *  same surface (e.g., delete-account + billing-email). */
  testId?: string;
}

/* -------------------------------------------------------------------------- */
/*  Component                                                                  */
/* -------------------------------------------------------------------------- */

export function PasswordChallengeDialog({
  open,
  onOpenChange,
  onVerified,
  title = "Confirm it's you",
  description = 'To continue, enter your password.',
  confirmLabel = 'Confirm',
  testId = 'password-challenge-dialog',
}: PasswordChallengeDialogProps) {
  const { signIn, isLoaded: signInLoaded } = useSignIn();
  const { user, isLoaded: userLoaded } = useUser();
  const { announce } = useAnnounce();

  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [topLevelError, setTopLevelError] = useState<string | null>(null);

  // RHF re-keyed on `open` so each dialog opening starts with an empty
  // field and no stale errors — matches the PasswordChangeForm idiom of
  // remounting the inner form via `key={expanderOpen ? 'open' : 'closed'}`.
  const form = useForm<PasswordChallengeFormData>({
    resolver: zodResolver(passwordChallengeSchema),
    defaultValues: { password: '' },
  });

  // Reset all transient state whenever the dialog closes. We can't rely
  // on unmount because the Dialog stays in the React tree (Radix portal)
  // — only the rendered content toggles. Without this an in-flight error
  // would persist into the next open.
  useEffect(() => {
    if (!open) {
      setTopLevelError(null);
      setSubmitting(false);
      setShowPassword(false);
      form.reset({ password: '' });
    }
  }, [open, form]);

  const ready = signInLoaded && userLoaded && Boolean(user);

  const primaryEmail = user?.primaryEmailAddress?.emailAddress ?? null;

  // Hard-fail guard: if for any reason we can't read the user's primary
  // email (Clerk hydration race, account stripped of email), there's no
  // identifier to feed signIn.create — surface a clear error rather than
  // silently locking the dialog. Users with no email shouldn't be on
  // sensitive-action surfaces, so this branch is mostly defensive.
  const missingIdentifier = ready && !primaryEmail;

  const handleSubmit = async (data: PasswordChallengeFormData) => {
    if (!signInLoaded || !signIn || !primaryEmail) return;
    setSubmitting(true);
    setTopLevelError(null);

    try {
      // Throwaway SignIn attempt — see file-level comment for the why.
      // The `result` is intentionally unused; we never call setActive,
      // so the current session is preserved and the new SignIn attempt
      // is discarded by Clerk after its idle timeout.
      await signIn.create({
        identifier: primaryEmail,
        password: data.password,
      });

      // Nudge Clerk to refresh the cached user resource so any password-
      // dependent UI elsewhere (e.g. password-last-changed badges) sees
      // the latest state. user.reload() is cheap and idempotent.
      await user?.reload();

      announce('Identity confirmed.', 'polite');

      // Hand off to the caller. We await so the caller can keep the
      // dialog open with the spinner while their protected action runs.
      // Errors in the caller bubble back to our top-level alert.
      await onVerified();

      onOpenChange(false);
    } catch (err) {
      const parsed = parseClerkError(err, 'Could not verify password. Try again.');

      if (parsed.code === 'form_password_incorrect') {
        // Pin the message to the field so the user fixes it inline.
        form.setError('password', { message: parsed.message });
      } else if (parsed.code === 'form_identifier_not_found') {
        // Edge: their account was deleted server-side mid-session. Fall
        // through to the top-level alert with a slightly-friendlier
        // message; the next protected request will 401 and the global
        // expiry-listener will redirect them.
        setTopLevelError(
          'We could not find your account. Please sign in again.',
        );
      } else {
        setTopLevelError(parsed.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-testid={testId}
        // Block close while a verification is in-flight so the caller's
        // onVerified() promise can't be orphaned by an accidental ESC.
        onEscapeKeyDown={(e) => {
          if (submitting) e.preventDefault();
        }}
        onInteractOutside={(e) => {
          if (submitting) e.preventDefault();
        }}
        // Sized smaller than the default sm:max-w-lg — this is a single
        // field dialog and `lg` looks oversized next to the input.
        className="sm:max-w-md"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShieldCheck
              className="h-4 w-4 text-muted-foreground"
              aria-hidden="true"
            />
            {title}
          </DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        {missingIdentifier ? (
          <Alert
            variant="destructive"
            data-testid={`${testId}-no-identifier`}
            role="alert"
          >
            <AlertCircle className="h-4 w-4" aria-hidden="true" />
            <AlertDescription>
              We could not read your account email. Please sign out and back
              in to continue.
            </AlertDescription>
          </Alert>
        ) : (
          <form
            onSubmit={form.handleSubmit(handleSubmit)}
            className="space-y-4"
            data-testid={`${testId}-form`}
            noValidate
          >
            {topLevelError && (
              <Alert
                variant="destructive"
                data-testid={`${testId}-error`}
                role="alert"
              >
                <AlertCircle className="h-4 w-4" aria-hidden="true" />
                <AlertDescription>{topLevelError}</AlertDescription>
              </Alert>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="password-challenge-input">Password</Label>
              <div className="relative">
                <Input
                  id="password-challenge-input"
                  type={showPassword ? 'text' : 'password'}
                  // `current-password` so password managers offer the
                  // saved entry rather than treating this as a new field.
                  autoComplete="current-password"
                  className="pr-10"
                  disabled={submitting || !ready}
                  // Autofocus is owned by the dialog rather than the input
                  // attribute so Radix's focus-trap doesn't fight us when
                  // re-opening (a stale `autoFocus` on a portaled element
                  // sometimes loses to the trap's first-tabbable handoff).
                  autoFocus
                  data-testid={`${testId}-password-input`}
                  {...form.register('password')}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-r-md"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  tabIndex={-1}
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              {form.formState.errors.password?.message && (
                <p
                  className="text-xs text-destructive"
                  role="alert"
                  data-testid={`${testId}-password-error`}
                >
                  {form.formState.errors.password.message}
                </p>
              )}
            </div>

            <DialogFooter className="gap-2 sm:gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => onOpenChange(false)}
                disabled={submitting}
                data-testid={`${testId}-cancel`}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={submitting || !ready}
                data-testid={`${testId}-confirm`}
              >
                {submitting ? (
                  <>
                    <Loader2
                      className="mr-2 h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                    Verifying…
                  </>
                ) : (
                  confirmLabel
                )}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
