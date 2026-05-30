// /settings/account page shell (T-PROF-AUG-01).
//
// Clerk-identity surface for the Nexvert app. Per PRD-10 §15.1 the page
// is built around 5 tabs:
//   1. Identity            (default)  — hosts Clerk <UserProfile />  (T-PROF-AUG-02)
//   2. Security            — change password / 2FA / recent activity  (PRD-15 §6)
//   3. Sessions & devices  — active sessions + revoke                 (PRD-15 §8)
//   4. Connected accounts  — OAuth providers (Clerk-managed)
//   5. Workspaces          — org memberships + invites                (PRD-16 §6.2)
//
// Each tab body is a `<Placeholder>` until the dedicated fillers land —
// this epic intentionally ships the SHELL only so subsequent epics can
// drop content in without re-laying out the page or re-routing.
//
// Tab state is mirrored to `?tab=identity|security|sessions|connected|workspaces`
// using react-router's `useSearchParams` (the rest of the app uses the same
// helper — nuqs is not in the dep tree). Unknown / missing values fall back
// to `identity` and the URL is normalised with `replace: true` so the
// browser history isn't polluted by the redirect.
//
// Routing classification:
//   - **Protected** (PRD-13 §6) — must be signed in.
//   - **NOT VerifiedEmailGated** (per PRD-10 Q-PROF-AUG-03): verifying email
//     is one of the things users come HERE to do; gating it would create a
//     loop. Sensitive flows (password change / MFA) get their own freshness
//     gate inside the Security tab (PRD-15 §11), not at the route boundary.
//
// Danger zone is mounted below the tabs (T-PROF-AUG-04 — the §14.4
// "Delete this account" card with email-support CTA). The card lives in
// `<DangerZoneCard />` so the same component renders on /settings/profile
// (PRD-10 §14.4 explicitly lists both surfaces). The wrapping <section>
// retains the original `data-testid="account-danger-zone-slot"` so tests
// can locate the page slot even if the inner card is restyled.

import { useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { UserProfile } from '@clerk/clerk-react';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/ui/tabs';
import { Placeholder } from '@/pages/Placeholder';
import { clerkAppearance } from '@/lib/clerk-appearance';
import { DangerZoneCard } from '@/components/settings/DangerZoneCard';
import { EmailVerificationSection } from '@/components/settings/EmailVerificationSection';
import { MfaSection } from '@/components/settings/MfaSection';
import { PasswordChangeForm } from '@/components/settings/PasswordChangeForm';
import { SessionsList } from '@/components/settings/SessionsList';

/** Allowed `?tab=` values. Source of truth for cross-link callers too. */
const ACCOUNT_TABS = [
  'identity',
  'security',
  'sessions',
  'connected',
  'workspaces',
] as const;
type AccountTab = (typeof ACCOUNT_TABS)[number];
const DEFAULT_TAB: AccountTab = 'identity';

function isAccountTab(value: string | null): value is AccountTab {
  return value !== null && (ACCOUNT_TABS as readonly string[]).includes(value);
}

export default function Account() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const activeTab: AccountTab = useMemo(
    () => (isAccountTab(rawTab) ? rawTab : DEFAULT_TAB),
    [rawTab],
  );

  // Normalise unknown / missing `?tab=` to the default — keeps deep-links
  // copy-pasteable and prevents the Tabs primitive from "no active tab"
  // flashes on first paint when the URL is bare `/settings/account`.
  useEffect(() => {
    if (rawTab === null || isAccountTab(rawTab)) return;
    const next = new URLSearchParams(searchParams);
    next.set('tab', DEFAULT_TAB);
    setSearchParams(next, { replace: true });
  }, [rawTab, searchParams, setSearchParams]);

  const handleTabChange = (value: string) => {
    if (!isAccountTab(value)) return;
    const next = new URLSearchParams(searchParams);
    next.set('tab', value);
    // History push (NOT replace) so the back button walks tab history —
    // matches the §15.1 deep-link contract used by PRD-14's header menu.
    setSearchParams(next);
  };

  return (
    <div className="max-w-4xl mx-auto py-10 px-4 sm:px-6 lg:px-8">
      <header className="mb-6">
        <h1 className="text-2xl md:text-3xl font-semibold tracking-tight">
          Account &amp; security
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage your identity, sign-in methods, sessions, connected accounts,
          and workspaces.
        </p>
      </header>

      <Tabs
        value={activeTab}
        onValueChange={handleTabChange}
        className="w-full"
      >
        {/* `flex-wrap` + `h-auto` lets the 5-tab strip wrap on narrow
            viewports without horizontal scroll. The shadcn default is
            fixed-height single-row which clips at ~360 px. */}
        <TabsList className="flex flex-wrap h-auto justify-start gap-1">
          <TabsTrigger value="identity">Identity</TabsTrigger>
          <TabsTrigger value="security">Security</TabsTrigger>
          <TabsTrigger value="sessions">Sessions &amp; devices</TabsTrigger>
          <TabsTrigger value="connected">Connected accounts</TabsTrigger>
          <TabsTrigger value="workspaces">Workspaces</TabsTrigger>
        </TabsList>

        <TabsContent value="identity">
          {/*
            Clerk hosted-widget bridge (T-PROF-AUG-02 / PRD-10 §15.3).
            ─────────────────────────────────────────────────────────
            `routing="virtual"` keeps Clerk's internal navigation INSIDE
            the widget — no URL pushes, no React Router collisions. We
            already own the `/settings/account` URL surface; Clerk only
            owns the sub-page state (email-add, phone-verify, etc.).

            Theme tokens come from `@/lib/clerk-appearance`, which maps
            Clerk's `variables` slots to tweakcn `var(--…)` references.
            That means mode toggle (light/dark) AND theme switching both
            re-paint the widget automatically — no React subscription.

            We do NOT pass `appearance.baseTheme` (the `@clerk/themes`
            package isn't installed and would duplicate our token system).
            The `variables` + `elements` pair is enough to match chrome.
          */}
          <div className="rounded-lg border border-border bg-card p-1 sm:p-2">
            <UserProfile
              routing="virtual"
              appearance={clerkAppearance}
            />
          </div>
        </TabsContent>

        <TabsContent value="security">
          {/* Security tab body (PRD-15 §7.1) — composed of independent
              section cards so each can be owned by its own epic without
              re-laying out the page:
                · Password section          → T-SEC-08  (mounted below)
                · Email verification        → T-SEC-09  (mounted below)
                · MFA section               → T-SEC-10  (mounted below)
              Mount order matches the user mental model: password (most
              fundamental credential) → email verification (proof of
              identity) → MFA (additional factor). Sessions lives in its
              OWN tab (#sessions) per the existing page shell — see
              T-SEC-07. The aria-labelledby + section chrome lives here
              (page shell pattern from T-SEC-07) so component files stay
              embeddable elsewhere. */}
          <section
            aria-labelledby="account-security-heading"
            data-testid="account-security-slot"
            className="space-y-4"
          >
            <div>
              <h2
                id="account-security-heading"
                className="text-lg font-semibold text-foreground"
              >
                Security
              </h2>
              <p className="text-sm text-muted-foreground">
                Manage how you sign in and verify your identity.
              </p>
            </div>
            <PasswordChangeForm />
            <EmailVerificationSection />
            <MfaSection />
          </section>
        </TabsContent>

        <TabsContent value="sessions">
          {/* SessionsList (T-SEC-07 / PRD-15 §8.4). Owns its own data
              fetch via useSessions; the tab body simply mounts it. The
              `data-testid="account-sessions-slot"` wrapper preserves the
              slot selector for any e2e tests that latch onto the tab
              body without reaching into the component internals. */}
          <section
            aria-labelledby="account-sessions-heading"
            data-testid="account-sessions-slot"
            className="space-y-4"
          >
            <div>
              <h2
                id="account-sessions-heading"
                className="text-lg font-semibold text-foreground"
              >
                Active sessions
              </h2>
              <p className="text-sm text-muted-foreground">
                Devices and browsers currently signed into your account.
                Revoke any you don't recognise.
              </p>
            </div>
            <SessionsList />
          </section>
        </TabsContent>

        <TabsContent value="connected">
          <Placeholder
            title="Connected accounts"
            description="Link or unlink Google, GitHub, and other OAuth providers."
            upcomingIn="Phase 2a (PRD-10 §15.1 — Clerk-managed)"
          />
        </TabsContent>

        <TabsContent value="workspaces">
          <Placeholder
            title="Workspaces"
            description="Switch active workspace, manage memberships, and respond to invitations."
            upcomingIn="Phase 4 (PRD-16 §6.2 — Organizations)"
          />
        </TabsContent>
      </Tabs>

      {/* Danger zone (PRD-10 §14.4 / §15.1) — visible across all tabs.
          The "always visible below tabs" contract is satisfied by mounting
          the section OUTSIDE <Tabs>. The card itself lives in a shared
          component so /settings/profile and /settings/account render the
          same copy + CTA (§14.4 explicitly lists both surfaces). */}
      <section
        aria-labelledby="account-danger-zone-heading"
        className="mt-12 border-t border-border pt-8"
        data-testid="account-danger-zone-slot"
      >
        <h2
          id="account-danger-zone-heading"
          className="mb-4 text-sm font-semibold uppercase tracking-wide text-muted-foreground"
        >
          Danger zone
        </h2>
        <DangerZoneCard />
      </section>
    </div>
  );
}
