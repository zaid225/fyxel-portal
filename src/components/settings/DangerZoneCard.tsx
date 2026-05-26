// DangerZoneCard (T-PROF-AUG-04).
//
// "Delete this account" card per PRD-10 §14.4 / §15.1. Mounted on both
// `/settings/profile` and `/settings/account` (§14.4 explicitly lists
// BOTH surfaces as the home of the danger zone — they share the same
// component so the copy + CTA stay byte-identical).
//
// MVP behaviour (§14.4):
//   - Destructive-bordered card.
//   - Heading "Delete this account".
//   - Body explaining account deletion is permanent, NOT self-serve in
//     MVP, and the user must email support@nexvert.dev with subject
//     "Delete my account". The 30-day removal SLA is part of the copy.
//   - [Email support] CTA that opens the user's mail client with the
//     subject prefilled. If the user is signed in we ALSO prefill the
//     body with their Clerk userId so support can verify identity
//     without a round-trip ("please include your account id").
//   - **No** [Delete account] button. Self-serve delete is Phase 4.
//
// Telemetry hook (deferred): a future epic will instrument an
// `account_delete_email_clicked` event when the CTA is clicked. The
// `<a>` carries `data-event="account-delete-email-cta"` today so the
// hook can be added by attribute query without touching this file.

import { useUser } from '@clerk/clerk-react';
import { Mail } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

/** Support inbox + subject. Centralised so cross-repo support-runbook
 *  edits land in one place. Subject is the literal §14.4 string — do not
 *  paraphrase; the support team filters on exact-match. */
export const ACCOUNT_DELETE_SUPPORT_EMAIL = 'support@nexvert.dev' as const;
export const ACCOUNT_DELETE_SUPPORT_SUBJECT = 'Delete my account' as const;

/** Build the `mailto:` href. Pulled out for testability + so the body
 *  template can grow (e.g., add locale) without re-laying out the JSX. */
export function buildAccountDeleteMailto(userId: string | null): string {
  const params = new URLSearchParams();
  params.set('subject', ACCOUNT_DELETE_SUPPORT_SUBJECT);
  const bodyLines = [
    'Hello Nexvert support,',
    '',
    'Please delete my Nexvert account and associated data.',
    '',
    userId
      ? `My account id: ${userId}`
      : 'My account id: (please paste your Nexvert account id here)',
    '',
    'Thank you.',
  ];
  params.set('body', bodyLines.join('\n'));
  // URLSearchParams encodes spaces as `+`; mailto clients tolerate this
  // but Outlook on Windows prefers `%20`. The swap is cheap and matches
  // what the existing PRD-15 password-reset link does.
  const query = params.toString().replace(/\+/g, '%20');
  return `mailto:${ACCOUNT_DELETE_SUPPORT_EMAIL}?${query}`;
}

export function DangerZoneCard() {
  // useUser is safe to call even when signed-out — `user` is `null`
  // until Clerk hydrates. The card itself only renders inside Protected
  // routes (§15.2 + Profile.tsx classification), so a missing id is the
  // brief race between mount and Clerk-load, not an anonymous user.
  const { user } = useUser();
  const mailto = buildAccountDeleteMailto(user?.id ?? null);

  return (
    <Card
      // Destructive border per §14.4 "card with destructive border".
      // `border-destructive/50` matches the Alert primitive's destructive
      // variant — keeps the chrome consistent across the app. Background
      // stays neutral so the card doesn't shout under the tabs.
      className="border-destructive/50"
      data-testid="account-danger-zone-card"
    >
      <CardHeader>
        <CardTitle className="text-destructive">
          Delete this account
        </CardTitle>
        <CardDescription className="mt-2 text-sm leading-relaxed">
          Deleting your account is permanent. We do not support self-serve
          deletion yet &mdash; please contact{' '}
          <a
            href={`mailto:${ACCOUNT_DELETE_SUPPORT_EMAIL}`}
            className="font-medium text-destructive underline-offset-4 hover:underline"
          >
            {ACCOUNT_DELETE_SUPPORT_EMAIL}
          </a>{' '}
          with the subject &ldquo;{ACCOUNT_DELETE_SUPPORT_SUBJECT}&rdquo;. Once
          we confirm your identity, we will permanently remove your account,
          drafts, and associated data within 30 days.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button asChild variant="destructive">
          {/* `<a>` not `<Link>` — mailto: is a non-HTTP scheme and must
              bypass React Router. `target="_self"` so the user's mail
              client opens in-place; `rel` is unnecessary for mailto but
              harmless and matches the linter's external-link preference. */}
          <a
            href={mailto}
            data-event="account-delete-email-cta"
            aria-label="Email Nexvert support to request account deletion"
          >
            <Mail className="mr-2 h-4 w-4" aria-hidden="true" />
            Email support
          </a>
        </Button>
      </CardContent>
    </Card>
  );
}
