// /settings/security page (T-132 / PRD-15 §8 — closes the "Sessions &
// security" surface 2026-06-03).
//
// Consolidated security landing — composes existing components that were
// previously only reachable as tabs inside /settings/account:
//
//   ┌─ Email verification (EmailVerificationSection, T-EMAIL-VERIFY)
//   ├─ Password (PasswordChangeForm, T-SEC-08)
//   ├─ Two-factor authentication (MfaSection, T-SEC-10)
//   └─ Active sessions (SessionsList, T-SEC-07)
//
// Why a dedicated route (not just /settings/account?tab=security):
//   - The avatar dropdown's "Sessions & security" item linked to
//     `/settings/security` but no route was registered → users hit a
//     404. Today's batch wires the route.
//   - PRD-15 §11 calls out password / MFA as freshness-gated flows; the
//     dedicated page makes the gate easier to express (single page-level
//     guard instead of per-tab guards inside Account.tsx).
//   - Splits cognitive load: /settings/account focuses on identity
//     (linked accounts, name, email), /settings/security focuses on
//     access-control (passwords, MFA, sessions).
//
// Routing classification:
//   - **Protected** — every section here requires sign-in.
//   - **NOT VerifiedEmailGated** — the email-verification section IS
//     where unverified users go to fix the gate, so the page itself
//     must remain reachable when email is unverified. Matches the
//     Account page's posture (PRD-10 §15.2).
//
// What this page deliberately does NOT include:
//   - Linked-accounts / connected OAuth providers → still in
//     /settings/account?tab=connected (Clerk widget). Mounting them here
//     would duplicate the Clerk UserProfile embed.
//   - Workspace / org membership → /settings/account?tab=workspaces.

import { useTranslation } from 'react-i18next';
import { ShieldCheck } from 'lucide-react';
import { EmailVerificationSection } from '@/components/settings/EmailVerificationSection';
import { PasswordChangeForm } from '@/components/settings/PasswordChangeForm';
import { MfaSection } from '@/components/settings/MfaSection';
import { SessionsList } from '@/components/settings/SessionsList';

export default function SecuritySettings() {
  const { t } = useTranslation('profile');

  return (
    <div className="container mx-auto max-w-3xl space-y-8 px-4 py-6" data-testid="security-page">
      {/* Page header */}
      <header className="space-y-1.5">
        <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2">
          <ShieldCheck className="h-7 w-7 text-primary" aria-hidden="true" />
          {t('security.page.title', { defaultValue: 'Security' })}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t('security.page.subtitle', {
            defaultValue:
              'Manage your password, two-factor authentication, active sessions, and verified email addresses.',
          })}
        </p>
      </header>

      {/* Email verification section — top of page so unverified users see
          the gate-fix call-to-action immediately. */}
      <section
        aria-labelledby="security-email-heading"
        data-testid="security-section-email"
        className="space-y-3"
      >
        <h2 id="security-email-heading" className="sr-only">
          {t('security.email.heading', { defaultValue: 'Email verification' })}
        </h2>
        <EmailVerificationSection />
      </section>

      {/* Password change section. */}
      <section
        aria-labelledby="security-password-heading"
        data-testid="security-section-password"
        className="space-y-3"
      >
        <h2 id="security-password-heading" className="sr-only">
          {t('security.password.heading', { defaultValue: 'Password' })}
        </h2>
        <PasswordChangeForm />
      </section>

      {/* MFA / two-factor section. */}
      <section
        aria-labelledby="security-mfa-heading"
        data-testid="security-section-mfa"
        className="space-y-3"
      >
        <h2 id="security-mfa-heading" className="sr-only">
          {t('security.mfa.heading', { defaultValue: 'Two-factor authentication' })}
        </h2>
        <MfaSection />
      </section>

      {/* Active sessions — last on the page (longest section, scrollable
          list). Per PRD-15 §8.4 mockup the heading lives inside the
          component itself, so we keep the wrapping <section> header
          sr-only here to avoid duplicating it. */}
      <section
        aria-labelledby="security-sessions-heading"
        data-testid="security-section-sessions"
        className="space-y-3"
      >
        <h2 id="security-sessions-heading" className="sr-only">
          {t('security.sessions.heading', { defaultValue: 'Active sessions' })}
        </h2>
        <SessionsList />
      </section>
    </div>
  );
}
