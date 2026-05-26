// EmailVerificationSection (T-SEC-09).
//
// Read-only surface for the Email block of /settings/account?tab=security.
// Spec: PRD-15 §10.2 (single-email row) + §10.3 (multi-email row).
//
// Anatomy:
//
//   ┌─ "Email" card heading
//   ├─ Primary email row:
//   │    ✓ user@example.com — verified            (verified branch)
//   │    ⚠️ user@example.com — not verified [Send] (unverified branch)
//   ├─ Secondary email row(s)  (only if user.emailAddresses.length > 1)
//   │    ⓘ also@example.com — verified  / not verified [Send]
//   └─ Footer: "Add or remove emails from the Identity tab" → /settings/account?tab=identity
//
// Read-only contract (PRD §10.3):
//   The add/remove flow lives in Clerk's <UserProfile/> mounted on the
//   Identity tab. This section ONLY shows status + lets you (re)send a
//   verification code for an existing email. We do NOT expose any
//   `emailAddress.destroy()` or `user.createEmailAddress()` calls here.
//
// "Send verification email" UX:
//   On click we call `emailAddress.prepareVerification({ strategy:
//   'email_code' })` to push a fresh OTP to the user's inbox, then
//   navigate to `/verify-email-required?next=/settings/account?tab=security`.
//   The existing VerifyEmailRequired page (T-AUTH-08) handles the OTP
//   input + re-load + return-to-next. We pre-send the code here so the
//   user lands on a primed page with the cooldown already running;
//   VerifyEmailRequired's `preparedRef` guard tolerates the double-call
//   gracefully (the second prepareVerification just resets the code).
//
// Why navigate to /verify-email-required instead of inlining the OTP:
//   1. VerifyEmailRequired already implements the full OTP state machine
//      (a11y, cooldown, error mapping). Duplicating it in two places
//      would diverge over time.
//   2. The security tab is for "manage credentials"; a 6-digit OTP grid
//      inline mid-page reads as a credential input embedded in chrome —
//      jarring next to the Password and Sessions sections. Routing to
//      the dedicated full-screen flow keeps the mental model crisp.
//   3. The PRD §10.1 page IS the verify destination — re-using it from
//      §10.2's "Send verification email" CTA is the most direct read of
//      the spec.
//
// data-testid markers throughout so the T-SEC-19 E2E suite can locate
// the card + per-email rows + verify CTAs without parsing copy.

import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useUser } from '@clerk/clerk-react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Mail,
  Send,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { parseClerkError } from '@/lib/clerk-errors';
import { useAnnounce } from '@/lib/accessibility';

/** Where the VerifyEmailRequired page lands the user after success. */
const RETURN_PATH = '/settings/account?tab=security';
const VERIFY_PATH = `/verify-email-required?next=${encodeURIComponent(RETURN_PATH)}`;

export function EmailVerificationSection() {
  const { isLoaded, user } = useUser();

  if (!isLoaded) {
    return (
      <Card
        data-testid="email-card-loading"
        className="border-border bg-card"
      >
        <CardHeader>
          <Skeleton className="h-5 w-40" />
          <Skeleton className="mt-2 h-4 w-64" />
        </CardHeader>
        <CardContent className="space-y-3">
          <Skeleton className="h-10 w-full" />
        </CardContent>
      </Card>
    );
  }

  if (!user) {
    // Defensive — the Security tab lives inside ProtectedRoute. A null
    // user here means Clerk is mid-logout; render nothing rather than
    // a broken card.
    return null;
  }

  const primary = user.primaryEmailAddress;
  // Defence-in-depth: Clerk types allow primaryEmailAddress to be null
  // (OAuth signup without the email scope is the canonical case). Show
  // a friendly empty state instead of an empty card.
  if (!primary) {
    return (
      <Card data-testid="email-card-no-primary" className="border-border bg-card">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Mail className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            Email
          </CardTitle>
          <CardDescription>
            No email is linked to this account. Add one from the Identity tab
            so you can recover access if needed.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  // Secondary emails = every email that isn't the primary.
  // PRD §10.3: only render the secondary block if there's at least one.
  const secondaries = user.emailAddresses.filter((e) => e.id !== primary.id);
  const hasSecondaries = secondaries.length > 0;

  return (
    <Card
      data-testid="email-verification-card"
      className="border-border bg-card"
    >
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Mail className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          Email
        </CardTitle>
        <CardDescription>
          Verifying your email lets you recover your account and unlocks
          billing &amp; organization features.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-3">
        <EmailRow email={primary} isPrimary />

        {hasSecondaries && (
          <div
            className="space-y-2 pt-2 border-t border-border/60"
            data-testid="email-secondaries"
          >
            <p className="text-xs uppercase tracking-wide text-muted-foreground pt-1">
              Other emails
            </p>
            {secondaries.map((email) => (
              <EmailRow key={email.id} email={email} isPrimary={false} />
            ))}
          </div>
        )}

        <p
          className="text-xs text-muted-foreground pt-1"
          data-testid="email-section-footer"
        >
          Add or remove emails from the{' '}
          <a
            href="/settings/account?tab=identity"
            className="underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
          >
            Identity tab
          </a>
          .
        </p>
      </CardContent>
    </Card>
  );
}

/* -------------------------------------------------------------------------- */
/*  Per-email row                                                              */
/* -------------------------------------------------------------------------- */

/**
 * Minimal structural type for the Clerk `EmailAddressResource` fields we
 * read here. We derive this from `useUser().user.emailAddresses[number]`
 * so we avoid the extra `@clerk/types` peer-dep (not in our package.json
 * — Clerk React re-exports `useUser` but not its element types).
 */
type ClerkUser = NonNullable<ReturnType<typeof useUser>['user']>;
type EmailAddressLike = ClerkUser['emailAddresses'][number];

interface EmailRowProps {
  email: EmailAddressLike;
  isPrimary: boolean;
}

function EmailRow({ email, isPrimary }: EmailRowProps) {
  const navigate = useNavigate();
  const { announce } = useAnnounce();

  const [sending, setSending] = useState(false);
  // Cooldown is local to the row — a user with 3 emails could resend on
  // each independently. The window matches VerifyEmailRequired (60 s).
  const [cooldown, setCooldown] = useState(0);

  const isVerified = email.verification?.status === 'verified';
  const testIdSuffix = isPrimary ? 'primary' : `secondary-${email.id}`;

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  const handleSend = async () => {
    if (sending || cooldown > 0) return;
    setSending(true);
    try {
      await email.prepareVerification({ strategy: 'email_code' });
      toast.success(`Verification code sent to ${email.emailAddress}.`);
      announce(`Verification code sent to ${email.emailAddress}.`, 'polite');
      setCooldown(60);
      // Take the user to the full verify flow with `?next=` returning them
      // here. The VerifyEmailRequired page will (gracefully) re-prepare
      // again on mount — its `preparedRef` guard means the duplicate call
      // is a no-op past the first one per email.
      navigate(VERIFY_PATH);
    } catch (err) {
      const parsed = parseClerkError(err, 'Could not send the verification code.');
      toast.error(parsed.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      data-testid={`email-row-${testIdSuffix}`}
      data-verified={isVerified ? 'true' : 'false'}
      className="flex flex-col gap-2 rounded-md border border-border/60 bg-muted/30 p-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex min-w-0 items-start gap-2">
        {isVerified ? (
          <CheckCircle2
            className="h-4 w-4 mt-0.5 flex-shrink-0 text-emerald-500"
            aria-hidden="true"
          />
        ) : (
          <AlertTriangle
            className="h-4 w-4 mt-0.5 flex-shrink-0 text-amber-500"
            aria-hidden="true"
          />
        )}
        <div className="min-w-0">
          <p
            className="truncate text-sm font-medium text-foreground"
            data-testid={`email-address-${testIdSuffix}`}
          >
            {email.emailAddress}
          </p>
          <p
            className="text-xs text-muted-foreground"
            data-testid={`email-status-${testIdSuffix}`}
          >
            {isVerified ? 'Verified' : 'Not verified'}
            {isPrimary && (
              <span className="ml-2 text-muted-foreground/80">· Primary</span>
            )}
          </p>
        </div>
      </div>

      {!isVerified && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={handleSend}
          disabled={sending || cooldown > 0}
          data-testid={`email-send-verify-${testIdSuffix}`}
          className="self-start sm:self-auto"
        >
          {sending ? (
            <>
              <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              Sending…
            </>
          ) : cooldown > 0 ? (
            `Resend in ${cooldown}s`
          ) : (
            <>
              <Send className="mr-2 h-3.5 w-3.5" aria-hidden="true" />
              Send verification email
            </>
          )}
        </Button>
      )}
    </div>
  );
}
