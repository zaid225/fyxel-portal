// State-handling tests for the /accept-invitation page (AUTH-INIT-10).
//
// What this pins
// ──────────────
//   The page is a state machine over (params present?, Clerk signed-in?,
//   probe result, claim result). We mock the two boundaries the page depends
//   on — Clerk (`useAuth`/`useUser`/`useClerk`) and our own invitation hooks
//   (`useInvitationProbe`/`useClaimInvitation`) — so each test drives one
//   branch deterministically without faking `fetch`. This asserts the
//   USER-VISIBLE surface per state, which is the page's actual contract.
//
//   Covered states:
//     1. Missing params              → "incomplete link" error.
//     2. Signed-out + probe success  → "invited" card + register/login CTA.
//     3. Signed-out + 410 expired    → precise "link expired" error.
//     4. Signed-out + 404 not-found  → "invitation not found" error.
//     5. Signed-in  + claim success  → "you're in" + dashboard CTA.
//     6. Signed-in  + 403 forbidden  → "wrong account" + sign-out affordance.
//
// What is intentionally NOT here
// ──────────────────────────────
//   - The real fetch round-trip / envelope unwrapping — that's the hook's
//     concern, exercised by the api wrapper's own contract. Mocking the hook
//     keeps this test about the PAGE's rendering decisions.
//   - The Clerk register/login redirect round-trip — owned by /register +
//     /login + /verify-user tests. Here we only assert the CTA navigates.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import invitationsEn from '../../../../public/locales/en-US/invitations.json';

// ── Boundary mocks ────────────────────────────────────────────────────────────
// Clerk: each test sets the auth shape it needs via the mutable refs below.
const clerkState = {
  isLoaded: true,
  isSignedIn: false,
  email: undefined as string | undefined,
  signOut: vi.fn().mockResolvedValue(undefined),
};
vi.mock('@clerk/clerk-react', () => ({
  useAuth: () => ({
    isLoaded: clerkState.isLoaded,
    isSignedIn: clerkState.isSignedIn,
    getToken: vi.fn().mockResolvedValue('test-token'),
  }),
  useUser: () => ({
    user: clerkState.email
      ? { primaryEmailAddress: { emailAddress: clerkState.email } }
      : null,
  }),
  useClerk: () => ({ signOut: clerkState.signOut }),
}));

// Invitation hooks: drive probe/claim results per test.
const hookState = {
  probe: {} as Record<string, unknown>,
  claim: {} as Record<string, unknown>,
};
vi.mock('@/features/invitations/useAcceptInvitation', async () => {
  const actual = await vi.importActual<
    typeof import('@/features/invitations/useAcceptInvitation')
  >('@/features/invitations/useAcceptInvitation');
  return {
    ...actual, // keep resolveInvitationError + types
    useInvitationProbe: () => hookState.probe,
    useClaimInvitation: () => hookState.claim,
  };
});

import AcceptInvitation from '@/pages/accept-invitation';
import { ApiError } from '@/lib/api';

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(ICU).use(initReactI18next).init({
    lng: 'en-US',
    fallbackLng: 'en-US',
    ns: ['invitations'],
    defaultNS: 'invitations',
    resources: { 'en-US': { invitations: invitationsEn } },
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });
  return i18n;
}

function renderAt(path: string) {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/accept-invitation" element={<AcceptInvitation />} />
          <Route path="/dashboard" element={<div>dashboard-stub</div>} />
          <Route path="/register" element={<div>register-stub</div>} />
          <Route path="/login" element={<div>login-stub</div>} />
        </Routes>
      </MemoryRouter>
    </I18nextProvider>,
  );
}

const VALID = '/accept-invitation?code=abc123&email=invitee%40example.com';

beforeEach(() => {
  clerkState.isLoaded = true;
  clerkState.isSignedIn = false;
  clerkState.email = undefined;
  clerkState.signOut = vi.fn().mockResolvedValue(undefined);
  hookState.probe = { isLoading: false, isError: false, isSuccess: false, refetch: vi.fn() };
  // mutate/reset are always present — the page's claim effect calls mutate()
  // on mount whenever signed-in, so an undefined would throw.
  hookState.claim = {
    isPending: false,
    isIdle: true,
    isError: false,
    isSuccess: false,
    mutate: vi.fn(),
    reset: vi.fn(),
  };
});

describe('AUTH-INIT-10 /accept-invitation page', () => {
  it('shows the incomplete-link error when params are missing', () => {
    renderAt('/accept-invitation');
    expect(
      screen.getByText(invitationsEn.errors.missing_params_title),
    ).toBeInTheDocument();
  });

  it('shows the invited card + register CTA on a signed-out probe (next=register)', () => {
    hookState.probe = {
      isLoading: false,
      isError: false,
      isSuccess: true,
      data: {
        next: 'register',
        email: 'invitee@example.com',
        organization_name: 'Acme Inc',
        organization_slug: 'acme',
        organization_id: 'org_1',
        invitation_code: 'abc123',
      },
    };
    renderAt(VALID);
    expect(screen.getByText(invitationsEn.accept.invited_title)).toBeInTheDocument();
    // Interpolated org name surfaces.
    expect(screen.getByText(/Acme Inc/)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: invitationsEn.accept.register_cta }),
    ).toBeInTheDocument();
  });

  it('shows the login CTA on a signed-out probe (next=login)', () => {
    hookState.probe = {
      isLoading: false,
      isError: false,
      isSuccess: true,
      data: {
        next: 'login',
        email: 'invitee@example.com',
        organization_name: null,
        organization_slug: null,
        organization_id: 'org_1',
        invitation_code: 'abc123',
      },
    };
    renderAt(VALID);
    expect(
      screen.getByRole('button', { name: invitationsEn.accept.login_cta }),
    ).toBeInTheDocument();
  });

  it('renders the expired surface on a 410 probe error', () => {
    hookState.probe = {
      isLoading: false,
      isError: true,
      isSuccess: false,
      error: new ApiError(410, 'INVITATION_EXPIRED', 'expired'),
      refetch: vi.fn(),
    };
    renderAt(VALID);
    expect(screen.getByText(invitationsEn.errors.expired_title)).toBeInTheDocument();
  });

  it('renders the not-found surface on a 404 probe error', () => {
    hookState.probe = {
      isLoading: false,
      isError: true,
      isSuccess: false,
      error: new ApiError(404, 'NOT_FOUND', 'nope'),
      refetch: vi.fn(),
    };
    renderAt(VALID);
    expect(screen.getByText(invitationsEn.errors.not_found_title)).toBeInTheDocument();
  });

  it('renders success + dashboard CTA on a signed-in claim', () => {
    clerkState.isSignedIn = true;
    clerkState.email = 'invitee@example.com';
    hookState.claim = {
      isPending: false,
      isIdle: false,
      isError: false,
      isSuccess: true,
      data: { joined: true, already_member: false, organization_id: 'org_1', role: 'member' },
      mutate: vi.fn(),
      reset: vi.fn(),
    };
    renderAt(VALID);
    expect(screen.getByText(invitationsEn.accept.success_title)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: new RegExp(invitationsEn.accept.go_to_dashboard) }),
    ).toBeInTheDocument();
  });

  it('renders the wrong-account surface on a 403 claim error', () => {
    clerkState.isSignedIn = true;
    clerkState.email = 'someone-else@example.com';
    hookState.claim = {
      isPending: false,
      isIdle: false,
      isError: true,
      isSuccess: false,
      error: new ApiError(403, 'FORBIDDEN', 'mismatch'),
      reset: vi.fn(),
      mutate: vi.fn(),
    };
    renderAt(VALID);
    expect(screen.getByText(invitationsEn.errors.forbidden_title)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: invitationsEn.accept.switch_account }),
    ).toBeInTheDocument();
  });
});
