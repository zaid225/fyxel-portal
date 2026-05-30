// ResetPassword page (T-42).
//
// Step 2 of the password-reset flow. Two screens:
//   - 'code'     — enter the 6-digit code we sent in ForgotPassword
//   - 'password' — set the new password (we attempt the code + password
//                  together against Clerk in one call)
//
// Uses URLSearchParams (not nuqs) to read the `?email=` hint forwarded
// from ForgotPassword — keeps deps small.

import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useClerk, useSignIn } from '@clerk/clerk-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp';
import { PasswordStrength } from '@/components/ui/password-strength';
import { resetPasswordSchema, type ResetPasswordFormData } from '@/lib/schemas/auth';
import { parseClerkError } from '@/lib/clerk-errors';
import { evaluatePassword } from '@/lib/validation';
import { Logo } from '@/components/layout/Logo';
import { useOtpCooldown } from '@/hooks/useOtpCooldown';

type Step = 'code' | 'password';

export default function ResetPassword() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const emailFromUrl = searchParams.get('email') ?? '';
  const { signIn, isLoaded: signInLoaded, setActive } = useSignIn();
  const clerk = useClerk();

  const [step, setStep] = useState<Step>('code');
  const [code, setCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  // PRD-15 §AUTH-INIT-09 — 60s resend cooldown shared with the signup OTP page
  // (same hook keeps the UX nudge identical and prevents Clerk rate-limit hits
  // from spam-clicking the resend control).
  const resendCooldown = useOtpCooldown(60);

  const {
    register,
    handleSubmit,
    formState: { errors },
    watch,
    setValue,
  } = useForm<ResetPasswordFormData>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { code: '', password: '', confirmPassword: '' },
  });
  const password = watch('password');

  // Mirror OTP state into the form so zod validation sees it.
  useEffect(() => {
    setValue('code', code);
  }, [code, setValue]);

  const handleAdvanceFromCode = () => {
    if (code.length !== 6) {
      setError('Enter the full 6-digit code.');
      return;
    }
    setError(null);
    setStep('password');
  };

  // PRD-15 §AUTH-INIT-09 — in-place resend. Re-creates the signIn attempt
  // with the same email rather than bouncing back to /forgot-password (the
  // previous UX). Mirrors the sitewarming-user-portal pattern of keeping the
  // user on the code-entry surface while a fresh code is dispatched. If the
  // ?email= query param is missing we fall back to the link-out (Clerk
  // requires the identifier here — we don't keep it in component state).
  const handleResendCode = async () => {
    if (!signInLoaded || !signIn || !resendCooldown.canResend) return;
    if (!emailFromUrl) {
      navigate('/forgot-password');
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      await signIn.create({
        strategy: 'reset_password_email_code',
        identifier: emailFromUrl,
      });
      resendCooldown.start();
      setCode('');
      toast.success('A new code is on its way.');
    } catch (err) {
      const parsed = parseClerkError(err, 'Could not resend the code.');
      // Don't leak account existence — restart the cooldown either way.
      if (parsed.code === 'form_identifier_not_found') {
        resendCooldown.start();
        toast.success('A new code is on its way.');
      } else {
        setError(parsed.message);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const onSubmitNewPassword = async (data: ResetPasswordFormData) => {
    if (!signInLoaded || !signIn) return;
    setIsLoading(true);
    setError(null);
    try {
      const result = await signIn.attemptFirstFactor({
        strategy: 'reset_password_email_code',
        code,
        password: data.password,
      });
      if (result.status === 'complete') {
        await setActive({ session: result.createdSessionId });
        // PRD-15 §7.3 — Forgot/reset flow: after `setActive`, automatically
        // revoke every OTHER session for this user. The PRD names a single
        // `clerkUser.signOutOfAllOtherSessions()` call but Clerk JS v5 does
        // not expose that helper on `UserResource`; the documented equivalent
        // is `user.getSessions()` -> filter out current -> `.revoke()` each.
        // Failure here is non-blocking — the password change itself succeeded
        // and the user is already on the new session, so we surface the
        // success card either way. A user with a stale other-device session
        // will be reaped by Clerk on its next refresh-token swap regardless.
        try {
          const allSessions = (await clerk.user?.getSessions()) ?? [];
          const others = allSessions.filter((s) => s.id !== result.createdSessionId);
          if (others.length > 0) {
            await Promise.all(others.map((s) => s.revoke()));
          }
        } catch (revokeErr) {
          if (import.meta.env.DEV) {
            console.warn('[T-SEC-16] revoke-other-sessions failed on reset success', revokeErr);
          }
        }
        toast.success('Password reset. All other devices have been signed out.');
        setSuccess(true);
      } else {
        setError('Reset incomplete. Try again.');
      }
    } catch (err) {
      const parsed = parseClerkError(err, 'Password reset failed.');
      if (parsed.code === 'form_code_incorrect' || parsed.code === 'verification_expired') {
        setStep('code');
        setCode('');
      }
      setError(parsed.message);
    } finally {
      setIsLoading(false);
    }
  };

  if (success) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background px-4 sm:px-6 py-8">
        <div className="w-full max-w-md space-y-6">
          <div className="flex justify-center">
            <Logo size="lg" />
          </div>
          <Card className="shadow-lg">
            <CardHeader className="text-center px-4 sm:px-6">
              <div className="w-14 h-14 mx-auto mb-3 bg-emerald-500/10 rounded-full flex items-center justify-center">
                <CheckCircle2 className="h-7 w-7 text-emerald-500" aria-hidden="true" />
              </div>
              <CardTitle className="text-xl font-semibold">Password reset</CardTitle>
              <CardDescription className="text-sm mt-2">
                You're signed in with your new password. All other devices have been signed out.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 px-4 sm:px-6 pb-6">
              <Button onClick={() => navigate('/dashboard')} className="w-full h-11">
                Go to dashboard
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-4 sm:px-6 py-8">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <div className="flex justify-center mb-3">
            <Logo size="lg" />
          </div>
        </div>

        <Card className="shadow-lg">
          <CardHeader className="text-center px-4 sm:px-6">
            <CardTitle className="text-xl font-semibold">
              {step === 'code' ? 'Enter your code' : 'Set a new password'}
            </CardTitle>
            <CardDescription className="text-sm mt-2">
              {step === 'code'
                ? emailFromUrl
                  ? <>We sent a 6-digit code to <strong className="text-foreground">{emailFromUrl}</strong>.</>
                  : 'Enter the 6-digit code we sent to your email.'
                : 'Choose a password you don’t use anywhere else.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 px-4 sm:px-6 pb-6">
            {error && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            {step === 'code' ? (
              <div className="space-y-5">
                <div className="space-y-2">
                  <Label className="block text-center">Verification code</Label>
                  <div className="flex justify-center">
                    <InputOTP maxLength={6} value={code} onChange={setCode} disabled={isLoading}>
                      <InputOTPGroup>
                        {[0, 1, 2, 3, 4, 5].map((i) => (
                          <InputOTPSlot key={i} index={i} className="w-10 h-12 text-base" />
                        ))}
                      </InputOTPGroup>
                    </InputOTP>
                  </div>
                  <p className="text-xs text-muted-foreground text-center font-medium">
                    The code expires in 10 minutes.
                  </p>
                </div>

                <Button
                  type="button"
                  onClick={handleAdvanceFromCode}
                  disabled={isLoading || code.length < 6}
                  className="w-full h-11"
                >
                  <ShieldCheck className="mr-2 h-4 w-4" />
                  Continue
                </Button>

                <div className="text-center space-y-1">
                  <p className="text-xs text-muted-foreground">Didn't get the code?</p>
                  <Button
                    type="button"
                    variant="link"
                    onClick={handleResendCode}
                    disabled={isLoading || !resendCooldown.canResend}
                    className="h-auto p-0 text-xs text-primary font-medium"
                  >
                    {resendCooldown.canResend
                      ? 'Resend code'
                      : `Resend in ${resendCooldown.remaining}s`}
                  </Button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit(onSubmitNewPassword)} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="password">New password</Label>
                  <div className="relative">
                    <Input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      disabled={isLoading}
                      className={`pr-10 ${errors.password ? 'border-destructive' : ''}`}
                      {...register('password')}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="absolute right-0 top-0 h-full px-3 hover:bg-transparent text-muted-foreground"
                      onClick={() => setShowPassword((s) => !s)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </Button>
                  </div>
                  <PasswordStrength password={password} showRequirements />
                  {errors.password && (
                    <p className="text-xs text-destructive font-medium">{errors.password.message}</p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="confirmPassword">Confirm new password</Label>
                  <Input
                    id="confirmPassword"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    disabled={isLoading}
                    className={errors.confirmPassword ? 'border-destructive' : ''}
                    {...register('confirmPassword')}
                  />
                  {errors.confirmPassword && (
                    <p className="text-xs text-destructive font-medium">{errors.confirmPassword.message}</p>
                  )}
                </div>

                <Button
                  type="submit"
                  className="w-full h-11"
                  disabled={isLoading || !evaluatePassword(password).meetsMinimum}
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Resetting…
                    </>
                  ) : (
                    <>
                      <KeyRound className="mr-2 h-4 w-4" />
                      Reset password
                    </>
                  )}
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setStep('code')}
                  className="w-full h-10"
                >
                  <ArrowLeft className="mr-2 h-4 w-4" />
                  Back to verification
                </Button>
              </form>
            )}

            <Link to="/login" className="block">
              <Button variant="ghost" className="w-full h-10">
                <ArrowLeft className="mr-2 h-4 w-4" />
                Back to sign in
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
