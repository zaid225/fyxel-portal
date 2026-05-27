// ForgotPassword page (T-42).
//
// Step 1 of the password-reset flow. Sends a 6-digit code to the user's
// email via Clerk's `reset_password_email_code` strategy, then routes
// the user to /reset-password with the email in the query string.

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useSignIn } from '@clerk/clerk-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, ArrowLeft, ArrowRight, MailCheck, Send } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { forgotPasswordSchema, type ForgotPasswordFormData } from '@/lib/schemas/auth';
import { parseClerkError } from '@/lib/clerk-errors';
import { Logo } from '@/components/layout/Logo';

export default function ForgotPassword() {
  const { signIn, isLoaded: signInLoaded } = useSignIn();
  const [error, setError] = useState<string | null>(null);
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ForgotPasswordFormData>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });

  const onSubmit = async (data: ForgotPasswordFormData) => {
    if (!signInLoaded || !signIn) {
      setError('Auth not ready. Try again in a moment.');
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      await signIn.create({
        strategy: 'reset_password_email_code',
        identifier: data.email,
      });
      setSubmittedEmail(data.email);
    } catch (err) {
      const parsed = parseClerkError(err, 'Could not send the reset code.');
      // Don't leak account existence — show the same success state.
      if (parsed.code === 'form_identifier_not_found') {
        setSubmittedEmail(data.email);
      } else {
        setError(parsed.message);
      }
    } finally {
      setIsLoading(false);
    }
  };

  if (submittedEmail) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background px-4 sm:px-6 py-8">
        <div className="w-full max-w-md space-y-6">
          <div className="flex justify-center">
            <Logo size="lg" />
          </div>
          <Card className="shadow-lg">
            <CardHeader className="text-center px-4 sm:px-6">
              <div className="w-14 h-14 mx-auto mb-3 bg-emerald-500/10 rounded-full flex items-center justify-center">
                <MailCheck className="h-7 w-7 text-emerald-500" aria-hidden="true" />
              </div>
              <CardTitle className="text-xl font-semibold">Check your inbox</CardTitle>
              <CardDescription className="text-sm mt-2">
                If an account exists for <strong className="text-foreground">{submittedEmail}</strong>, we sent a 6-digit code.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 px-4 sm:px-6 pb-6">
              <p className="text-xs text-muted-foreground text-center font-medium">
                The code expires in 10 minutes.
              </p>
              <Link to={`/reset-password?email=${encodeURIComponent(submittedEmail)}`} className="block">
                <Button className="w-full h-11">
                  <ArrowRight className="mr-2 h-4 w-4" />
                  Continue to reset password
                </Button>
              </Link>
              <Button
                type="button"
                variant="outline"
                onClick={() => setSubmittedEmail(null)}
                className="w-full h-10"
              >
                Use a different email
              </Button>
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
            <CardTitle className="text-xl font-semibold">Forgot your password?</CardTitle>
            <CardDescription className="text-sm mt-2">
              Enter your email and we'll send you a 6-digit code to reset it.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 px-4 sm:px-6 pb-6">
            {error && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="you@example.com"
                  autoComplete="email"
                  autoFocus
                  disabled={isLoading}
                  className={errors.email ? 'border-destructive' : ''}
                  {...register('email')}
                />
                {errors.email && <p className="text-xs text-destructive font-medium">{errors.email.message}</p>}
              </div>

              <Button type="submit" className="w-full h-11" disabled={isLoading}>
                <Send className="mr-2 h-4 w-4" />
                {isLoading ? 'Sending…' : 'Send reset code'}
              </Button>
            </form>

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
