// App router (T-42).
//
// All routes declared here. Lazy-loaded wherever possible to keep the
// initial bundle small. Layouts and route guards from T-36 / T-40 wrap
// the protected tree.
//
// Public routes:   /, /login, /signup, /register, /verify-email,
//                  /forgot-password, /reset-password,
//                  /sso-callback, /privacy, /terms, /invites/:token
//                  (T-ORG-07 — invite landing must be public so signed-out
//                  invitees can hit the signup-then-accept path; PRD-16 §7.4),
//                  /tools, /tools/:category, /tools/:category/:slug
//                  (T-69 — public tool catalog; ui-architecture-prd §3.1)
// Protected:       /dashboard, /settings, /settings/profile,
//                  /settings/account, /settings/notifications,
//                  (T-400 portal slice — email preferences;
//                  PRD-17 §6) /settings/preferences (T-226 —
//                  appearance/language/sidebar; PRD-15 §6.1) /billing,
//                  /verify-email-required (T-AUTH-08 — landing for the
//                  VerifiedEmailGate redirect; auth-required, but it is
//                  itself NOT VerifiedEmailGated, by design)
//                  /settings/account (T-PROF-AUG-01 — Clerk-identity
//                  surface; auth-required but NOT VerifiedEmailGated per
//                  PRD-10 Q-PROF-AUG-03)
// VerifiedEmailGated (inside Protected): /settings/billing,
//                  /settings/account/delete, /orgs/create, /orgs/:slug,
//                  /orgs/:slug/dashboard, /orgs/:slug/members,
//                  /orgs/:slug/settings, /orgs/:slug/billing
//                  (T-ORG-07 — org-scoped surfaces; placeholders until Phase 4)
// 404:             /not-found (catch-all)
//
// Custom auth pages bring their own full-screen layout, so they do NOT
// wrap in AuthLayout.

import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { Layout, FullWidthLayout } from '@/components/layout/Layout';
import { SessionExpiryListener } from '@/components/SessionExpiryListener';
import { ActivityTracker } from '@/components/ActivityTracker';
import { CatalogPrefetcher } from '@/components/CatalogPrefetcher';
import { OnboardingGate } from '@/components/onboarding/OnboardingGate';
import { ProtectedRoute } from '@/routes/ProtectedRoute';
import { PERMISSIONS } from '@/lib/permissions';
import { PublicRoute } from '@/routes/PublicRoute';
import { VerifiedEmailGate } from '@/routes/VerifiedEmailGate';
import { Placeholder } from '@/pages/Placeholder';

const Login = lazy(() => import('@/pages/login'));
const Signup = lazy(() => import('@/pages/auth/Signup'));
// /register (AUTH-INIT-05) — Sitewarming-pattern sign-up gateway that
// hands off to /verify-email (AUTH-INIT-06) for the 6-digit OTP step.
// Coexists with /signup (in-place 2-step flow) until AUTH-INIT-14 chooses
// the canonical path. captureAttributionFromUrl runs on mount to persist
// first-touch UTM data into localStorage for /api/users/initialize.
const Register = lazy(() => import('@/pages/register'));
// /verify-email (AUTH-INIT-06) — 6-digit OTP entry that finishes the
// /register → email-code → /dashboard chain (signup_verification branch)
// AND the /forgot-password → email-code → /reset-password chain
// (password_reset branch). Reads `email`, `firstName`, `lastName`,
// `organizationName`, and `type` from search params; signup branch
// fires useInitializeUser() with first-touch attribution after
// setActive succeeds.
const VerifyEmail = lazy(() => import('@/pages/verify-email'));
const SSOCallback = lazy(() => import('@/pages/auth/SSOCallback'));
const VerifyUser = lazy(() => import('@/pages/auth/VerifyUser'));
const ForgotPassword = lazy(() => import('@/pages/auth/ForgotPassword'));
const ResetPassword = lazy(() => import('@/pages/auth/ResetPassword'));
const VerifyEmailRequired = lazy(() => import('@/pages/auth/VerifyEmailRequired'));
const SettingsAccount = lazy(() => import('@/pages/settings/Account'));
// /settings/security — consolidated access-control surface (T-132 / PRD-15 §8).
// Composes EmailVerification + PasswordChange + Mfa + Sessions. Closes the
// 404 from the avatar dropdown's "Sessions & security" link.
const SettingsSecurity = lazy(() => import('@/pages/settings/Security'));
const SettingsProfile = lazy(() => import('@/pages/settings/Profile'));
// /settings/notifications — portal slice of T-400 (PRD-17 §6). Wires the
// existing UserMenu link (currently gated by `SHOW_NOTIFICATIONS=false`)
// so the page exists at the route ahead of the backend rollout. When
// PRD-23 (in-app notifications) lands, this same route gains a tabbed
// layout — see header comment in the page itself.
const SettingsNotifications = lazy(() => import('@/pages/settings/notifications'));
// /settings/connections — third-party connections (Google Drive Phase 1 —
// Connect). Protected but NOT VerifiedEmailGated: connecting a Drive account
// does not require a verified email, matching /settings/account +
// /settings/notifications. The backend OAuth callback bounces the user back
// here with `?drive=connected`; the page surfaces a one-shot success toast.
const SettingsConnections = lazy(() => import('@/pages/settings/connections'));
// /settings/preferences — appearance/language/sidebar preferences page
// (T-226 — PRD-15 §6.1). Protected but NOT VerifiedEmailGated: matches the
// /settings/account + /settings/notifications posture so unverified users
// can still configure how the UI behaves. The page binds the existing
// preferencesStore (T-223) via a form-local pattern with a Save button
// (PRD-15 §6.4); the header ThemeSwitcher (T-225) commits directly, and
// changes from either surface propagate to the other within the same tab.
const SettingsPreferences = lazy(() => import('@/pages/settings/preferences'));
const NotFound = lazy(() => import('@/pages/NotFound'));
// /accept-invitation (AUTH-INIT-10) — public landing that drives the two-mode
// POST /api/invitations/accept endpoint. Reads (code, email) from the query
// string. Signed-out: pre-auth probe → register/login CTA preserving the
// invitation; signed-in: authenticated claim → success + dashboard CTA.
// MUST be public so an unauthenticated invitee can land here first.
const AcceptInvitation = lazy(() => import('@/pages/accept-invitation'));
// Public tool catalog (T-69; ui-architecture-prd §3.1 + §9). Anonymous-friendly,
// so these routes live OUTSIDE ProtectedRoute. Real runners land in Batch 04.
const ToolsCatalog = lazy(() => import('@/pages/tools'));
// /pricing — public plan catalog (PRD-07 billing phase 2a). Renders live plans
// from GET /api/billing/plans in INR/USD by geo. Anonymous-friendly.
const Pricing = lazy(() => import('@/pages/pricing'));
// /billing — protected account page: current plan, status, usage (PRD-07).
const Billing = lazy(() => import('@/pages/billing'));
// /privacy + /terms — legal docs from GET /api/legal/:kind (PRD-18). Public.
const LegalPage = lazy(() => import('@/pages/legal/LegalPage'));
const ToolsCategory = lazy(() => import('@/pages/tools/category'));
const ToolDetail = lazy(() => import('@/pages/tools/category/slug'));
// /tools/domains — Domain Valuation hub (4-tools program). A dedicated
// top-level route (not routed through the generic /tools/:category/:slug
// dispatcher) so it's reachable even before `domains.valuation` is seeded
// in the public catalog; also registered in SHIPPED_TOOL_PAGES so
// /tools/<category>/domain-valuation deep-links render the same hub once
// seeded. Registered BEFORE /tools/:category below — React Router ranks a
// static path over a dynamic `:category` segment regardless of declaration
// order, but keeping the more specific route first documents the intent.
// Public (anonymous-friendly, like every other /tools/* route): the page
// itself gates the search form behind sign-in — every /api/domains/* route
// requires a session server-side (routes/domains/shared.ts).
const DomainsHub = lazy(() => import('@/pages/tools/domains/DomainsHubPage'));
const SharePage = lazy(() => import('@/pages/share/SharePage'));
// /r/:slug — PUBLIC domain-valuation shared report viewer (portfolio or
// domain snapshot, minted via POST /api/domains/reports). Mirrors
// /s/:shortCode's posture: anonymous-readable, lives outside the protected
// tree because report links travel to recipients who aren't signed in.
const DomainReportPublic = lazy(() => import('@/pages/tools/domains/DomainReportPublicPage'));
// Drafts (T-130; PRD-08 §6.4). Protected — drafts require sign-in per
// PRD-08 §6.1. Not VerifiedEmailGated; viewing your own working state
// should not require a verified email.
const Drafts = lazy(() => import('@/pages/drafts'));
// Favorites (T-247; PRD-14 §5.4). Protected — favorites require sign-in.
// Not VerifiedEmailGated; mirrors the /drafts contract.
const Favorites = lazy(() => import('@/pages/favorites'));
// Run history (T-131; PRD-08 §6.6). Protected — runs are user-private.
// Not VerifiedEmailGated; mirrors the /drafts contract.
const History = lazy(() => import('@/pages/history'));
// Dashboard (T-248; PRD-14 §5.5). Protected — signed-in landing.
// Four widgets: favorites preview, recent, trending, quick actions.
const Dashboard = lazy(() => import('@/pages/dashboard'));
const AdminFinance = lazy(() => import('@/pages/admin/finance'));
const AdminActivity = lazy(() => import('@/pages/admin/activity'));
const AdminSessions = lazy(() => import('@/pages/admin/sessions'));
// /media-lab — server-side video/audio conversion via the standalone Node media
// platform (node-processor-app). Protected (uploads + jobs are user-scoped); the
// node API verifies the same Clerk JWT the portal issues.
const MediaLab = lazy(() => import('@/pages/media-lab'));
// Reports (T-259; PRD-16 §10.3). Protected — own reports list.
// Paginated, filterable by status + kind.
const Reports = lazy(() => import('@/pages/reports'));
// My shares (SHARE-LINK hardening). Protected — owner-only management of the
// share links the signed-in user created (list + copy + revoke). NOT
// VerifiedEmailGated; mirrors the /reports + /history + /drafts posture.
const MyShares = lazy(() => import('@/pages/shares'));
// /chat — Team-plan real-time chat (T-154). Protected; additionally Team-plan
// gated INSIDE the page (useChatGate): non-Team users + a 404 on
// GET /api/chat/rooms render <Navigate to="/not-found"> — existence-hiding per
// the T-156 backend contract (404, never a 403 upgrade wall). The nav link only
// shows for Team users, so this route is normally reached only by them.
const Chat = lazy(() => import('@/pages/chat'));
// /blog + /blog/:slug — PUBLIC blog SPA routes (blog platform Track C).
// Chrome-free: like /accept-invitation, they bring their own minimal masthead
// and are NOT wrapped in Layout — a published post should read as an
// editorial page, not the tool console. Anonymous-friendly (public JSON from
// GET /api/blog/public*); unknown slugs navigate to /not-found.
const BlogIndex = lazy(() => import('@/pages/blog/BlogIndexPage'));
const BlogPublic = lazy(() => import('@/pages/blog/BlogPublicPage'));
// /blog/tag/:slug — public tag hub (Pillar 2). Must be registered BEFORE
// /blog/:slug so "tag" is not swallowed as a post slug.
const BlogTagHub = lazy(() => import('@/pages/blog/BlogTagHubPage'));
// /blog/author/:username — public author page (Pillar 2). Registered BEFORE
// /blog/:slug so "author" is not swallowed as a post slug.
const BlogAuthor = lazy(() => import('@/pages/blog/BlogAuthorPage'));
// /tools/ai/ai-blog-writer/posts — the author's "My posts" list (protected).
const MyBlogPosts = lazy(() => import('@/pages/tools/ai/blog-writer/MyBlogPostsPage'));
// /notifications — full in-app notifications inbox (PRD-23 §3). Protected
// (notifications are user-private) but NOT VerifiedEmailGated; mirrors the
// /reports posture. The header bell's "View all" links here.
const Notifications = lazy(() => import('@/pages/notifications'));

function PageSpinner() {
  return (
    <div className="min-h-[40vh] flex items-center justify-center">
      <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden="true" />
    </div>
  );
}

function S({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<PageSpinner />}>{children}</Suspense>;
}

function App() {
  return (
    <>
      {/* T-AUTH-09: subscribe once to `session.expired` events fired by lib/api.ts.
          Lives outside <Routes> so the subscription survives route changes. */}
      <SessionExpiryListener />
      {/* LOG-01: activity tracker — wires the auth token + logs page views. Renders nothing. */}
      <ActivityTracker />
      {/* T-68: prefetch the public tool catalog on app mount so the sidebar has
          data on first paint of any route (sidebar-navigation-prd.md v2 §12.1). */}
      <CatalogPrefetcher />
      {/* T-407: post-signup onboarding wizard. Mounted once here (inside the
          router so its CTA can navigate) — it self-gates on
          GET /api/me/onboarding and only renders for signed-in users whose
          onboarding is incomplete. Lives outside <Routes> so it overlays
          whatever protected route the user lands on after signup/login. */}
      <OnboardingGate />
      <Routes>
      {/* Root → dashboard. Signed-in users land on the dashboard directly;
          anonymous visitors are bounced to /login by ProtectedRoute (which
          /dashboard sits under), preserving the deep-link back. */}
      <Route element={<Navigate to="/dashboard" replace />} path="/" />

      {/* Public auth */}
      <Route element={<PublicRoute />}>
        <Route element={<S><Login /></S>} path="/login" />
        <Route element={<S><Signup /></S>} path="/signup" />
        <Route element={<S><Register /></S>} path="/register" />
        <Route element={<S><VerifyEmail /></S>} path="/verify-email" />
        <Route element={<S><ForgotPassword /></S>} path="/forgot-password" />
        <Route element={<S><ResetPassword /></S>} path="/reset-password" />
        <Route element={<S><SSOCallback /></S>} path="/sso-callback" />
        {/* Post-OAuth landing (AUTH-INIT-08) — verifies the Clerk session,
            probes /api/users/check-user-status, calls /api/users/initialize
            with Google-provided data when needed, then bounces to /dashboard
            (or the preserved deep-link). */}
        <Route element={<S><VerifyUser /></S>} path="/verify-user" />
      </Route>

      {/* Public static */}
      <Route element={<FullWidthLayout><S><LegalPage kind="privacy" /></S></FullWidthLayout>} path="/privacy" />
      <Route element={<FullWidthLayout><S><LegalPage kind="terms" /></S></FullWidthLayout>} path="/terms" />

      {/* Accept-invitation landing (AUTH-INIT-10): public so a signed-out
          invitee can land here, get probed, and be routed into the
          register/login-then-claim path. The page brings its own full-screen
          layout (Logo + Card), so it is NOT wrapped in a Layout — matching the
          other standalone auth pages. */}
      <Route element={<S><AcceptInvitation /></S>} path="/accept-invitation" />

      {/* Public blog (Track C §5): chrome-free editorial routes, OUTSIDE
          Layout (mirrors the /accept-invitation no-Layout pattern). Public so
          shared post URLs work signed-out. */}
      <Route element={<S><BlogIndex /></S>} path="/blog" />
      <Route element={<S><BlogTagHub /></S>} path="/blog/tag/:slug" />
      <Route element={<S><BlogAuthor /></S>} path="/blog/author/:username" />
      <Route element={<S><BlogPublic /></S>} path="/blog/:slug" />

      {/* Invite acceptance landing (PRD-16 §7.4–§7.6 — T-ORG-22):
          MUST be public so an unauthenticated invitee can land here and
          be routed into the signup-then-accept / login-then-accept /
          accept-directly paths. Phase 4 swaps the placeholder for the
          real flow component. */}
      <Route
        element={
          <FullWidthLayout>
            <Placeholder
              title="Accept invitation"
              description="Join an organization on Fyxel."
              upcomingIn="Phase 4 (PRD-16 — T-ORG-22)"
            />
          </FullWidthLayout>
        }
        path="/invites/:token"
      />

      {/* Public tool catalog (T-69; ui-architecture-prd §3.1 + §9).
          Anonymous-friendly — these routes deliberately live OUTSIDE the
          ProtectedRoute tree so signed-out visitors can browse the catalog.
          Runner UI itself (Batch 04) will gate per-tool actions inside the
          page based on `plan_gate` / auth state. */}
      <Route
        element={
          <Layout>
            <S>
              <ToolsCatalog />
            </S>
          </Layout>
        }
        path="/tools"
      />
      <Route
        element={
          <Layout>
            <S>
              <Pricing />
            </S>
          </Layout>
        }
        path="/pricing"
      />
      {/* Domain Valuation hub — MUST be registered before /tools/:category
          (see the DomainsHub lazy-import comment above). */}
      <Route
        element={
          <Layout>
            <S>
              <DomainsHub />
            </S>
          </Layout>
        }
        path="/tools/domains"
      />
      <Route
        element={
          <Layout>
            <S>
              <ToolsCategory />
            </S>
          </Layout>
        }
        path="/tools/:category"
      />
      <Route
        element={
          <Layout>
            <S>
              <ToolDetail />
            </S>
          </Layout>
        }
        path="/tools/:category/:slug"
      />

      {/* Public share viewer (SHARING-01) — `/s/:shortCode` resolves an
          anonymous-readable share snapshot. Lives outside the protected
          tree because share URLs travel to recipients who aren't signed in. */}
      <Route
        element={
          <Layout>
            <S>
              <SharePage />
            </S>
          </Layout>
        }
        path="/s/:shortCode"
      />

      {/* Public domain-valuation shared report viewer — see the
          DomainReportPublic lazy-import comment above. */}
      <Route
        element={
          <Layout>
            <S>
              <DomainReportPublic />
            </S>
          </Layout>
        }
        path="/r/:slug"
      />

      {/* Protected tree */}
      <Route element={<ProtectedRoute />}>
        <Route
          element={
            <Layout>
              <S>
                <Dashboard />
              </S>
            </Layout>
          }
          path="/dashboard"
        />
        {/* Admin-only financial dashboard — gated by ADMIN_ACCESS (super_admin bypasses). Every finance
            API also requires ADMIN_ACCESS and the sidebar link is ADMIN_ACCESS-gated, so keeping the
            route in lockstep avoids a BILLING_VIEW-only user landing on an all-403 dashboard. */}
        <Route element={<ProtectedRoute requires={PERMISSIONS.ADMIN_ACCESS} />}>
          <Route
            element={
              <Layout>
                <S>
                  <AdminFinance />
                </S>
              </Layout>
            }
            path="/admin/finance"
          />
        </Route>
        {/* Admin activity-log viewer — gated by ADMIN_ACCESS (super_admin bypasses). */}
        <Route element={<ProtectedRoute requires={PERMISSIONS.ADMIN_ACCESS} />}>
          <Route
            element={
              <Layout>
                <S>
                  <AdminActivity />
                </S>
              </Layout>
            }
            path="/admin/activity"
          />
          <Route
            element={
              <Layout>
                <S>
                  <AdminSessions />
                </S>
              </Layout>
            }
            path="/admin/sessions"
          />
        </Route>
        <Route
          element={
            <Layout>
              <S>
                <MediaLab />
              </S>
            </Layout>
          }
          path="/media-lab"
        />
        <Route
          element={
            <Layout>
              <Placeholder title="Settings" description="Account + preferences." upcomingIn="Phase 4" />
            </Layout>
          }
          path="/settings"
        />
        {/* /drafts — user's saved tool drafts (T-130; PRD-08 §6.4).
            Protected (drafts require sign-in per PRD-08 §6.1) but NOT
            VerifiedEmailGated. Share-link generation/revoke endpoints
            land with SHARING-01 (phase-2c universal share-link primitive);
            the UI surfaces the read-only state today. */}
        <Route
          element={
            <Layout>
              <S>
                <Drafts />
              </S>
            </Layout>
          }
          path="/drafts"
        />
        {/* /favorites — user's starred tools (T-247; PRD-14 §5.4).
            Protected (favorites require sign-in per PRD-14 §5.1) but NOT
            VerifiedEmailGated. Card grid + category filter + FavoriteButton
            inline; depends on backend /api/users/me/favorites (T-242). */}
        <Route
          element={
            <Layout>
              <S>
                <Favorites />
              </S>
            </Layout>
          }
          path="/favorites"
        />
        {/* /reports — full paginated own-reports list (T-259; PRD-16 §10.3).
            Protected (reports are user-private) but NOT VerifiedEmailGated;
            matches /favorites + /history + /drafts posture. Backed by
            GET /api/me/reports (mounted under meApp). */}
        <Route
          element={
            <Layout>
              <S>
                <Reports />
              </S>
            </Layout>
          }
          path="/reports"
        />
        {/* /notifications — full in-app notifications inbox (PRD-23 §3).
            Protected (user-private) but NOT VerifiedEmailGated; matches the
            /reports + /favorites posture. Backed by GET /api/me/notifications
            (+ read/read-all/dismiss) with the NotificationsProvider feature-
            detect degrading the page to its empty state until the backend
            slice ships. */}
        <Route
          element={
            <Layout>
              <S>
                <Notifications />
              </S>
            </Layout>
          }
          path="/notifications"
        />
        {/* /shares — owner "My shares" management list (SHARE-LINK hardening).
            Protected (shares are owner-private) but NOT VerifiedEmailGated;
            matches /reports + /favorites + /history + /drafts posture. Backed
            by GET /api/me/shares + POST /api/shares/:code/revoke. */}
        <Route
          element={
            <Layout>
              <S>
                <MyShares />
              </S>
            </Layout>
          }
          path="/shares"
        />
        {/* /chat + /chat/:roomId — Team-plan real-time chat (T-154).
            Protected (chat is org-private). Team-plan gating happens INSIDE the
            page: non-Team users (or a 404 from GET /api/chat/rooms) are sent to
            /not-found — the existence-hiding T-156 contract, NOT an upgrade
            wall. The sidebar only renders the Chat link for Team users. */}
        <Route
          element={
            <Layout>
              <S>
                <Chat />
              </S>
            </Layout>
          }
          path="/chat"
        />
        <Route
          element={
            <Layout>
              <S>
                <Chat />
              </S>
            </Layout>
          }
          path="/chat/:roomId"
        />
        {/* /history — full paginated run history across all tools (T-131;
            PRD-08 §6.6). Protected (runs are user-private) but NOT
            VerifiedEmailGated. Re-run is a route deep-link
            (`/tools/:category/:slug?fromRun=…`); output download requires
            a presigned-URL surface that lands when the runner SDK ships
            (Batch 04 / PRD-12). */}
        <Route
          element={
            <Layout>
              <S>
                <History />
              </S>
            </Layout>
          }
          path="/history"
        />
        {/* /tools/ai/ai-blog-writer/posts — the author's "My posts" list
            (blog perfection batch). Protected (own posts are user-private) but
            NOT VerifiedEmailGated; mirrors /reports + /drafts posture. Registered
            with a full static path so it out-ranks /tools/:category/:slug. */}
        <Route
          element={
            <Layout>
              <S>
                <MyBlogPosts />
              </S>
            </Layout>
          }
          path="/tools/ai/ai-blog-writer/posts"
        />
        {/* /settings/profile — Fyxel-DB profile fields shell (T-PROF-AUG-03;
            PRD-10 §6.2). Protected but NOT VerifiedEmailGated — profile editing
            stays available for unverified users (PRD-10 Q-PROF-AUG-04 default).
            The full RHF + Zod form lands in a follow-up epic; today's shell
            anchors the cross-link card to /settings/account?tab=identity. */}
        <Route
          element={
            <Layout>
              <S>
                <SettingsProfile />
              </S>
            </Layout>
          }
          path="/settings/profile"
        />
        {/* /settings/account — Clerk-identity surface (T-PROF-AUG-01; PRD-10 §15).
            Protected but NOT VerifiedEmailGated: this IS where users go to verify
            their email (PRD-10 Q-PROF-AUG-03). Sensitive flows (password / MFA)
            apply their own freshness gate inside the Security tab per PRD-15 §11. */}
        <Route
          element={
            <Layout>
              <S>
                <SettingsAccount />
              </S>
            </Layout>
          }
          path="/settings/account"
        />
        {/* /settings/security — consolidated security landing (T-132 / PRD-15 §8).
            Active sessions + revoke + change password + MFA + email verification
            in one page. Protected (every section needs sign-in) but NOT
            VerifiedEmailGated — the EmailVerificationSection IS the gate-fix
            UI, so the page must be reachable when email is unverified. */}
        <Route
          element={
            <Layout>
              <S>
                <SettingsSecurity />
              </S>
            </Layout>
          }
          path="/settings/security"
        />
        {/* /settings/notifications — email preferences (T-400 portal slice;
            PRD-17 §6). Protected but NOT VerifiedEmailGated: managing email
            preferences (esp. category-level opt-outs) must remain reachable
            for unverified users — same posture as /settings/account, since a
            user who can't verify their email also can't be locked out of
            adjusting which emails Fyxel sends them. The UserMenu link
            stays gated by `SHOW_NOTIFICATIONS = false` until the backend
            half of T-400 ships; users can still reach the page by typing
            the URL or following a deep-link from an email footer. */}
        <Route
          element={
            <Layout>
              <S>
                <SettingsNotifications />
              </S>
            </Layout>
          }
          path="/settings/notifications"
        />
        {/* /settings/connections — third-party connections (Google Drive
            Phase 1 — Connect). Protected but NOT VerifiedEmailGated: matches
            the /settings/account + /settings/notifications posture — linking a
            Drive account must not require a verified email. The OAuth callback
            returns the user here with `?drive=connected`. */}
        <Route
          element={
            <Layout>
              <S>
                <SettingsConnections />
              </S>
            </Layout>
          }
          path="/settings/connections"
        />
        {/* /settings/preferences — appearance/language/sidebar (T-226;
            PRD-15 §6.1). Protected but NOT VerifiedEmailGated: matches
            /settings/account + /settings/notifications. The page form
            commits to preferencesStore on Save; cross-tab + DOM apply +
            i18next sync are handled by the store middleware (T-223 /
            T-225). Cross-device sync via /api/me lands with T-222. */}
        <Route
          element={
            <Layout>
              <S>
                <SettingsPreferences />
              </S>
            </Layout>
          }
          path="/settings/preferences"
        />
        <Route
          element={
            <Layout>
              <S>
                <Billing />
              </S>
            </Layout>
          }
          path="/billing"
        />

        {/* Email-verify landing (T-AUTH-08; PRD-13 §6.2):
            Auth-required but intentionally NOT wrapped in VerifiedEmailGate —
            this IS the destination the gate redirects unverified users to.
            Brings its own full-screen layout (no Layout wrapper). */}
        <Route element={<S><VerifyEmailRequired /></S>} path="/verify-email-required" />

        {/* VerifiedEmailGated tree (T-AUTH-05; PRD-13 §6.2):
            /settings/billing, /settings/account/delete, /orgs/*.
            Routes are Phase 4 placeholders; the gate is wired now so
            future fillers inherit the email-verified contract. */}
        <Route element={<VerifiedEmailGate />}>
          {/* /settings/billing renders the same real billing page as /billing
              (the UserMenu links here; the sidebar + plan badge link to /billing).
              VerifiedEmailGated, so it requires a verified email. */}
          <Route
            element={
              <Layout>
                <S>
                  <Billing />
                </S>
              </Layout>
            }
            path="/settings/billing"
          />
          {/* /settings/account/delete — deep-link redirect; the self-serve
              deletion dialog lives in DangerZoneCard on /settings/account
              (and /settings/profile) so a dedicated page is unnecessary.
              Redirect preserves the URL contract without a dead placeholder. */}
          <Route
            element={<Navigate to="/settings/account" replace />}
            path="/settings/account/delete"
          />
          <Route
            element={
              <Layout>
                <Placeholder
                  title="Create organization"
                  description="Spin up a new org workspace."
                  upcomingIn="Phase 4 (PRD-16 — Organizations)"
                />
              </Layout>
            }
            path="/orgs/create"
          />
          <Route
            element={
              <Layout>
                <Placeholder
                  title="Organization"
                  description="Org workspace home."
                  upcomingIn="Phase 4 (PRD-16 — Organizations)"
                />
              </Layout>
            }
            path="/orgs/:slug"
          />
          <Route
            element={
              <Layout>
                <Placeholder
                  title="Org dashboard"
                  description="Org-scoped activity overview."
                  upcomingIn="Phase 4 (PRD-16 — Organizations)"
                />
              </Layout>
            }
            path="/orgs/:slug/dashboard"
          />
          <Route
            element={
              <Layout>
                <Placeholder
                  title="Org members"
                  description="Invite, remove, and change roles for org members."
                  upcomingIn="Phase 4 (PRD-16 — T-ORG-21)"
                />
              </Layout>
            }
            path="/orgs/:slug/members"
          />
          <Route
            element={
              <Layout>
                <Placeholder
                  title="Org settings"
                  description="Rename, transfer ownership, and delete the organization."
                  upcomingIn="Phase 4 (PRD-16 — T-ORG-24)"
                />
              </Layout>
            }
            path="/orgs/:slug/settings"
          />
          <Route
            element={
              <Layout>
                <Placeholder
                  title="Org billing"
                  description="Org-scoped plan, invoices, and payment methods."
                  upcomingIn="Phase 4 (PRD-16 + PRD-07 — Stripe org billing)"
                />
              </Layout>
            }
            path="/orgs/:slug/billing"
          />
        </Route>
      </Route>

      {/* 404 catch-all */}
      <Route element={<S><NotFound /></S>} path="/not-found" />
      <Route element={<Navigate to="/not-found" replace />} path="*" />
      </Routes>
    </>
  );
}

export default App;
