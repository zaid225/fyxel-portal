// Login page (AUTH-INIT-07).
//
// Refactored from the Batch 01 stub at `pages/auth/Login.tsx`. Promoted
// to the canonical AUTH-INIT-07 target path. The behavioural delta vs
// the stub is the OAuth-vs-email branch on `isSignedIn`:
//
//   - OAuth (user.externalAccounts.length > 0):
//       Clerk has finalized the session, but our DB may not have a row
//       yet (signup-only flow — only /signup mints the row). Call
//       useCheckUser to verify `/api/me` returns a user; if not,
//       signOut + show a "no account, sign up first" error. This guard
//       is what prevents an OAuth-only signed-in caller from accessing
//       /dashboard with a 401-shaped backend.
//
//   - Email/password (user.externalAccounts.length === 0):
//       The only way to obtain an email/password session is to have
//       gone through /signup, which already provisioned the DB row.
//       Trust the Clerk session and navigate to `returnUrl || /dashboard`.
//
// To make the OAuth branch reachable, `signIn.authenticateWithRedirect`
// uses `redirectUrlComplete: /login` (not /dashboard) so Clerk drops
// the user back here after the OAuth round-trip. The `oauth_initiated_from`
// sessionStorage flag scopes the DB-existence gate to "we just came back
// from OAuth on /login" — so an already-signed-in user who navigates to
// /login (e.g. by clicking back) doesn't trigger the signOut path.
//
// Source: sitewarming-user-portal/src/pages/login/index.tsx — adapted
// for Nexvert (RHF + Zod form, Clerk error mapping, FeatureStrip).

import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useClerk, useSignIn, useUser } from '@clerk/clerk-react';
import { useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, Eye, EyeOff, Loader2, LogIn, Mail } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Separator } from '@/components/ui/separator';
import { loginSchema, type LoginFormData } from './schema';
import { parseClerkError } from '@/lib/clerk-errors';
import { Logo } from '@/components/layout/Logo';
import { GoogleIcon } from '@/components/auth/GoogleIcon';
import { FeatureStrip } from '@/components/auth/FeatureStrip';
import { useCheckUser } from '@/hooks/useCheckUser';
import { useFromOrDashboard } from '@/hooks/useFromOrDashboard';

// sessionStorage key the OAuth flow uses to mark "we initiated this from /login"
// so an already-signed-in user landing on /login doesn't accidentally trigger
// the DB-existence gate. Cleared as soon as the gate has decided.
const OAUTH_SOURCE_KEY = 'nexvert.oauth_initiated_from';

export default function Login() {
  const navigate = useNavigate();
  const fromOrDashboard = useFromOrDashboard();
  const queryClient = useQueryClient();
  const { signIn, isLoaded: signInLoaded, setActive } = useSignIn();
  const { isLoaded: userLoaded, isSignedIn, user } = useUser();
  const { signOut } = useClerk();

  // OAuth-path DB-existence probe. Only enabled when we actually have a
  // signed-in Clerk user (the hook itself short-circuits on undefined id,
  // but the explicit guard keeps the queryKey stable).
  const { data: checkUser, isLoading: isCheckingUser } = useCheckUser(user?.id);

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

  // Post-sign-in routing. Runs on every Clerk identity change.
  //
  // The branching here is the AUTH-INIT-07 contract:
  //   - OAuth (externalAccounts > 0) AND we came back from a /login-initiated
  //     OAuth round-trip → wait for useCheckUser to settle. If exists ⇒ navigate.
  //     If not exists ⇒ signOut + show "no account" error.
  //   - OAuth (externalAccounts > 0) but no OAUTH_SOURCE_KEY flag → the user is
  //     already signed in and just navigated to /login; trust the session and
  //     bounce them off (no DB-existence gate; that would be jarring UX).
  //   - Email/password (externalAccounts === 0) → trust Clerk + navigate.
  useEffect(() => {
    if (!userLoaded || !isSignedIn || !user) return;

    const externalAccounts = user.externalAccounts ?? [];
    const oauthSource = typeof window !== 'undefined' ? sessionStorage.getItem(OAUTH_SOURCE_KEY) : null;

    if (externalAccounts.length > 0 && oauthSource === 'login') {
      // OAuth path — wait for useCheckUser to settle.
      if (isCheckingUser || checkUser === undefined) return;

      sessionStorage.removeItem(OAUTH_SOURCE_KEY);

      if (checkUser.exists) {
        // Fresh-fetch the post-login profile data.
        queryClient.invalidateQueries({ queryKey: ['me'] });
        navigate(fromOrDashboard, { replace: true });
      } else {
        // Clerk session is valid but our DB has no row — by policy, OAuth users
        // must sign up first (/signup is the only path that mints the row).
        signOut()
          .catch(() => {
            // Best-effort signOut. The error UI below still gates access.
          })
          .finally(() => {
            setError('No Nexvert account found for that Google sign-in. Please sign up first.');
          });
      }
      return;
    }

    // Email/password path — trust the Clerk session.
    // (Also: already-signed-in user navigating to /login without an active
    // OAuth round-trip — same disposition: bounce them to dashboard / from.)
    navigate(fromOrDashboard, { replace: true });
  }, [
    userLoaded,
    isSignedIn,
    user,
    checkUser,
    isCheckingUser,
    navigate,
    fromOrDashboard,
    queryClient,
    signOut,
  ]);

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
        // The useEffect above will pick this up via isSignedIn flip and
        // route to fromOrDashboard. Direct navigate here would race the
        // useUser hook's identity refresh.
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
      sessionStorage.setItem(OAUTH_SOURCE_KEY, 'login');
      await signIn.authenticateWithRedirect({
        strategy: 'oauth_google',
        redirectUrl: `${window.location.origin}/sso-callback`,
        // Land back at /login (NOT /dashboard) so the useEffect above can
        // run the useCheckUser DB-existence gate. Without this, an OAuth-only
        // user would slip past the gate and hit /dashboard with a 401-shaped
        // backend on /api/me.
        redirectUrlComplete: `${window.location.origin}/login`,
      });
    } catch (err) {
      sessionStorage.removeItem(OAUTH_SOURCE_KEY);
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
