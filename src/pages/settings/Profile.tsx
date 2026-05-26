// /settings/profile page shell (T-PROF-AUG-03).
//
// PRD-10 §6.2 owns this route as the home for Nexvert-DB profile fields
// (first/last/display name, bio, timezone, avatar). The full RHF + Zod
// form lands in a follow-up epic alongside the `/api/me/profile` PATCH
// boundary (T-PROF-AUG-06). This shell exists today to:
//
//   1. Satisfy the UserMenu link (PRD-14 §6.2 — UserMenuItems already
//      ships a `<Link to="/settings/profile">` row, T-HDR-03). Without a
//      registered route the menu item 404s.
//   2. Anchor the **cross-link to `/settings/account?tab=identity`** —
//      the actual scope of T-PROF-AUG-03 per PRD-10 §6.2 "Linked
//      accounts section (link to Clerk's UserProfile widget at
//      /settings/account)". The card here is the canonical bridge from
//      Nexvert-DB profile surface → Clerk-identity surface.
//
// When the §6.2 form lands, it slots ABOVE the linked-accounts card —
// the card itself is the durable T-PROF-AUG-03 artifact and is keyed
// off `data-testid="profile-linked-accounts-card"` so future tests can
// assert the cross-link survives the form rewrite.
//
// Routing classification (matches /settings/account, PRD-10 §15.2):
//   - **Protected** (PRD-13 §6) — must be signed in. Wired in App.tsx.
//   - **NOT VerifiedEmailGated** — profile editing is open to unverified
//     users (PRD-10 Q-PROF-AUG-04 default + Q-PROF-AUG-03 reasoning).
//     The cross-link target also bypasses verification by design.

import { Link } from 'react-router-dom';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { Placeholder } from '@/pages/Placeholder';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { DangerZoneCard } from '@/components/settings/DangerZoneCard';

/** Deep-link target for the linked-accounts card. Centralised so future
 *  callers (header dropdown deep-links, support runbooks) can import the
 *  same constant rather than re-stringify the URL. */
export const ACCOUNT_IDENTITY_TAB_HREF =
  '/settings/account?tab=identity' as const;

export default function Profile() {
  return (
    <div className="max-w-4xl mx-auto py-10 px-4 sm:px-6 lg:px-8">
      <header className="mb-6">
        <h1 className="text-2xl md:text-3xl font-semibold tracking-tight">
          Profile
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Your public Nexvert identity — display name, bio, avatar, and
          timezone preferences.
        </p>
      </header>

      {/* Profile form slot (PRD-10 §6.2 — separate follow-up epic).
          Renders a Placeholder today so reviewers see the slot is
          intentional, not missing. When the form lands it replaces this
          block in-place; the linked-accounts card below is untouched. */}
      <section
        aria-labelledby="profile-form-heading"
        className="mb-8"
        data-testid="profile-form-slot"
      >
        <h2 id="profile-form-heading" className="sr-only">
          Profile details
        </h2>
        <Placeholder
          title="Profile details"
          description="Display name, bio, timezone, and avatar editor."
          upcomingIn="Phase 2a (PRD-10 §6.2 — RHF + Zod form)"
        />
      </section>

      {/* Linked accounts — T-PROF-AUG-03.
          ─────────────────────────────────
          Cross-link from this Nexvert-DB-owned page to the Clerk-identity
          surface at /settings/account. PRD-10 §6.2 lists this as a first-
          class section of the profile page: email, phone, password, MFA,
          and connected OAuth providers all live behind the Clerk widget,
          so the bridge needs to be prominent and clearly labeled.

          The deep-link uses `?tab=identity` to land users directly on the
          Clerk <UserProfile /> embed (Account.tsx default tab — the redirect
          would be transparent, but the explicit tab makes the URL
          copy-pasteable for support runbooks and for telemetry attribution). */}
      <Card data-testid="profile-linked-accounts-card">
        <CardHeader>
          <div className="flex items-start gap-3">
            <div className="rounded-md bg-muted p-2 text-muted-foreground">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="flex-1">
              <CardTitle>Linked accounts &amp; sign-in</CardTitle>
              <CardDescription className="mt-1">
                Manage your email addresses, password, two-factor
                authentication, active sessions, and connected OAuth
                providers (Google, GitHub, &hellip;).
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline">
            <Link to={ACCOUNT_IDENTITY_TAB_HREF}>
              Open account &amp; security
              <ArrowRight className="ml-1 h-4 w-4" aria-hidden="true" />
            </Link>
          </Button>
        </CardContent>
      </Card>

      {/* Danger zone — T-PROF-AUG-04 (PRD-10 §14.4).
          ─────────────────────────────────────────
          §14.4 explicitly mounts the "Delete this account" card on BOTH
          /settings/profile AND /settings/account. The component is shared
          so the copy + CTA stay byte-identical across surfaces. Slot is
          keyed off `profile-danger-zone-slot` (mirrors the account-side
          test id) for e2e selectors. */}
      <section
        aria-labelledby="profile-danger-zone-heading"
        className="mt-12 border-t border-border pt-8"
        data-testid="profile-danger-zone-slot"
      >
        <h2
          id="profile-danger-zone-heading"
          className="mb-4 text-sm font-semibold uppercase tracking-wide text-muted-foreground"
        >
          Danger zone
        </h2>
        <DangerZoneCard />
      </section>
    </div>
  );
}
