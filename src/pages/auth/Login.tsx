// Login page (T-42).
//
// Custom Nexvert-branded sign-in: email/password (Clerk useSignIn) +
// optional Google OAuth. If a user signs in but their email isn't verified,
// we surface a "resend verification code" affordance so they can recover.

import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useSignIn, useUser } from '@clerk/clerk-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, Eye, EyeOff, Loader2, LogIn, Mail } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Separator } from '@/components/ui/separator';
import { loginSchema, type LoginFormData } from '@/lib/schemas/auth';
import { parseClerkError } from '@/lib/clerk-errors';
import { Logo } from '@/components/layout/Logo';
import { GoogleIcon } from '@/components/auth/GoogleIcon';
import { FeatureStrip } from '@/components/auth/FeatureStrip';
import { useFromOrDashboard } from '@/hooks/useFromOrDashboard';

export default function Login() {
  const navigate = useNavigate();
  const fromOrDashboard = useFromOrDashboard();
  const { signIn, isLoaded: signInLoaded, setActive } = useSignIn();
  const { isLoaded: userLoaded, isSignedIn } = useUser();

  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);

  // Cooldown timer for resend button.
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const id = setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [resendCooldown]);

  // Bounce signed-in users off the login page.
  useEffect(() => {
    if (userLoaded && isSignedIn) {
      navigate(fromOrDashboard, { replace: true });
    }
  }, [userLoaded, isSignedIn, navigate, fromOrDashboard]);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = async (data: LoginFormData) => {
    if (!signInLoaded || !signIn) return;
    setIsLoading(true);
    setError(null);
    setUnverifiedEmail(null);

    try {
      const result = await signIn.create({ identifier: data.email, password: data.password });
      if (result.status === 'complete') {
        await setActive({ session: result.createdSessionId });
        navigate(fromOrDashboard, { replace: true });
      } else {
        setError('Additional verification required. Please contact support.');
      }
    } catch (err) {
      const parsed = parseClerkError(err, 'Sign-in failed. Please try again.');
      if (parsed.isUnverifiedEmail) {
        setUnverifiedEmail(data.email);
        setError('Please verify your email before signing in. Check your inbox for the code.');
      } else {
        setError(parsed.message);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!signInLoaded || !signIn || !unverifiedEmail) return;
    setIsLoading(true);
    setError(null);
    try {
      await signIn.create({ identifier: unverifiedEmail });
      const factor = signIn.supportedFirstFactors?.find((f) => f.strategy === 'email_code');
      if (factor && 'emailAddressId' in factor && factor.emailAddressId) {
        await signIn.prepareFirstFactor({ strategy: 'email_code', emailAddressId: factor.emailAddressId });
        setResendCooldown(60);
        setError('Verification code sent. Check your inbox.');
      } else {
        setError('Could not start verification. Try again later.');
      }
    } catch (err) {
      setError(parseClerkError(err, 'Could not resend verification code.').message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    if (!signInLoaded || !signIn) return;
    setIsLoading(true);
    setError(null);
    try {
      await signIn.authenticateWithRedirect({
        strategy: 'oauth_google',
        redirectUrl: `${window.location.origin}/sso-callback`,
        redirectUrlComplete: `${window.location.origin}/dashboard`,
      });
    } catch (err) {
      setError(parseClerkError(err, 'Could not start Google sign-in.').message);
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-4 sm:px-6 py-8 sm:py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <div className="flex justify-center mb-3">
            <Logo size="lg" />
          </div>
          <p className="text-muted-foreground text-sm font-medium">All-in-one conversion platform</p>
        </div>

        <Card className="shadow-lg">
          <CardHeader className="text-center px-4 sm:px-6">
            <CardTitle className="text-xl sm:text-2xl font-semibold">Welcome back</CardTitle>
            <CardDescription className="text-sm sm:text-base mt-2">
              Sign in to your Nexvert account
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 px-4 sm:px-6 pb-6 sm:pb-8">
            {error && (
              <Alert variant={unverifiedEmail ? 'default' : 'destructive'}>
                {unverifiedEmail ? <Mail className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
                <AlertDescription>
                  {error}
                  {unverifiedEmail && (
                    <Button
                      type="button"
                      variant="link"
                      size="sm"
                      onClick={handleResendVerification}
                      disabled={isLoading || resendCooldown > 0}
                      className="ml-1 h-auto p-0 text-primary"
                    >
                      {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend code'}
                    </Button>
                  )}
                </AlertDescription>
              </Alert>
            )}

            <Button
              type="button"
              variant="outline"
              className="w-full h-11"
              onClick={handleGoogleLogin}
              disabled={isLoading || !signInLoaded}
            >
              {isLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <GoogleIcon className="mr-2 h-4 w-4" />}
              Continue with Google
            </Button>

            <div className="relative my-2">
              <div className="absolute inset-0 flex items-center">
                <Separator />
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-background px-2 text-muted-foreground font-medium">Or use email</span>
              </div>
            </div>

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="you@example.com"
                  autoComplete="email"
                  disabled={isLoading}
                  className={errors.email || unverifiedEmail ? 'border-destructive' : ''}
                  {...register('email')}
                />
                {errors.email && <p className="text-xs text-destructive font-medium">{errors.email.message}</p>}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password">Password</Label>
                  <Link to="/forgot-password" className="text-xs text-primary hover:underline font-medium">
                    Forgot password?
                  </Link>
                </div>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    placeholder="Enter your password"
                    autoComplete="current-password"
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
                {errors.password && (
                  <p className="text-xs text-destructive font-medium">{errors.password.message}</p>
                )}
              </div>

              <Button type="submit" className="w-full h-11" disabled={isLoading || !signInLoaded}>
                {isLoading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Signing in…
                  </>
                ) : (
                  <>
                    <LogIn className="mr-2 h-4 w-4" />
                    Sign in
                  </>
                )}
              </Button>
            </form>

            <p className="text-xs text-center text-muted-foreground pt-2 leading-relaxed">
              By continuing you agree to our{' '}
              <Link to="/terms" className="underline hover:text-foreground">Terms</Link>{' '}and{' '}
              <Link to="/privacy" className="underline hover:text-foreground">Privacy Policy</Link>.
            </p>
          </CardContent>
        </Card>

        <p className="text-center text-sm text-muted-foreground">
          New to Nexvert?{' '}
          <Link to="/signup" className="text-primary hover:underline font-medium">
            Create an account
          </Link>
        </p>

        <FeatureStrip />
      </div>
    </div>
  );
}
