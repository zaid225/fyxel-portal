// Signup page (T-42).
//
// Two-step flow: collect name + email + password → email verification via
// 6-digit code. On success we redirect to /dashboard; the Clerk webhook
// (T-22) provisions the user row + default role server-side, so the FE
// doesn't need to call /api/me here.

import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useSignUp, useUser } from '@clerk/clerk-react';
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

type Step = 'form' | 'verify';

export default function Signup() {
  const navigate = useNavigate();
  const fromOrDashboard = useFromOrDashboard();
  const { signUp, isLoaded: signUpLoaded, setActive } = useSignUp();
  const { isLoaded: userLoaded, isSignedIn } = useUser();

  const [step, setStep] = useState<Step>('form');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [userEmail, setUserEmail] = useState('');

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
    defaultValues: { firstName: '', lastName: '', email: '', password: '', confirmPassword: '' },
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
        // Backend webhook (T-22) creates the users row + default role.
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
    if (!signUpLoaded || !signUp) return;
    setIsLoading(true);
    setError(null);
    try {
      await signUp.prepareEmailAddressVerification({ strategy: 'email_code' });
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
        redirectUrlComplete: `${window.location.origin}/dashboard`,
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
                  disabled={isLoading}
                  className="h-auto p-0 text-primary"
                >
                  Resend verification code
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
