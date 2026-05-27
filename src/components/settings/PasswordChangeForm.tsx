// PasswordChangeForm (T-SEC-08).
//
// Embedded inside /settings/account?tab=security (PRD-15 §7.1 -> §7.2).
// Wraps Clerk's `useUser().updatePassword()` in a Nexvert-styled card so
// the chrome matches the rest of the settings surface (the alternative
// — Clerk's <UserProfile/> appearance-scoped to the password card — was
// rejected per the PRD §7.2 fallback clause because we need RHF + Zod
// for the cross-field "new != current" rule and the live PasswordStrength
// meter, neither of which Clerk's widget surfaces cleanly).
//
// Two modes (PRD-15 §7.4):
//
//   - 'change' (default; `user.passwordEnabled === true`):
//       Three fields: current / new / confirm. Submit calls
//       updatePassword({ currentPassword, newPassword,
//       signOutOfOtherSessions: true }).
//   - 'set'  (`user.passwordEnabled === false` — social-only accounts):
//       Two fields: new / confirm. Same updatePassword call without
//       currentPassword. Copy shifts to "Set password".
//
// Session invalidation policy (PRD-15 §7.3):
//   `signOutOfOtherSessions: true` is hardcoded — NOT user-toggleable.
//   On success we invalidate the SESSIONS_QUERY_KEY so the sibling
//   SessionsList (Sessions tab) immediately reflects the auto-revoke
//   without a manual refetch.
//
// UX shell (PRD-15 §7.1):
//   The card always shows "Password is set" / "Password not yet set"
//   plus a [Change password] / [Set password] button that opens an
//   inline expander via Radix Collapsible. On success the form closes
//   and the parent card shows the success state until the user clicks
//   away — matches the "modal OR inline expander" alternative offered
//   in the PRD spec; we picked inline because the Account page already
//   uses tabs (modal-on-tab would be UX double-nest).
//
// data-testid markers throughout so the T-SEC-19 E2E suite can latch on
// without parsing copy.

import { useEffect, useMemo, useState } from 'react';
import { useUser } from '@clerk/clerk-react';
import { useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Collapsible,
  CollapsibleContent,
} from '@/components/ui/collapsible';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PasswordStrength } from '@/components/ui/password-strength';
import { Skeleton } from '@/components/ui/skeleton';
import { parseClerkError } from '@/lib/clerk-errors';
import { useAnnounce } from '@/lib/accessibility';
import { SESSIONS_QUERY_KEY } from '@/hooks/useSessions';
import {
  changePasswordSchema,
  setPasswordSchema,
  type ChangePasswordFormData,
  type SetPasswordFormData,
} from '@/lib/schemas/auth';

type Mode = 'change' | 'set';

/* -------------------------------------------------------------------------- */
/*  Container                                                                  */
/* -------------------------------------------------------------------------- */

export function PasswordChangeForm() {
  const { isLoaded, user } = useUser();
  const [expanderOpen, setExpanderOpen] = useState(false);
  const [justChanged, setJustChanged] = useState(false);

  // Loading skeleton — matches the spacing of the populated card so the
  // page doesn't reflow when Clerk finishes hydrating.
  if (!isLoaded) {
    return (
      <Card
        data-testid="password-card-loading"
        className="border-border bg-card"
      >
        <CardHeader>
          <Skeleton className="h-5 w-40" />
          <Skeleton className="mt-2 h-4 w-64" />
        </CardHeader>
        <CardContent>
          <Skeleton className="h-9 w-36" />
        </CardContent>
      </Card>
    );
  }

  if (!user) {
    // The Security tab lives inside ProtectedRoute — `user` being null
    // here means Clerk is mid-logout; render nothing rather than a stub.
    return null;
  }

  const mode: Mode = user.passwordEnabled ? 'change' : 'set';
  const cardTitle = mode === 'change' ? 'Password' : 'Set a password';
  const cardDescription =
    mode === 'change'
      ? 'Change your password. All other devices will be signed out.'
      : "You signed up with a social account — add a password so you can sign in with email too.";
  const buttonLabel =
    mode === 'change' ? 'Change password' : 'Set password';

  const handleSuccess = () => {
    setJustChanged(true);
    setExpanderOpen(false);
    // Clear the "just changed" status banner after a short window so
    // the card eventually returns to its idle state for repeat visits.
    window.setTimeout(() => setJustChanged(false), 8_000);
  };

  return (
    <Card
      data-testid="password-change-card"
      className="border-border bg-card"
    >
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <KeyRound className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          {cardTitle}
        </CardTitle>
        <CardDescription>{cardDescription}</CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground" data-testid="password-status-line">
          {mode === 'change' ? (
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
              Password is set.
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5">
              <AlertCircle className="h-3.5 w-3.5 text-orange-500" aria-hidden="true" />
              No password yet — you can only sign in with your linked social account.
            </span>
          )}
        </p>

        {justChanged && (
          <Alert
            data-testid="password-just-changed-banner"
            className="border-emerald-500/40 bg-emerald-500/5 text-emerald-700 dark:text-emerald-400"
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            <AlertDescription>
              {mode === 'change'
                ? 'Password changed. All other devices have been signed out.'
                : 'Password set. You can now sign in with your email and password.'}
            </AlertDescription>
          </Alert>
        )}

        <Collapsible
          open={expanderOpen}
          onOpenChange={setExpanderOpen}
        >
          {!expanderOpen && (
            <Button
              type="button"
              variant="outline"
              onClick={() => setExpanderOpen(true)}
              data-testid="password-change-trigger"
            >
              {buttonLabel}
            </Button>
          )}

          <CollapsibleContent>
            {/* `key` re-mounts the inner form when the expander closes so
                the next opener gets a fresh form (cleared values + cleared
                errors) without us having to wire a manual reset. */}
            <PasswordForm
              key={expanderOpen ? 'open' : 'closed'}
              mode={mode}
              onCancel={() => setExpanderOpen(false)}
              onSuccess={handleSuccess}
            />
          </CollapsibleContent>
        </Collapsible>
      </CardContent>
    </Card>
  );
}

/* -------------------------------------------------------------------------- */
/*  Inner form                                                                 */
/* -------------------------------------------------------------------------- */

interface PasswordFormProps {
  mode: Mode;
  onCancel: () => void;
  onSuccess: () => void;
}

function PasswordForm({ mode, onCancel, onSuccess }: PasswordFormProps) {
  const { user } = useUser();
  const queryClient = useQueryClient();
  const { announce } = useAnnounce();

  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [topLevelError, setTopLevelError] = useState<string | null>(null);

  // Two RHF instances ride behind one branch so the typed payload stays
  // correct per mode without union acrobatics in the submit handler.
  const isChangeMode = mode === 'change';

  const changeForm = useForm<ChangePasswordFormData>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
    disabled: !isChangeMode,
  });
  const setForm = useForm<SetPasswordFormData>({
    resolver: zodResolver(setPasswordSchema),
    defaultValues: { newPassword: '', confirmPassword: '' },
    disabled: isChangeMode,
  });

  // Live password value for the strength meter (mode-agnostic).
  const newPasswordValue = isChangeMode
    ? changeForm.watch('newPassword')
    : setForm.watch('newPassword');

  // When the mode flips (a paranoid edge — a user could link/unlink a
  // social account while the form is open), wipe stale state.
  useEffect(() => {
    setTopLevelError(null);
  }, [mode]);

  const submitButtonLabel = useMemo(
    () => (isChangeMode ? 'Update password' : 'Set password'),
    [isChangeMode],
  );

  const handleChangeSubmit = async (data: ChangePasswordFormData) => {
    if (!user) return;
    setSubmitting(true);
    setTopLevelError(null);
    try {
      await user.updatePassword({
        currentPassword: data.currentPassword,
        newPassword: data.newPassword,
        signOutOfOtherSessions: true,
      });
      // The sessions list will now show only this device.
      queryClient.invalidateQueries({ queryKey: SESSIONS_QUERY_KEY });
      toast.success('Password changed. All other devices have been signed out.');
      announce('Password changed. All other devices have been signed out.', 'polite');
      onSuccess();
    } catch (err) {
      const parsed = parseClerkError(err, 'Could not change password. Try again.');
      // Surface Clerk's most-common per-field rejections at the right
      // input so the user sees the error inline, not just a top banner.
      if (parsed.code === 'form_password_incorrect') {
        changeForm.setError('currentPassword', { message: parsed.message });
      } else if (
        parsed.code === 'form_password_pwned' ||
        parsed.code === 'form_password_length_too_short' ||
        parsed.code === 'form_password_validation_failed'
      ) {
        changeForm.setError('newPassword', { message: parsed.message });
      } else {
        setTopLevelError(parsed.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetSubmit = async (data: SetPasswordFormData) => {
    if (!user) return;
    setSubmitting(true);
    setTopLevelError(null);
    try {
      await user.updatePassword({
        newPassword: data.newPassword,
        signOutOfOtherSessions: true,
      });
      queryClient.invalidateQueries({ queryKey: SESSIONS_QUERY_KEY });
      toast.success('Password set. You can now sign in with your email and password.');
      announce('Password set successfully.', 'polite');
      onSuccess();
    } catch (err) {
      const parsed = parseClerkError(err, 'Could not set password. Try again.');
      if (
        parsed.code === 'form_password_pwned' ||
        parsed.code === 'form_password_length_too_short' ||
        parsed.code === 'form_password_validation_failed'
      ) {
        setForm.setError('newPassword', { message: parsed.message });
      } else {
        setTopLevelError(parsed.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      // Submit handler binds to the active mode's form instance.
      onSubmit={
        isChangeMode
          ? changeForm.handleSubmit(handleChangeSubmit)
          : setForm.handleSubmit(handleSetSubmit)
      }
      className="mt-4 space-y-4 rounded-md border border-border bg-muted/30 p-4"
      data-testid="password-change-form"
      noValidate
    >
      {topLevelError && (
        <Alert
          variant="destructive"
          data-testid="password-change-error"
          role="alert"
        >
          <AlertCircle className="h-4 w-4" aria-hidden="true" />
          <AlertDescription>{topLevelError}</AlertDescription>
        </Alert>
      )}

      {isChangeMode && (
        <FormRow
          id="password-current"
          label="Current password"
          error={changeForm.formState.errors.currentPassword?.message}
        >
          <PasswordInput
            id="password-current"
            autoComplete="current-password"
            data-testid="password-current-input"
            visible={showCurrent}
            onToggleVisible={() => setShowCurrent((v) => !v)}
            registration={changeForm.register('currentPassword')}
            disabled={submitting}
          />
        </FormRow>
      )}

      <FormRow
        id="password-new"
        label="New password"
        error={
          isChangeMode
            ? changeForm.formState.errors.newPassword?.message
            : setForm.formState.errors.newPassword?.message
        }
      >
        <PasswordInput
          id="password-new"
          autoComplete="new-password"
          data-testid="password-new-input"
          visible={showNew}
          onToggleVisible={() => setShowNew((v) => !v)}
          registration={
            isChangeMode
              ? changeForm.register('newPassword')
              : setForm.register('newPassword')
          }
          disabled={submitting}
        />
        <PasswordStrength password={newPasswordValue ?? ''} showRequirements />
      </FormRow>

      <FormRow
        id="password-confirm"
        label="Confirm new password"
        error={
          isChangeMode
            ? changeForm.formState.errors.confirmPassword?.message
            : setForm.formState.errors.confirmPassword?.message
        }
      >
        <PasswordInput
          id="password-confirm"
          autoComplete="new-password"
          data-testid="password-confirm-input"
          visible={showConfirm}
          onToggleVisible={() => setShowConfirm((v) => !v)}
          registration={
            isChangeMode
              ? changeForm.register('confirmPassword')
              : setForm.register('confirmPassword')
          }
          disabled={submitting}
        />
      </FormRow>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="ghost"
          onClick={onCancel}
          disabled={submitting}
          data-testid="password-change-cancel"
        >
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={submitting}
          data-testid="password-change-submit"
        >
          {submitting ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
              {isChangeMode ? 'Updating…' : 'Saving…'}
            </>
          ) : (
            submitButtonLabel
          )}
        </Button>
      </div>
    </form>
  );
}

/* -------------------------------------------------------------------------- */
/*  Small helpers                                                              */
/* -------------------------------------------------------------------------- */

interface FormRowProps {
  id: string;
  label: string;
  error?: string;
  children: React.ReactNode;
}

function FormRow({ id, label, error, children }: FormRowProps) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error && (
        <p
          className="text-xs text-destructive"
          role="alert"
          data-testid={`${id}-error`}
        >
          {error}
        </p>
      )}
    </div>
  );
}

interface PasswordInputProps {
  id: string;
  autoComplete: string;
  visible: boolean;
  onToggleVisible: () => void;
  registration: ReturnType<ReturnType<typeof useForm>['register']>;
  disabled?: boolean;
  'data-testid'?: string;
}

function PasswordInput({
  id,
  autoComplete,
  visible,
  onToggleVisible,
  registration,
  disabled,
  'data-testid': testId,
}: PasswordInputProps) {
  return (
    <div className="relative">
      <Input
        id={id}
        type={visible ? 'text' : 'password'}
        autoComplete={autoComplete}
        className="pr-10"
        disabled={disabled}
        data-testid={testId}
        {...registration}
      />
      <button
        type="button"
        onClick={onToggleVisible}
        className="absolute inset-y-0 right-0 flex items-center px-3 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-r-md"
        aria-label={visible ? 'Hide password' : 'Show password'}
        tabIndex={-1}
      >
        {visible ? (
          <EyeOff className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Eye className="h-4 w-4" aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
