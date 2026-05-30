// Signup page (T-42 + AUTH-INIT-05/06).
//
// Two-step flow: collect name + email + password → email verification via
// 6-digit code. On success we:
//   1. setActive the Clerk session.
//   2. POST /api/users/initialize (AUTH-INIT-03) with the real email + names
//      so the local users row is created with accurate data — instead of
//      waiting for the Clerk webhook (which can lag, or never fire in dev
//      without a public tunnel).
//   3. Navigate to /dashboard.
// If the initialize call fails, we still navigate — the auth middleware
// has a JIT fallback that will provision a minimal row on the next
// authenticated request, so the user is never locked out.

import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth, useSignUp, useUser } from '@clerk/clerk-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { AlertCircle, ArrowLeft, Check, Loader2, UserPlus } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Separator } from '@/components/ui/separator';
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp';
import { PasswordStrength } from '@/components/ui/password-strength';
import { signupSchema, otpSchema, type SignupFormData, type OtpFormData } from '@/lib/schemas/auth';
import { parseClerkError } from '@/lib/clerk-errors';
import { Logo } from '@/components/layout/Logo';
import { GoogleIcon } from '@/components/auth/GoogleIcon';
import { FeatureStrip } from '@/components/auth/FeatureStrip';
import { useFromOrDashboard } from '@/hooks/useFromOrDashboard';
import { useOtpCooldown } from '@/hooks/useOtpCooldown';

type Step = 'form' | 'verify';

export default function Signup() {
  const navigate = useNavigate();
  const fromOrDashboard = useFromOrDashboard();
  const { signUp, isLoaded: signUpLoaded, setActive } = useSignUp();
  const { isLoaded: userLoaded, isSignedIn } = useUser();
  // useAuth().getToken() — used after setActive() to mint a JWT for the
  // /api/users/initialize call. getToken() is only valid for the active
  // session, so it MUST run after setActive succeeded.
  const { getToken } = useAuth();

  const [step, setStep] = useState<Step>('form');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [userEmail, setUserEmail] = useState('');
  // Held across the form → verify step transition so the initialize POST
  // sends the real names + company the user typed (the react-hook-form
  // values are scoped to the form step and not accessible during verify).
  const [pendingFirstName, setPendingFirstName] = useState<string>('');
  const [pendingLastName, setPendingLastName] = useState<string>('');
  const [pendingCompany, setPendingCompany] = useState<string>('');
  // PRD-15 §AUTH-INIT-09 — 60s resend cooldown shared with the password-reset
  // OTP flow on /reset-password (both use `useOtpCooldown` so the UX nudge is
  // identical and the two flows can't be spammed independently).
  const resendCooldown = useOtpCooldown(60);

  // If we're already signed in (e.g. existing tab), kick to dashboard (or back
  // to whatever the user was trying to reach before they were bounced here).
  useEffect(() => {
    if (userLoaded && isSignedIn) navigate(fromOrDashboard, { replace: true });
  }, [userLoaded, isSignedIn, navigate, fromOrDashboard]);

  const {
    register,
    handleSubmit,
    formState: { errors },
    watch,
  } = useForm<SignupFormData>({
    resolver: zodResolver(signupSchema),
    defaultValues: { firstName: '', lastName: '', company: '', email: '', password: '', confirmPassword: '' },
  });
  const password = watch('password');

  const {
    setValue: setOtpValue,
    handleSubmit: handleOtpSubmit,
    formState: { errors: otpErrors },
    watch: watchOtp,
  } = useForm<OtpFormData>({
    resolver: zodResolver(otpSchema),
    defaultValues: { code: '' },
  });
  const code = watchOtp('code');

  const onCreateAccount = async (data: SignupFormData) => {
    if (!signUpLoaded || !signUp) return;
    setIsLoading(true);
    setError(null);
    try {
      await signUp.create({
        firstName: data.firstName,
        lastName: data.lastName,
        emailAddress: data.email,
        password: data.password,
      });
      await signUp.prepareEmailAddressVerification({ strategy: 'email_code' });
      setUserEmail(data.email);
      // Persist names + company so onVerifyCode can include them in the
      // /api/users/initialize body after Clerk completes verification.
      setPendingFirstName(data.firstName);
      setPendingLastName(data.lastName);
      setPendingCompany((data.company ?? '').trim());
      setStep('verify');
    } catch (err) {
      setError(parseClerkError(err, 'Could not create your account. Try again.').message);
    } finally {
      setIsLoading(false);
    }
  };

  const onVerifyCode = async (data: OtpFormData) => {
    if (!signUpLoaded || !signUp) return;
    setIsLoading(true);
    setError(null);
    try {
      const result = await signUp.attemptEmailAddressVerification({ code: data.code });
      if (result.status === 'complete') {
        await setActive({ session: result.createdSessionId });

        // AUTH-INIT-03: provision the local users row immediately so the
        // first authenticated request (usePermissions → /api/me) finds a
        // real row with the user's actual email + names. Without this,
        // the auth middleware's JIT fallback would still create a row
        // but with a placeholder `<id>@clerk.user` email until the Clerk
        // webhook eventually catches up. We never block navigation on
        // this call — on failure the middleware fallback covers correctness.
        try {
          const token = await getToken();
          if (token && result.createdUserId) {
            const res = await fetch('/api/users/initialize', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({
                userId: result.createdUserId,
                email: userEmail,
                firstName: pendingFirstName || null,
                lastName: pendingLastName || null,
                companyName: pendingCompany || null,
              }),
            });
            if (!res.ok) {
              // Non-fatal — log + proceed. The auth middleware's JIT
              // fallback will provision on the next authenticated request.
              console.warn('[signup] /api/users/initialize failed (status %s); middleware JIT will cover.', res.status);
            }
          }
        } catch (initErr) {
          console.warn('[signup] /api/users/initialize threw — middleware JIT will cover:', initErr);
        }

        // Front-end honors the preserved deep-link from `location.state.from`
        // (PRD-13 §7.1) and falls back to /dashboard; usePermissions will
        // fetch /api/me on landing.
        navigate(fromOrDashboard, { replace: true });
      } else {
        setError('Verification incomplete. Try the code again.');
      }
    } catch (err) {
      setError(parseClerkError(err, 'Verification failed.').message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleResend = async () => {
    if (!signUpLoaded || !signUp || !resendCooldown.canResend) return;
    setIsLoading(true);
    setError(null);
    try {
      await signUp.prepareEmailAddressVerification({ strategy: 'email_code' });
      resendCooldown.start();
      toast.success('Verification code sent. Check your inbox.');
    } catch (err) {
      setError(parseClerkError(err, 'Could not resend the code.').message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleSignup = async () => {
    if (!signUpLoaded || !signUp) return;
    setIsLoading(true);
    setError(null);
    try {
      await signUp.authenticateWithRedirect({
        strategy: 'oauth_google',
        redirectUrl: `${window.location.origin}/sso-callback`,
        // AUTH-INIT-08 — land at /verify-user, which reads Clerk's
        // OAuth-provided user data (name, email, picture) and calls
        // /api/users/initialize to provision the local row before
        // bouncing to /dashboard. Without this intercept, OAuth users
        // would land at /dashboard, the middleware JIT would create a
        // row with placeholder `<id>@clerk.user` email, and the real
        // Google email/name would only land later when the Clerk
        // webhook fires (which may never happen in dev).
        redirectUrlComplete: `${window.location.origin}/verify-user`,
      });
    } catch (err) {
      setError(parseClerkError(err, 'Could not start Google sign-up.').message);
      setIsLoading(false);
    }
  };

  if (step === 'verify') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background px-4 sm:px-6 py-8 sm:py-12">
        <div className="w-full max-w-md space-y-6">
          <div className="flex justify-center">
            <Logo size="md" />
          </div>
          <Card className="shadow-lg">
            <CardHeader className="text-center px-4 sm:px-6">
              <CardTitle className="text-xl font-semibold">Verify your email</CardTitle>
              <CardDescription className="text-sm mt-2">
                We sent a 6-digit code to <strong className="text-foreground">{userEmail}</strong>.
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
                  disabled={isLoading || !resendCooldown.canResend}
                  className="h-auto p-0 text-primary"
                >
                  {resendCooldown.canResend
                    ? 'Resend verification code'
                    : `Resend in ${resendCooldown.remaining}s`}
                </Button>
              </div>

              <Button
                type="button"
                variant="ghost"
                onClick={() => setStep('form')}
                className="w-full h-10"
              >
                <ArrowLeft className="mr-2 h-4 w-4" />
                Back to sign-up
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-4 sm:px-6 py-8 sm:py-12">
      <div className="w-full max-w-lg space-y-6">
        <div className="text-center">
          <div className="flex justify-center mb-3">
            <Logo size="md" />
          </div>
          <p className="text-muted-foreground text-sm font-medium">All-in-one conversion platform</p>
        </div>

        <Card className="shadow-lg">
          <CardHeader className="text-center px-4 sm:px-6">
            <CardTitle className="text-xl font-semibold">Create your account</CardTitle>
            <CardDescription className="text-sm mt-2">
              Start converting in seconds — no credit card required.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 px-4 sm:px-6 pb-6">
            {error && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <Button
              type="button"
              variant="outline"
              className="w-full h-11"
              onClick={handleGoogleSignup}
              disabled={isLoading || !signUpLoaded}
            >
              {isLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <GoogleIcon className="mr-2 h-4 w-4" />}
              Sign up with Google
            </Button>

            <div className="relative my-2">
              <div className="absolute inset-0 flex items-center">
                <Separator />
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-background px-2 text-muted-foreground font-medium">Or use email</span>
              </div>
            </div>

            <form onSubmit={handleSubmit(onCreateAccount)} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label htmlFor="firstName">First name</Label>
                  <Input
                    id="firstName"
                    placeholder="Ada"
                    disabled={isLoading}
                    className={errors.firstName ? 'border-destructive' : ''}
                    {...register('firstName')}
                  />
                  {errors.firstName && (
                    <p className="text-xs text-destructive font-medium">{errors.firstName.message}</p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="lastName">Last name</Label>
                  <Input
                    id="lastName"
                    placeholder="Lovelace"
                    disabled={isLoading}
                    className={errors.lastName ? 'border-destructive' : ''}
                    {...register('lastName')}
                  />
                  {errors.lastName && (
                    <p className="text-xs text-destructive font-medium">{errors.lastName.message}</p>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="company">
                  Organization <span className="text-xs text-muted-foreground">(optional)</span>
                </Label>
                <Input
                  id="company"
                  placeholder="Acme Inc."
                  autoComplete="organization"
                  disabled={isLoading}
                  className={errors.company ? 'border-destructive' : ''}
                  {...register('company')}
                />
                {errors.company && (
                  <p className="text-xs text-destructive font-medium">{errors.company.message}</p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="you@example.com"
                  autoComplete="email"
                  disabled={isLoading}
                  className={errors.email ? 'border-destructive' : ''}
                  {...register('email')}
                />
                {errors.email && <p className="text-xs text-destructive font-medium">{errors.email.message}</p>}
              </div>

              <div className="space-y-2">
                <Label htmlFor="password">Password</Label>
                <Input
                  id="password"
                  type="password"
                  placeholder="Choose a strong password"
                  autoComplete="new-password"
                  disabled={isLoading}
                  className={errors.password ? 'border-destructive' : ''}
                  {...register('password')}
                />
                <PasswordStrength password={password} showRequirements />
                {errors.password && (
                  <p className="text-xs text-destructive font-medium">{errors.password.message}</p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="confirmPassword">Confirm password</Label>
                <Input
                  id="confirmPassword"
                  type="password"
                  placeholder="Re-enter your password"
                  autoComplete="new-password"
                  disabled={isLoading}
                  className={errors.confirmPassword ? 'border-destructive' : ''}
                  {...register('confirmPassword')}
                />
                {errors.confirmPassword && (
                  <p className="text-xs text-destructive font-medium">{errors.confirmPassword.message}</p>
                )}
              </div>

              <Button type="submit" className="w-full h-11" disabled={isLoading || !signUpLoaded}>
                {isLoading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Creating account…
                  </>
                ) : (
                  <>
                    <UserPlus className="mr-2 h-4 w-4" />
                    Create account
                  </>
                )}
              </Button>
            </form>

            <p className="text-xs text-center text-muted-foreground pt-2 leading-relaxed">
              By signing up you agree to our{' '}
              <Link to="/terms" className="underline hover:text-foreground">Terms</Link>{' '}and{' '}
              <Link to="/privacy" className="underline hover:text-foreground">Privacy Policy</Link>.
            </p>
          </CardContent>
        </Card>

        <p className="text-center text-sm text-muted-foreground">
          Already have an account?{' '}
          <Link to="/login" className="text-primary hover:underline font-medium">
            Sign in
          </Link>
        </p>

        <FeatureStrip />
      </div>
    </div>
  );
}
