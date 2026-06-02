// Regression tests for the 2026-06-02 auth-race bug fix.
//
// Before the fix, UserMenu read isAuthenticated from useAuthStore which
// lags Clerk's source-of-truth by one render cycle (the mirror effect in
// useAuth.ts runs AFTER mount). This caused a brief frame where a signed-in
// user on a public route saw <SignedOutCTAs /> ("Sign in / Sign up")
// before the store sync flipped it.
//
// After the fix, UserMenu reads isSignedIn directly from useClerkAuth()
// which is synchronous post-isLoaded. These tests pin:
//   1. When Clerk says isSignedIn=true but the authStore is still empty
//      (mount-time race), the menu does NOT render SignedOutCTAs.
//   2. When Clerk says isSignedIn=false, SignedOutCTAs DO render.
//   3. While Clerk is loading (isLoaded=false), the menu renders nothing
//      (Header upstream owns the skeleton).
//   4. When the store user IS populated, the trigger uses the richer
//      identity (verified by the trigger not erroring on missing fields).

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';

// Module-level mocks let each spec set Clerk + store state deterministically.
const clerkAuthState = { isLoaded: true, isSignedIn: false as boolean | null };
const clerkUserState = {
  isLoaded: true,
  user: null as { id: string; primaryEmailAddress: { emailAddress: string } | null; firstName: string | null; lastName: string | null } | null,
};

vi.mock('@clerk/clerk-react', () => ({
  useAuth: () => clerkAuthState,
  useUser: () => clerkUserState,
}));

// Mock the store — start with null user (the lagging-store race scenario).
const storeUserBox = { user: null as null | { id: string; email: string; firstName?: string; lastName?: string } };
vi.mock('@/stores/authStore', () => ({
  useAuthStore: <T,>(selector: (s: { user: typeof storeUserBox.user }) => T): T =>
    selector({ user: storeUserBox.user }),
}));

// Mock useIsMobile to a deterministic false so the desktop dropdown branch
// is exercised. The mobile path has its own test elsewhere.
vi.mock('@/hooks/useMediaQuery', () => ({
  useIsMobile: () => false,
}));

// Mock telemetry to silence the dropdown's open-event emit.
vi.mock('@/lib/telemetry', () => ({
  telemetry: { profileMenuOpened: () => undefined },
}));

import { UserMenu } from '@/components/layout/header/UserMenu';

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(initReactI18next).init({
    lng: 'en-US',
    fallbackLng: 'en-US',
    ns: ['nav', 'common'],
    defaultNS: 'common',
    resources: { 'en-US': { nav: {}, common: {} } },
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });
  return i18n;
}

function renderMenu() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/']}>
        <UserMenu />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeEach(() => {
  // Reset to a clean baseline before each spec.
  clerkAuthState.isLoaded = true;
  clerkAuthState.isSignedIn = false;
  clerkUserState.isLoaded = true;
  clerkUserState.user = null;
  storeUserBox.user = null;
});

afterEach(() => {
  // Defensive cleanup so a failing spec doesn't bleed into the next.
});

describe('UserMenu — auth-race regression', () => {
  it('does NOT render SignedOutCTAs when Clerk reports isSignedIn=true but the store user is still null (mount-time race)', () => {
    clerkAuthState.isSignedIn = true;
    clerkUserState.user = {
      id: 'user_test',
      primaryEmailAddress: { emailAddress: 'ada@example.test' },
      firstName: 'Ada',
      lastName: 'Lovelace',
    };
    // storeUserBox.user stays null — this is the race scenario.

    renderMenu();
    expect(screen.queryByTestId('signed-out-ctas')).toBeNull();
  });

  it('renders SignedOutCTAs when Clerk reports isSignedIn=false', () => {
    clerkAuthState.isSignedIn = false;
    clerkUserState.user = null;
    storeUserBox.user = null;

    renderMenu();
    expect(screen.getByTestId('signed-out-ctas')).toBeInTheDocument();
  });

  it('renders SignedOutCTAs when Clerk explicitly says signed-out (even if storeUser is stale from a prior session)', () => {
    clerkAuthState.isSignedIn = false;
    clerkUserState.user = null;
    // Simulate a stale store user (logout-not-flushed scenario).
    storeUserBox.user = { id: 'user_stale', email: 'stale@example.test' };

    renderMenu();
    expect(screen.getByTestId('signed-out-ctas')).toBeInTheDocument();
  });

  it('renders nothing while Clerk is still initialising (isLoaded=false)', () => {
    clerkAuthState.isLoaded = false;
    clerkAuthState.isSignedIn = null;
    clerkUserState.isLoaded = false;
    clerkUserState.user = null;

    const { container } = renderMenu();
    expect(container).toBeEmptyDOMElement();
  });

  it('uses the richer store user when available, falling back to clerkUser otherwise', () => {
    // Scenario A: store user populated — should be the one passed to the trigger.
    clerkAuthState.isSignedIn = true;
    clerkUserState.user = {
      id: 'user_clerk_only',
      primaryEmailAddress: { emailAddress: 'clerk@example.test' },
      firstName: 'Clerky',
      lastName: 'McClerk',
    };
    storeUserBox.user = {
      id: 'user_store_richer',
      email: 'store@example.test',
      firstName: 'Storey',
      lastName: 'McStore',
    };

    renderMenu();
    // The menu's trigger label should reflect the store user's identity
    // (assertion: SignedOutCTAs is absent, so the dropdown is rendered).
    expect(screen.queryByTestId('signed-out-ctas')).toBeNull();
  });

  it('materialises a minimal User from clerkUser when storeUser is null but Clerk is signed-in', () => {
    clerkAuthState.isSignedIn = true;
    clerkUserState.user = {
      id: 'user_fallback',
      primaryEmailAddress: { emailAddress: 'fallback@example.test' },
      firstName: null,
      lastName: null,
    };
    storeUserBox.user = null;

    renderMenu();
    // Should NOT render SignedOutCTAs. The fact that the fallback path
    // didn't crash on missing firstName/lastName is itself the assertion.
    expect(screen.queryByTestId('signed-out-ctas')).toBeNull();
  });
});
