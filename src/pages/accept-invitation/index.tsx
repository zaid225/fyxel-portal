// Accept-invitation landing page (AUTH-INIT-10).
//
// Single public page that drives the two-mode POST /api/invitations/accept
// endpoint. Replaces the Phase-4 placeholder; scoped to JUST the accept flow
// (no org switcher / member list / settings — those are Phase-4-deferred per
// nexvert-backend/CLAUDE.md "Org/team model").
//
// Params (query string): the backend keys invitations on (code, email), so we
// read them from the URL. We accept BOTH `code` and `invitation_code` for the
// code half (different invite-email generators may use either), plus `email`.
//
// State machine
// ─────────────
//   1. Missing params           → render the "incomplete link" error surface.
//   2. Signed OUT + params       → pre-auth PROBE. On success the backend says
//      `next: 'register' | 'login'`. We show an "invited to <org>" card with a
//      CTA into the matching Clerk flow, preserving the full invitation URL via
//      `location.state.from` so the user returns here authenticated to claim.
//   3. Signed IN + params        → AUTHENTICATED CLAIM directly. On joined:true
//      show success + a dashboard CTA. A 403 (session email ≠ invitation email)
//      renders the "wrong account" surface with a sign-out affordance.
//   4. Errors (404/409/410/403)  → precise per-status copy via resolveInvitationError.
//
// Layout: self-contained full-screen (Logo + centered Card), matching the
// other standalone auth pages (Login / VerifyEmailRequired) rather than the
// app shell — an invitee may not be signed in, so no sidebar/header chrome.

import { useEffect, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth, useUser, useClerk } from '@clerk/clerk-react';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  LogIn,
  LogOut,
  Mail,
  UserPlus,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Logo } from '@/components/layout/Logo';
import {
  resolveInvitationError,
  useClaimInvitation,
  useInvitationProbe,
  type InvitationErrorKind,
  type InvitationParams,
} from '@/features/invitations/useAcceptInvitation';

/** Read the invitation params from the query string, accepting both code aliases. */
function readParams(search: URLSearchParams): InvitationParams | null {
  const code = search.get('code') ?? search.get('invitation_code');
  const email = search.get('email');
  if (!code || !email) return null;
  return { invitationCode: code, email };
}

/** Shell: Logo + a single centered card. Keeps every state visually consistent. */
function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-4 sm:px-6 py-8 sm:py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="flex justify-center">
          <Logo size="md" />
        </div>
        <Card className="shadow-lg">{children}</Card>
      </div>
    </div>
  );
}

export default function AcceptInvitation() {
  const { t } = useTranslation('invitations');
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { isLoaded: authLoaded, isSignedIn } = useAuth();
  const { user } = useUser();
  const { signOut } = useClerk();

  const params = useMemo(() => readParams(searchParams), [searchParams]);

  // Pre-auth probe runs only when signed out + params present. Once Clerk
  // confirms a session, we skip the probe and go straight to the claim.
  const probeEnabled = authLoaded && !isSignedIn;
  const probe = useInvitationProbe(params, probeEnabled);

  const claim = useClaimInvitation();

  // Authenticated claim: fire once, when signed in with params. Guarded by a
  // ref so React 19 StrictMode's double-invoke + re-renders don't double-claim
  // (the backend is idempotent, but a single request keeps the UI honest).
  const claimedRef = useRef(false);
  useEffect(() => {
    if (!authLoaded || !isSignedIn || !params || claimedRef.current) return;
    claimedRef.current = true;
    claim.mutate(params);
  }, [authLoaded, isSignedIn, params, claim]);

  // ── 1. Missing / malformed link ──────────────────────────────────────────
  if (!params) {
    return (
      <Shell>
        <ErrorBody
          kind="missing"
          title={t('errors.missing_params_title')}
          body={t('errors.missing_params_body')}
        />
      </Shell>
    );
  }

  // ── Boot: wait for Clerk to resolve before deciding probe vs claim ─────────
  if (!authLoaded) {
    return (
      <Shell>
        <LoadingBody title={t('accept.loading_title')} subtitle={t('accept.loading_subtitle')} />
      </Shell>
    );
  }

  const buildReturnPath = () =>
    `/accept-invitation?${searchParams.toString()}`;

  const handleSignOut = async () => {
    await signOut();
    // Re-land on this page signed-out so the probe shows the register/login CTA.
    navigate(buildReturnPath(), { replace: true });
  };

  // ── 3. Signed-in claim path ────────────────────────────────────────────────
  if (isSignedIn) {
    if (claim.isPending || claim.isIdle) {
      return (
        <Shell>
          <LoadingBody title={t('accept.claiming_title')} subtitle={t('accept.claiming_subtitle')} />
        </Shell>
      );
    }

    if (claim.isError) {
      const kind = resolveInvitationError(claim.error);
      if (kind === 'forbidden') {
        return (
          <Shell>
            <CardHeader className="text-center px-4 sm:px-6">
              <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10">
                <AlertCircle className="h-6 w-6 text-destructive" aria-hidden="true" />
              </div>
              <CardTitle className="text-xl font-semibold">{t('errors.forbidden_title')}</CardTitle>
              <CardDescription className="text-sm mt-2">
                {t('errors.forbidden_body')}
              </CardDescription>
            </CardHeader>
            <CardContent className="px-4 sm:px-6 pb-6 space-y-3">
              {user?.primaryEmailAddress?.emailAddress && (
                <p className="text-center text-xs text-muted-foreground">
                  {t('accept.wrong_account', {
                    email: user.primaryEmailAddress.emailAddress,
                  })}
                </p>
              )}
              <Button type="button" variant="outline" className="w-full h-11" onClick={handleSignOut}>
                <LogOut className="mr-2 h-4 w-4" aria-hidden="true" />
                {t('accept.switch_account')}
              </Button>
            </CardContent>
          </Shell>
        );
      }
      return (
        <Shell>
          <ClaimErrorBody
            kind={kind}
            onRetry={() => {
              claimedRef.current = true;
              claim.reset();
              claim.mutate(params);
            }}
          />
        </Shell>
      );
    }

    if (claim.isSuccess) {
      // The claim response carries organization_id but not the org name, so
      // the success copy is generic (the probe surface already showed the name
      // pre-auth). already_member distinguishes "joined" vs "was already in".
      const isAlready = claim.data.already_member;
      return (
        <Shell>
          <CardHeader className="text-center px-4 sm:px-6">
            <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
              <CheckCircle2 className="h-6 w-6 text-primary" aria-hidden="true" />
            </div>
            <CardTitle className="text-xl font-semibold">
              {isAlready ? t('accept.already_member_title') : t('accept.success_title')}
            </CardTitle>
            <CardDescription className="text-sm mt-2">
              {isAlready ? t('accept.already_member_body') : t('accept.success_generic')}
            </CardDescription>
          </CardHeader>
          <CardContent className="px-4 sm:px-6 pb-6">
            <Button
              type="button"
              className="w-full h-11"
              onClick={() => navigate('/dashboard', { replace: true })}
            >
              {t('accept.go_to_dashboard')}
              <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
            </Button>
          </CardContent>
        </Shell>
      );
    }

    // Defensive fallback while the mutation transitions.
    return (
      <Shell>
        <LoadingBody title={t('accept.claiming_title')} subtitle={t('accept.claiming_subtitle')} />
      </Shell>
    );
  }

  // ── 2. Signed-out probe path ────────────────────────────────────────────────
  if (probe.isLoading) {
    return (
      <Shell>
        <LoadingBody title={t('accept.loading_title')} subtitle={t('accept.loading_subtitle')} />
      </Shell>
    );
  }

  if (probe.isError) {
    const kind = resolveInvitationError(probe.error);
    return (
      <Shell>
        <ProbeErrorBody kind={kind} onRetry={() => probe.refetch()} />
      </Shell>
    );
  }

  if (probe.isSuccess) {
    const data = probe.data;
    const orgName = data.organization_name;
    const goToRegister = data.next === 'register';
    const dest = goToRegister ? '/register' : '/login';
    const from = buildReturnPath();
    return (
      <Shell>
        <CardHeader className="text-center px-4 sm:px-6">
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
            <Mail className="h-6 w-6 text-primary" aria-hidden="true" />
          </div>
          <CardTitle className="text-xl font-semibold">{t('accept.invited_title')}</CardTitle>
          <CardDescription className="text-sm mt-2">
            {orgName
              ? t('accept.invited_to_org', { orgName })
              : t('accept.invited_generic')}
          </CardDescription>
        </CardHeader>
        <CardContent className="px-4 sm:px-6 pb-6 space-y-4">
          <p className="text-center text-sm text-muted-foreground">
            {t('accept.invited_email', { email: data.email })}
          </p>
          <p className="text-center text-sm text-muted-foreground">
            {goToRegister ? t('accept.register_subtitle') : t('accept.login_subtitle')}
          </p>
          <Button
            type="button"
            className="w-full h-11"
            onClick={() => navigate(dest, { state: { from } })}
          >
            {goToRegister ? (
              <>
                <UserPlus className="mr-2 h-4 w-4" aria-hidden="true" />
                {t('accept.register_cta')}
              </>
            ) : (
              <>
                <LogIn className="mr-2 h-4 w-4" aria-hidden="true" />
                {t('accept.login_cta')}
              </>
            )}
          </Button>
        </CardContent>
      </Shell>
    );
  }

  // Unreachable in practice (probe is enabled when signed out); render boot
  // spinner rather than a blank frame.
  return (
    <Shell>
      <LoadingBody title={t('accept.loading_title')} subtitle={t('accept.loading_subtitle')} />
    </Shell>
  );
}

// ── Presentational sub-components ─────────────────────────────────────────────

function LoadingBody({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <>
      <CardHeader className="text-center px-4 sm:px-6">
        <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-muted">
          <Loader2 className="h-6 w-6 animate-spin text-primary" aria-hidden="true" />
        </div>
        <CardTitle className="text-xl font-semibold">{title}</CardTitle>
        <CardDescription className="text-sm mt-2">{subtitle}</CardDescription>
      </CardHeader>
    </>
  );
}

function ErrorBody({
  title,
  body,
}: {
  kind: 'missing';
  title: string;
  body: string;
}) {
  return (
    <>
      <CardHeader className="text-center px-4 sm:px-6">
        <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10">
          <AlertCircle className="h-6 w-6 text-destructive" aria-hidden="true" />
        </div>
        <CardTitle className="text-xl font-semibold">{title}</CardTitle>
        <CardDescription className="text-sm mt-2">{body}</CardDescription>
      </CardHeader>
    </>
  );
}

/** Maps an error kind → its `invitations.errors.*` title/body key suffix. */
function errorCopyKeys(kind: InvitationErrorKind): { title: string; body: string } {
  switch (kind) {
    case 'not_found':
      return { title: 'errors.not_found_title', body: 'errors.not_found_body' };
    case 'conflict':
      return { title: 'errors.conflict_title', body: 'errors.conflict_body' };
    case 'expired':
      return { title: 'errors.expired_title', body: 'errors.expired_body' };
    case 'forbidden':
      return { title: 'errors.forbidden_title', body: 'errors.forbidden_body' };
    default:
      return { title: 'errors.generic_title', body: 'errors.generic_body' };
  }
}

function ProbeErrorBody({
  kind,
  onRetry,
}: {
  kind: InvitationErrorKind;
  onRetry: () => void;
}) {
  const { t } = useTranslation('invitations');
  const keys = errorCopyKeys(kind);
  // 404/409/410 are terminal — retrying re-hits the same dead invitation, so we
  // only offer Retry for the transient `generic` (network / 5xx) case.
  const showRetry = kind === 'generic';
  return (
    <>
      <CardHeader className="text-center px-4 sm:px-6">
        <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10">
          <AlertCircle className="h-6 w-6 text-destructive" aria-hidden="true" />
        </div>
        <CardTitle className="text-xl font-semibold">{t(keys.title)}</CardTitle>
        <CardDescription className="text-sm mt-2">{t(keys.body)}</CardDescription>
      </CardHeader>
      {showRetry && (
        <CardContent className="px-4 sm:px-6 pb-6">
          <Button type="button" variant="outline" className="w-full h-11" onClick={onRetry}>
            {t('errors.retry')}
          </Button>
        </CardContent>
      )}
    </>
  );
}

function ClaimErrorBody({
  kind,
  onRetry,
}: {
  kind: InvitationErrorKind;
  onRetry: () => void;
}) {
  const { t } = useTranslation('invitations');
  const keys = errorCopyKeys(kind);
  const showRetry = kind === 'generic';
  return (
    <>
      <CardHeader className="text-center px-4 sm:px-6">
        <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10">
          <AlertCircle className="h-6 w-6 text-destructive" aria-hidden="true" />
        </div>
        <CardTitle className="text-xl font-semibold">{t(keys.title)}</CardTitle>
        <CardDescription className="text-sm mt-2">{t(keys.body)}</CardDescription>
      </CardHeader>
      {showRetry && (
        <CardContent className="px-4 sm:px-6 pb-6 space-y-3">
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" aria-hidden="true" />
            <AlertDescription>{t(keys.body)}</AlertDescription>
          </Alert>
          <Button type="button" variant="outline" className="w-full h-11" onClick={onRetry}>
            {t('errors.retry')}
          </Button>
        </CardContent>
      )}
    </>
  );
}
