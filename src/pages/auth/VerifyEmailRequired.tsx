// VerifyEmailRequired page (T-AUTH-08).
//
// Reached when a `VerifiedEmailGated` route (PRD-13 §6.1 / §6.2) detects
// `email_verified=false` on a signed-in user; the gate redirects here
// with `?next=<encoded original path+search>` so we can return the user
// to their deep-link after they verify.
//
// Flow:
//   1. Auto-send a 6-digit code to `user.primaryEmailAddress` on mount.
//   2. Render the same OTP input pattern used in Signup.tsx for visual
//      parity (shadcn InputOTP + Verify button + Resend).
//   3. On `attemptVerification.status === 'verified'`, `user.reload()`
//      and `navigate(next, { replace: true })`. The reload is necessary
//      because backend reads `email_verified` from the JWT — Clerk only
//      re-issues it after we tell the SDK to refresh.
//
// Security note: `next` is sanitized to start-with-'/' before navigation
// to defeat open-redirect via `?next=https://evil.example.com`.
//
// Route classification: Protected (PRD-13 §6.2). Authenticated users only —
// the outer ProtectedRoute in App.tsx already handles signed-out bounce.
// Anonymous users somehow reaching here render the fallback spinner until
// the guard fires and routes them away.

import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useUser, useClerk } from '@clerk/clerk-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { AlertCircle, Check, Loader2, LogOut, MailCheck } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp';
import { otpSchema, type OtpFormData } from '@/lib/schemas/auth';
import { parseClerkError } from '@/lib/clerk-errors';
import { Logo } from '@/components/layout/Logo';

const DEFAULT_DESTINATION = '/dashboard';

/** Only accept on-site paths. Defeats `?next=https://evil.example.com`. */
function sanitizeNext(raw: string | null): string {
  if (!raw) return DEFAULT_DESTINATION;
  // Allow leading-'/' single-slash paths (e.g. `/tools/foo`) but not
  // protocol-relative `//evil.com` or absolute URLs.
  if (!raw.startsWith('/') || raw.startsWith('//')) return DEFAULT_DESTINATION;
  return raw;
}

export default function VerifyEmailRequired() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { isLoaded, isSignedIn, user } = useUser();
  const { signOut } = useClerk();

  const next = sanitizeNext(searchParams.get('next'));

  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  // Auto-prepare runs once per mount per email — guard against StrictMode
  // double-invoke + against re-runs when `user` changes (e.g. after reload).
  const preparedRef = useRef(false);

  const {
    setValue: setOtpValue,
    handleSubmit: handleOtpSubmit,
    formState: { errors: otpErrors },
    watch: watchOtp,
    reset: resetOtp,
  } = useForm<OtpFormData>({
    resolver: zodResolver(otpSchema),
    defaultValues: { code: '' },
  });
  const code = watchOtp('code');

  const primaryEmail = user?.primaryEmailAddress;
  const isVerified = primaryEmail?.verification?.status === 'verified';
  const emailDisplay = primaryEmail?.emailAddress ?? '';

  // If user is already verified (e.g. they hit this URL by hand after
  // verifying in another tab), kick them straight to the next target.
  useEffect(() => {
    if (isLoaded && isSignedIn && isVerified) {
      navigate(next, { replace: true });
    }
  }, [isLoaded, isSignedIn, isVerified, navigate, next]);

  // Resend cooldown ticker.
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const id = setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [resendCooldown]);

  // Auto-send the first code on mount so the user lands ready to type.
  useEffect(() => {
    if (!isLoaded || !isSignedIn || isVerified || preparedRef.current || !primaryEmail) return;
    preparedRef.current = true;
    (async () => {
      try {
        await primaryEmail.prepareVerification({ strategy: 'email_code' });
        setResendCooldown(60);
      } catch (err) {
        setError(parseClerkError(err, 'Could not send the verification code. Try Resend below.').message);
      }
    })();
  }, [isLoaded, isSignedIn, isVerified, primaryEmail]);

  const onVerifyCode = async (data: OtpFormData) => {
    if (!primaryEmail) return;
    setIsLoading(true);
    setError(null);
    try {
      const result = await primaryEmail.attemptVerification({ code: data.code });
      if (result.verification.status === 'verified') {
        // Refresh local Clerk user so verification flips + JWT re-issues on
        // the next backend request; otherwise `/api/me` could still see
        // `email_verified=false` on the in-flight session token.
        await user?.reload();
        navigate(next, { replace: true });
      } else {
        setError('Verification incomplete. Try the code again.');
      }
    } catch (err) {
      setError(parseClerkError(err, 'Verification failed.').message);
      resetOtp({ code: '' });
    } finally {
      setIsLoading(false);
    }
  };

  const handleResend = async () => {
    if (!primaryEmail || resendCooldown > 0) return;
    setIsLoading(true);
    setError(null);
    try {
      await primaryEmail.prepareVerification({ strategy: 'email_code' });
      setResendCooldown(60);
      toast.success('Verification code sent. Check your inbox.');
    } catch (err) {
      setError(parseClerkError(err, 'Could not resend the code.').message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  // Loading / not-signed-in fallback. ProtectedRoute in App.tsx normally
  // handles the not-signed-in case, but render a defensive spinner so we
  // never flash the verify UI to an anonymous visitor.
  if (!isLoaded || !isSignedIn) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden="true" />
      </div>
    );
  }

  // Edge case: no primary email on the Clerk user (incomplete signup or
  // OAuth without email scope). Surface a clear dead-end instead of an
  // empty form.
  if (!primaryEmail) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background px-4 sm:px-6 py-8 sm:py-12">
        <div className="w-full max-w-md space-y-6">
          <div className="flex justify-center">
            <Logo size="md" />
          </div>
          <Card className="shadow-lg">
            <CardHeader className="text-center px-4 sm:px-6">
              <CardTitle className="text-xl font-semibold">No email on file</CardTitle>
              <CardDescription className="text-sm mt-2">
                Your account has no primary email to verify. Sign out and create a new account, or
                contact support.
              </CardDescription>
            </CardHeader>
            <CardContent className="px-4 sm:px-6 pb-6">
              <Button type="button" variant="outline" className="w-full h-11" onClick={handleSignOut}>
                <LogOut className="mr-2 h-4 w-4" />
                Sign out
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-4 sm:px-6 py-8 sm:py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="flex justify-center">
          <Logo size="md" />
        </div>
        <Card className="shadow-lg">
          <CardHeader className="text-center px-4 sm:px-6">
            <CardTitle className="text-xl font-semibold">Verify your email to continue</CardTitle>
            <CardDescription className="text-sm mt-2">
              We sent a 6-digit code to{' '}
              <strong className="text-foreground">{emailDisplay}</strong>. Enter it below to unlock
              your account.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6 px-4 sm:px-6 pb-6">
            {error && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <form onSubmit={handleOtpSubmit(onVerifyCode)} className="space-y-6">
              <div className="flex flex-col items-center gap-3">
                <InputOTP
                  maxLength={6}
                  value={code}
                  onChange={(v) => setOtpValue('code', v)}
                  disabled={isLoading}
                >
                  <InputOTPGroup className="gap-2">
                    {[0, 1, 2, 3, 4, 5].map((i) => (
                      <InputOTPSlot key={i} index={i} className="w-10 h-12 text-base" />
                    ))}
                  </InputOTPGroup>
                </InputOTP>
                {otpErrors.code && (
                  <p className="text-xs text-destructive font-medium">{otpErrors.code.message}</p>
                )}
              </div>

              <Button type="submit" className="w-full h-11" disabled={isLoading || code.length < 6}>
                {isLoading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Verifying…
                  </>
                ) : (
                  <>
                    <Check className="mr-2 h-4 w-4" />
                    Verify email
                  </>
                )}
              </Button>
            </form>

            <div className="text-center space-y-2">
              <p className="text-sm text-muted-foreground">Didn't get the code?</p>
              <Button
                type="button"
                variant="link"
                onClick={handleResend}
                disabled={isLoading || resendCooldown > 0}
                className="h-auto p-0 text-primary"
              >
                {resendCooldown > 0 ? (
                  <>
                    <MailCheck className="mr-1 h-4 w-4" />
                    Resend in {resendCooldown}s
                  </>
                ) : (
                  'Resend verification code'
                )}
              </Button>
            </div>

            <Button
              type="button"
              variant="ghost"
              onClick={handleSignOut}
              className="w-full h-10"
              disabled={isLoading}
            >
              <LogOut className="mr-2 h-4 w-4" />
              Sign out
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
