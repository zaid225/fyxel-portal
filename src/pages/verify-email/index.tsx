// Verify-email page (AUTH-INIT-06).
//
// Terminal step in the email/password signup chain that AUTH-INIT-05's
// /register page hands off to. Also serves the password-reset OTP flow
// when entered with `?type=password_reset` from /forgot-password
// (AUTH-INIT-09 sends the user here when it wants the OTP entry to live
// on its own page rather than inline on ResetPassword).
//
// Flow tree
// ─────────
//   1. Page reads URL search params:
//        email                (required; redirect if missing)
//        firstName, lastName, organizationName  (forwarded to /api/users/initialize on success)
//        type                 ('signup_verification' | 'password_reset' — defaults to 'signup_verification')
//
//   2. User enters 6-digit OTP via the shadcn InputOTP primitive. We
//      reuse the same primitive Signup.tsx uses (lib/ui/input-otp.tsx)
//      so the slot styling stays consistent.
//
//   3a. Submit (type === 'signup_verification'):
//         signUp.attemptEmailAddressVerification({ code })
//         → status === 'complete' ⇒ setActive({ session: createdSessionId })
//         → useInitializeUser.mutateAsync({
//             userId, email, firstName, lastName, name,
//             organizationName, organizationSlug, timezone, attribution
//           })
//         → on settle (success OR error): clearStoredAttribution +
//           queryClient.invalidate(['me','user','current-user']) +
//           navigate(`/app/${orgId}/dashboard`) || navigate('/dashboard').
//      Why we still navigate on /api/users/initialize error: the worker's
//      auth middleware has a JIT provisioning fallback (PRD-13 §6.4) that
//      creates a minimal row on the next authenticated request. Blocking
//      the user at /verify-email would strand them — far worse UX than
//      proceeding with a slightly-delayed profile fetch.
//
//   3b. Submit (type === 'password_reset'):
//         signIn.attemptFirstFactor({
//           strategy: 'reset_password_email_code', code
//         })
//         → status === 'needs_new_password' ⇒ navigate(
//             `/reset-password?verified=true&email=…&code=…`)
//      The ResetPassword page (AUTH-INIT-10) reads the `code` from the
//      URL and feeds it into its own resetPassword({ password, signature })
//      step. We keep the OTP entry HERE so /reset-password can stay a
//      pure password-entry surface.
//
//   4. Resend OTP button. 60s cooldown via useOtpCooldown (the same hook
//      Signup uses) so spamming the button doesn't slam Clerk's server-
//      side rate limiter. Resend re-fires prepareEmailAddressVerification
//      (signup) or signIn.create({ strategy: 'reset_password_email_code',
//      identifier }) (password reset).
//
// Public route
// ────────────
// /verify-email lives inside <PublicRoute /> in App.tsx. PublicRoute
// bounces signed-in users to /dashboard — which is correct UX for someone
// arriving here AFTER setActive but BEFORE we've finished navigating: by
// the time PublicRoute's redirect runs, useInitializeUser has settled and
// the dashboard fetch is already in flight. The brief overlap window
// where PublicRoute hasn't yet bounced is exactly the window we use to
// surface the "Account ready" toast.

import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useSignIn, useSignUp } from '@clerk/clerk-react';
import { useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp';
import { otpSchema, type OtpFormData } from '@/lib/schemas/auth';
import { parseClerkError } from '@/lib/clerk-errors';
import {
  captureAttributionFromUrl,
  clearStoredAttribution,
  getAttributionForMutation,
} from '@/utils/attribution';
import { generateOrganizationSlug } from '@/utils/organizationUtils';
import { getUserTimezone } from '@/utils/timezone';
import { Logo } from '@/components/layout/Logo';
import { useOtpCooldown } from '@/hooks/useOtpCooldown';
import { useInitializeUser } from './hooks/useInitializeUser';
import type { InitializeUser } from './types';

type VerificationType = 'signup_verification' | 'password_reset';

function parseVerificationType(raw: string | null): VerificationType {
  return raw === 'password_reset' ? 'password_reset' : 'signup_verification';
}

export default function VerifyEmail() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { signIn, isLoaded: signInLoaded } = useSignIn();
  const { signUp, isLoaded: signUpLoaded, setActive } = useSignUp();
  const queryClient = useQueryClient();
  const initializeUser = useInitializeUser();
  const resendCooldown = useOtpCooldown(60);

  // URL params — read once into local state so re-renders triggered by
  // the form / mutation don't repeatedly re-parse.
  const email = searchParams.get('email');
  const firstName = searchParams.get('firstName') ?? '';
  const lastName = searchParams.get('lastName') ?? '';
  const organizationName = searchParams.get('organizationName') ?? '';
  const verificationType = useMemo(
    () => parseVerificationType(searchParams.get('type')),
    [searchParams],
  );

  const [error, setError] = useState<string | null>(null);
  const [resendOk, setResendOk] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isResending, setIsResending] = useState(false);
  // `complete` flips true once the OTP verification step succeeds AND
  // (for signup) the initialize call has settled. We use it to render
  // the success card while the navigation timeout runs.
  const [complete, setComplete] = useState(false);

  // Defense in depth: idempotent attribution re-capture in case the user
  // landed here directly (e.g. refreshed the tab mid-OTP, deep-linked
  // with UTM params on the verify URL). First-touch semantics mean this
  // is a no-op when /register already captured.
  useEffect(() => {
    captureAttributionFromUrl();
  }, []);

  // Missing-email guard. Without an email the OTP API calls would fail
  // immediately. Bounce the user back to the origin form for the flow
  // they're in.
  useEffect(() => {
    if (!email) {
      navigate(verificationType === 'password_reset' ? '/forgot-password' : '/register', {
        replace: true,
      });
    }
  }, [email, verificationType, navigate]);

  const {
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<OtpFormData>({
    resolver: zodResolver(otpSchema),
    defaultValues: { code: '' },
  });
  const code = watch('code');

  const onSubmit = async (data: OtpFormData) => {
    if (!email) return;
    if (isVerifying) return;

    setError(null);
    setIsVerifying(true);

    try {
      if (verificationType === 'password_reset') {
        if (!signInLoaded || !signIn) {
          setError('Sign-in service not ready. Try again in a moment.');
          return;
        }

        const result = await signIn.attemptFirstFactor({
          strategy: 'reset_password_email_code',
          code: data.code,
        });

        if (result.status === 'needs_new_password') {
          setComplete(true);
          // ResetPassword (AUTH-INIT-10) reads `verified=true` to skip its
          // own OTP step and accepts the bare code so its
          // `signIn.resetPassword({ password })` call lands against the
          // already-verified factor.
          const params = new URLSearchParams({
            verified: 'true',
            email,
            code: data.code,
          });
          window.setTimeout(() => {
            navigate(`/reset-password?${params.toString()}`, { replace: true });
          }, 1200);
        } else {
          setError('Verification incomplete. Try the code again.');
        }
        return;
      }

      // signup_verification branch
      if (!signUpLoaded || !signUp) {
        setError('Sign-up service not ready. Try again in a moment.');
        return;
      }

      const result = await signUp.attemptEmailAddressVerification({ code: data.code });
      if (result.status !== 'complete') {
        setError('Verification incomplete. Try the code again.');
        return;
      }

      // Mint the session BEFORE the initialize call — the worker's
      // verifyToken() requires a valid Clerk JWT for this session.
      await setActive({ session: result.createdSessionId });

      const userFirstName = firstName || signUp.firstName || '';
      const userLastName = lastName || signUp.lastName || '';
      const displayName = email.split('@')[0] || '';
      const orgSlug = organizationName ? generateOrganizationSlug(organizationName) : undefined;

      const payload: InitializeUser = {
        userId: result.createdUserId ?? '',
        email,
        firstName: userFirstName || undefined,
        lastName: userLastName || undefined,
        name: displayName || undefined,
        timezone: getUserTimezone(),
        organizationName: organizationName || undefined,
        organizationSlug: orgSlug || undefined,
        attribution: getAttributionForMutation(),
      };

      let createdOrgId: string | undefined;
      try {
        const initResult = await initializeUser.mutateAsync(payload);
        createdOrgId = initResult.data?.organization?.id;
      } catch (initErr) {
        // Non-fatal: middleware JIT will provision on the next request.
        // Toast is already surfaced by the hook's onError.
        // eslint-disable-next-line no-console
        console.warn('[verify-email] initializeUser failed — proceeding via JIT fallback:', initErr);
      }

      // Always clear the local copy of attribution after the worker has
      // had its chance. A failure here means the JIT path will see no
      // attribution; that's better than letting stale UTMs leak into a
      // later signup on this device.
      clearStoredAttribution();

      // Hard-clear the query cache so /api/me / /api/permissions refetch
      // from the freshly-provisioned row instead of returning a cached
      // null from the pre-signup browse session.
      await queryClient.clear();

      setComplete(true);
      window.setTimeout(() => {
        if (createdOrgId) {
          navigate(`/app/${createdOrgId}/dashboard`, { replace: true });
        } else {
          navigate('/dashboard', { replace: true });
        }
      }, 1200);
    } catch (err) {
      setError(parseClerkError(err, 'Verification failed.').message);
    } finally {
      setIsVerifying(false);
    }
  };

  const handleResend = async () => {
    if (!email || isResending || !resendCooldown.canResend) return;

    setError(null);
    setResendOk(false);
    setIsResending(true);

    try {
      if (verificationType === 'password_reset') {
        if (!signInLoaded || !signIn) return;
        await signIn.create({
          strategy: 'reset_password_email_code',
          identifier: email,
        });
      } else {
        if (!signUpLoaded || !signUp) return;
        await signUp.prepareEmailAddressVerification({ strategy: 'email_code' });
      }
      resendCooldown.start();
      setResendOk(true);
      window.setTimeout(() => setResendOk(false), 3000);
    } catch (err) {
      setError(parseClerkError(err, 'Could not resend the code.').message);
    } finally {
      setIsResending(false);
    }
  };

  // Success card — shown while the post-success timeout runs. Avoids a
  // flash of the OTP form between mutation-settle and navigation.
  if (complete) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background px-4 sm:px-6 py-8 sm:py-12">
        <div className="w-full max-w-md space-y-6">
          <div className="text-center">
            <div className="flex justify-center mb-3">
              <Logo size="md" />
            </div>
            <h2 className="mt-4 text-2xl font-semibold tracking-tight">Verified</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              {verificationType === 'signup_verification'
                ? 'Setting up your workspace…'
                : 'Redirecting you to choose a new password…'}
            </p>
          </div>
          <Card className="shadow-lg">
            <CardContent className="pt-6">
              <div className="text-center space-y-4">
                <div className="mx-auto flex items-center justify-center h-12 w-12 rounded-full bg-primary/10">
                  <CheckCircle className="h-6 w-6 text-primary" aria-hidden="true" />
                </div>
                <div className="flex justify-center">
                  <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden="true" />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-4 sm:px-6 py-8 sm:py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <div className="flex justify-center mb-3">
            <Logo size="md" />
          </div>
          <h2 className="mt-4 text-2xl font-semibold tracking-tight">
            {verificationType === 'signup_verification'
              ? 'Verify your email'
              : 'Enter the reset code'}
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {verificationType === 'signup_verification'
              ? 'Enter the 6-digit code we sent to complete sign-up.'
              : 'Enter the 6-digit code we sent to reset your password.'}
          </p>
        </div>

        <Card className="shadow-lg">
          <CardHeader className="text-center px-4 sm:px-6">
            <CardTitle className="text-xl font-semibold">Enter verification code</CardTitle>
            <CardDescription className="text-sm mt-2 break-all">
              We sent a code to <span className="font-medium text-foreground">{email ?? ''}</span>
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 px-4 sm:px-6 pb-6 sm:pb-8">
            {error && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            {resendOk && (
              <Alert>
                <CheckCircle className="h-4 w-4" />
                <AlertDescription>A fresh code is on the way.</AlertDescription>
              </Alert>
            )}

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
              <div className="space-y-2">
                <Label htmlFor="code" className="sr-only">
                  Verification code
                </Label>
                <div className="flex justify-center">
                  <InputOTP
                    maxLength={6}
                    value={code}
                    onChange={(v) =>
                      setValue('code', v.replace(/\D/g, '').slice(0, 6), {
                        shouldValidate: true,
                      })
                    }
                    disabled={isVerifying}
                    autoFocus
                    aria-label="Verification code"
                  >
                    <InputOTPGroup>
                      <InputOTPSlot index={0} />
                      <InputOTPSlot index={1} />
                      <InputOTPSlot index={2} />
                      <InputOTPSlot index={3} />
                      <InputOTPSlot index={4} />
                      <InputOTPSlot index={5} />
                    </InputOTPGroup>
                  </InputOTP>
                </div>
                {errors.code && (
                  <p className="text-xs text-destructive font-medium text-center">
                    {errors.code.message}
                  </p>
                )}
              </div>

              <Button
                type="submit"
                className="w-full h-11"
                disabled={isVerifying || !code || code.length !== 6}
              >
                {isVerifying ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    {verificationType === 'signup_verification'
                      ? 'Setting up account…'
                      : 'Verifying…'}
                  </>
                ) : (
                  <>
                    {verificationType === 'signup_verification' ? 'Complete sign-up' : 'Verify code'}
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </>
                )}
              </Button>

              <div className="text-center">
                <p className="text-sm text-muted-foreground mb-2">Didn’t receive the code?</p>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={handleResend}
                  disabled={isResending || !resendCooldown.canResend}
                  className="text-sm"
                >
                  {isResending ? (
                    <>
                      <Loader2 className="h-3 w-3 animate-spin mr-1" />
                      Sending…
                    </>
                  ) : resendCooldown.canResend ? (
                    <>
                      <RefreshCw className="h-3 w-3 mr-1" />
                      Resend code
                    </>
                  ) : (
                    `Resend in ${resendCooldown.remaining}s`
                  )}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <div className="text-center space-y-2">
          {verificationType === 'signup_verification' ? (
            <Link
              to="/register"
              className="text-sm text-primary hover:underline font-medium inline-flex items-center justify-center gap-1"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to sign up
            </Link>
          ) : (
            <Link
              to="/forgot-password"
              className="text-sm text-primary hover:underline font-medium inline-flex items-center justify-center gap-1"
            >
              <ArrowLeft className="h-4 w-4" />
              Try a different email
            </Link>
          )}
          <div>
            <Link to="/login" className="text-sm text-muted-foreground hover:text-foreground">
              Back to sign in
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
