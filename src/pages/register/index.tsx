// Register page (AUTH-INIT-05).
//
// Sitewarming-pattern signup gateway: a single-step form that collects
// firstName / lastName / organizationName / email / password / terms +
// hands the user off to /verify-email (AUTH-INIT-06) for the 6-digit OTP
// step.
//
// Coexists with /signup (pages/auth/Signup.tsx — the legacy in-place
// 2-step flow) until AUTH-INIT-14 (E2E flow gate) chooses the canonical
// path. We intentionally do NOT delete /signup here; that's a follow-on
// concern after the /verify-email page lands.
//
// Flow:
//   1. Email/password path:
//        signUp.create({ emailAddress, password, firstName, lastName }) →
//        signUp.prepareEmailAddressVerification({ strategy: 'email_code' }) →
//        navigate('/verify-email?email=…&firstName=…&lastName=…&organizationName=…&type=signup_verification')
//      organizationName is carried in the query string because Clerk has
//      no place to stash it during the OTP step — the /verify-email page
//      reads it back and forwards it to /api/users/initialize after the
//      OTP succeeds (AUTH-INIT-06).
//
//   2. Google OAuth path:
//        sessionStorage.setItem('nexvert.oauth_initiated_from', 'register')
//        signUp.authenticateWithRedirect({
//          strategy: 'oauth_google',
//          redirectUrl: `${origin}/sso-callback`,
//          redirectUrlComplete: `${origin}/verify-user`,
//        })
//      The acceptance text for AUTH-INIT-05 says `redirectUrl: '/verify-user'`,
//      but Clerk's contract requires `redirectUrl` to point at the page
//      that renders `<AuthenticateWithRedirectCallback />` (our existing
//      /sso-callback — pages/auth/SSOCallback.tsx). After Clerk finishes
//      the round-trip, the user lands at `redirectUrlComplete` =
//      /verify-user, where AUTH-INIT-08's provisioning flow runs:
//      check-user-status → /api/users/initialize → navigate to /dashboard
//      (or, if the user already existed, signOut + "account already
//      registered" toast — that branch is owned by /verify-user, not here).
//
//   3. captureAttributionFromUrl runs once on mount so first-touch UTM /
//      referrer / click-ID data lands in localStorage before the user
//      kicks off either path. The /verify-email page (AUTH-INIT-06) reads
//      it back via getAttributionForMutation() when calling
//      /api/users/initialize.
//
// PublicRoute wrap: this route lives inside <PublicRoute /> so an already-
// signed-in user navigating to /register gets bounced to /dashboard. The
// brief OAuth-round-trip window where the user is technically "signed in
// via Clerk but not yet provisioned" is handled at /verify-user (which
// doesn't bounce because PublicRoute's redirect happens on a later render).

import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useSignUp } from '@clerk/clerk-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  UserPlus,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Separator } from '@/components/ui/separator';
import { Checkbox } from '@/components/ui/checkbox';
import { PasswordStrength } from '@/components/ui/password-strength';
import { registerSchema, type RegisterFormData } from './schema';
import { parseClerkError } from '@/lib/clerk-errors';
import { captureAttributionFromUrl } from '@/utils/attribution';
import { Logo } from '@/components/layout/Logo';
import { GoogleIcon } from '@/components/auth/GoogleIcon';
import { FeatureStrip } from '@/components/auth/FeatureStrip';

// sessionStorage key shared with /login (pages/login/index.tsx). The
// /verify-user page (AUTH-INIT-08) reads this back to know whether the
// OAuth round-trip originated from /register (treat new-user) vs /login
// (treat existing-user). Cleared by /verify-user once it has decided.
const OAUTH_SOURCE_KEY = 'nexvert.oauth_initiated_from';

export default function Register() {
  const navigate = useNavigate();
  const { signUp, isLoaded: signUpLoaded } = useSignUp();

  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // First-touch UTM capture. Runs once on mount; idempotent (no-op if
  // localStorage already has attribution from an earlier visit). See
  // `utils/attribution.ts` for the priority order (URL params → click IDs
  // → document.referrer classification).
  useEffect(() => {
    captureAttributionFromUrl();
  }, []);

  const {
    register,
    handleSubmit,
    formState: { errors },
    watch,
    setValue,
  } = useForm<RegisterFormData>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      firstName: '',
      lastName: '',
      organizationName: '',
      email: '',
      password: '',
      agreeToTerms: false,
    },
  });
  const password = watch('password');
  const agreeToTerms = watch('agreeToTerms');

  const handleEmailRegister = async (data: RegisterFormData) => {
    if (!signUpLoaded || !signUp) return;
    setIsLoading(true);
    setError(null);

    try {
      await signUp.create({
        emailAddress: data.email,
        password: data.password,
        firstName: data.firstName,
        lastName: data.lastName,
      });

      await signUp.prepareEmailAddressVerification({ strategy: 'email_code' });

      // Hand off to /verify-email with the data the OTP-completion step
      // needs to call /api/users/initialize. organizationName is the only
      // field Clerk doesn't already own server-side, but we forward all
      // of them so the /verify-email page doesn't need to refetch.
      const params = new URLSearchParams({
        email: data.email,
        firstName: data.firstName,
        lastName: data.lastName,
        organizationName: data.organizationName,
        type: 'signup_verification',
      });
      navigate(`/verify-email?${params.toString()}`);
    } catch (err) {
      setError(parseClerkError(err, 'Could not create your account. Try again.').message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSocialRegister = async () => {
    if (!signUpLoaded || !signUp) return;
    setIsLoading(true);
    setError(null);

    try {
      // Mark this OAuth round-trip as "started from /register" so
      // /verify-user (AUTH-INIT-08) can scope its existence-gate behavior
      // to register vs login. Login's flag value is 'login'.
      sessionStorage.setItem(OAUTH_SOURCE_KEY, 'register');

      await signUp.authenticateWithRedirect({
        strategy: 'oauth_google',
        redirectUrl: `${window.location.origin}/sso-callback`,
        // Land at /verify-user — AUTH-INIT-08 owns the post-OAuth
        // existence probe + /api/users/initialize call. Without this
        // intercept the user would land on /dashboard with a possibly-
        // empty users row.
        redirectUrlComplete: `${window.location.origin}/verify-user`,
      });
    } catch (err) {
      // Clear the flag on synchronous failure so a later /login OAuth
      // attempt doesn't accidentally see 'register' in sessionStorage.
      sessionStorage.removeItem(OAUTH_SOURCE_KEY);
      setError(parseClerkError(err, 'Could not start Google sign-up.').message);
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-4 sm:px-6 py-8 sm:py-12">
      <div className="w-full max-w-lg space-y-6">
        <div className="text-center">
          <div className="flex justify-center mb-3">
            <Logo size="md" />
          </div>
          <p className="text-muted-foreground text-sm font-medium">
            All-in-one conversion platform
          </p>
        </div>

        <Card className="shadow-lg">
          <CardHeader className="text-center px-4 sm:px-6">
            <CardTitle className="text-xl font-semibold">Create your account</CardTitle>
            <CardDescription className="text-sm mt-2">
              Start converting in seconds — no credit card required.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 px-4 sm:px-6 pb-6 sm:pb-8">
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
              onClick={handleSocialRegister}
              disabled={isLoading || !signUpLoaded}
            >
              {isLoading ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <GoogleIcon className="mr-2 h-4 w-4" />
              )}
              Continue with Google
            </Button>

            <div className="relative my-2">
              <div className="absolute inset-0 flex items-center">
                <Separator />
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-background px-2 text-muted-foreground font-medium">
                  Or use email
                </span>
              </div>
            </div>

            <form onSubmit={handleSubmit(handleEmailRegister)} className="space-y-4" noValidate>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label htmlFor="firstName">First name</Label>
                  <Input
                    id="firstName"
                    placeholder="Ada"
                    autoComplete="given-name"
                    disabled={isLoading}
                    className={errors.firstName ? 'border-destructive' : ''}
                    {...register('firstName')}
                  />
                  {errors.firstName && (
                    <p className="text-xs text-destructive font-medium">
                      {errors.firstName.message}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="lastName">Last name</Label>
                  <Input
                    id="lastName"
                    placeholder="Lovelace"
                    autoComplete="family-name"
                    disabled={isLoading}
                    className={errors.lastName ? 'border-destructive' : ''}
                    {...register('lastName')}
                  />
                  {errors.lastName && (
                    <p className="text-xs text-destructive font-medium">
                      {errors.lastName.message}
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="organizationName">Organization name</Label>
                <div className="relative">
                  <Building2
                    className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    id="organizationName"
                    placeholder="Acme Inc."
                    autoComplete="organization"
                    disabled={isLoading}
                    className={`pl-10 ${errors.organizationName ? 'border-destructive' : ''}`}
                    {...register('organizationName')}
                  />
                </div>
                {errors.organizationName && (
                  <p className="text-xs text-destructive font-medium">
                    {errors.organizationName.message}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <div className="relative">
                  <Mail
                    className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    id="email"
                    type="email"
                    placeholder="you@example.com"
                    autoComplete="email"
                    disabled={isLoading}
                    className={`pl-10 ${errors.email ? 'border-destructive' : ''}`}
                    {...register('email')}
                  />
                </div>
                {errors.email && (
                  <p className="text-xs text-destructive font-medium">{errors.email.message}</p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="password">Password</Label>
                <div className="relative">
                  <Lock
                    className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    placeholder="Choose a strong password"
                    autoComplete="new-password"
                    disabled={isLoading}
                    className={`pl-10 pr-10 ${errors.password ? 'border-destructive' : ''}`}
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

              <div className="flex items-start gap-2">
                <Checkbox
                  id="agreeToTerms"
                  checked={agreeToTerms}
                  onCheckedChange={(checked) =>
                    setValue('agreeToTerms', checked === true, { shouldValidate: true })
                  }
                  className={`mt-0.5 ${errors.agreeToTerms ? 'border-destructive' : ''}`}
                  disabled={isLoading}
                />
                <Label
                  htmlFor="agreeToTerms"
                  className="text-xs sm:text-sm text-muted-foreground cursor-pointer leading-relaxed"
                >
                  I agree to the{' '}
                  <Link to="/terms" className="text-primary hover:underline font-medium">
                    Terms of Service
                  </Link>{' '}
                  and{' '}
                  <Link to="/privacy" className="text-primary hover:underline font-medium">
                    Privacy Policy
                  </Link>
                </Label>
              </div>
              {errors.agreeToTerms && (
                <p className="text-xs text-destructive font-medium">{errors.agreeToTerms.message}</p>
              )}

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
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </>
                )}
              </Button>
            </form>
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
