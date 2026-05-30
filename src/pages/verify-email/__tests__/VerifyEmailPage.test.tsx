// Smoke tests for the /verify-email page (AUTH-INIT-06).
//
// What this pins
// ──────────────
//   1. Page renders the 6-digit InputOTP primitive + the resend button
//      when entered with the signup-verification URL params.
//   2. Empty-email guard: hitting /verify-email with no `email` param
//      bounces back to /register (signup branch) or /forgot-password
//      (password-reset branch).
//   3. Verification-type dispatch: `?type=password_reset` flips the page
//      copy + the "Back to" CTA so the same surface serves both flows.
//
// What is intentionally NOT here
// ──────────────────────────────
//   - The Clerk `signUp.attemptEmailAddressVerification` ⇒
//     `setActive` ⇒ `useInitializeUser.mutateAsync` chain. That's the
//     AUTH-INIT-14 E2E gate's concern; mocking the Clerk SDK + the
//     /api/users/initialize endpoint deeply enough to assert anything
//     interesting here would devolve into asserting our own mock.
//   - The InputOTP submit path triggered by entering 6 digits. The
//     primitive is shared with Signup.tsx and exercised by that test
//     file; re-asserting it here would be duplicative.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

// Mock Clerk + the hooks the page reaches for BEFORE the page import.
vi.mock('@clerk/clerk-react', () => ({
  useSignIn: vi.fn(() => ({
    signIn: {
      create: vi.fn().mockResolvedValue(undefined),
      attemptFirstFactor: vi.fn().mockResolvedValue({ status: 'needs_new_password' }),
    },
    isLoaded: true,
  })),
  useSignUp: vi.fn(() => ({
    signUp: {
      attemptEmailAddressVerification: vi.fn().mockResolvedValue({
        status: 'complete',
        createdSessionId: 'sess_test',
        createdUserId: 'user_test',
      }),
      prepareEmailAddressVerification: vi.fn().mockResolvedValue(undefined),
      firstName: 'Ada',
      lastName: 'Lovelace',
    },
    isLoaded: true,
    setActive: vi.fn().mockResolvedValue(undefined),
  })),
  useAuth: vi.fn(() => ({
    getToken: vi.fn().mockResolvedValue('jwt-test'),
    isLoaded: true,
    isSignedIn: false,
    signOut: vi.fn().mockResolvedValue(undefined),
  })),
  useUser: vi.fn(() => ({ isLoaded: true, user: null })),
}));

// Mock our useAuth wrapper too — it composes Clerk's useAuth + useUser and
// would otherwise need the full Clerk provider chain.
vi.mock('@/hooks/useAuth', () => ({
  useAuth: vi.fn(() => ({
    user: null,
    isAuthenticated: false,
    isLoading: false,
    hasSyncAttempted: false,
    clerkUser: null,
    clerkLoaded: true,
    getAuthToken: vi.fn().mockResolvedValue('jwt-test'),
    logout: vi.fn(),
  })),
}));

// Import AFTER the mocks so the lazy resolution sees them.
import VerifyEmailPage from '../index';

// jsdom doesn't implement ResizeObserver. Some shadcn primitives reach
// for it during layout effects; polyfill locally per `src/test/setup.ts`.
class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
(globalThis as unknown as { ResizeObserver: typeof ResizeObserverStub }).ResizeObserver =
  ResizeObserverStub;

function makeClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

function renderWith(initialPath: string, extraRoutes?: ReactNode) {
  return render(
    <QueryClientProvider client={makeClient()}>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          {extraRoutes}
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

// Helper component that surfaces the current pathname so we can assert
// the missing-email redirect lands where we expect.
function LocationProbe() {
  const location = useLocation();
  return <div data-testid="probe-path">{location.pathname}</div>;
}

describe('AUTH-INIT-06 /verify-email page', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('renders the OTP entry + resend control when email is present', () => {
    renderWith(
      '/verify-email?email=ada@example.com&firstName=Ada&lastName=Lovelace&organizationName=Acme&type=signup_verification',
    );

    // The "we sent a code to ada@example.com" copy. The email is split
    // into its own span so we match on the surrounding text node.
    expect(screen.getByText(/we sent a code to/i)).toBeInTheDocument();
    expect(screen.getByText('ada@example.com')).toBeInTheDocument();

    // Submit + resend buttons.
    expect(
      screen.getByRole('button', { name: /complete sign-up/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /resend code/i })).toBeInTheDocument();

    // Back to sign-up cross-link (the signup branch only).
    expect(screen.getByRole('link', { name: /back to sign up/i })).toBeInTheDocument();
  });

  it('redirects to /register when no email is provided (signup branch)', async () => {
    renderWith(
      '/verify-email?type=signup_verification',
      <Route path="/register" element={<LocationProbe />} />,
    );

    // useEffect-driven navigation lands on the next tick.
    const probe = await screen.findByTestId('probe-path');
    expect(probe.textContent).toBe('/register');
  });

  it('redirects to /forgot-password when no email is provided (password_reset branch)', async () => {
    renderWith(
      '/verify-email?type=password_reset',
      <Route path="/forgot-password" element={<LocationProbe />} />,
    );

    const probe = await screen.findByTestId('probe-path');
    expect(probe.textContent).toBe('/forgot-password');
  });

  it('renders password-reset copy + CTA when type=password_reset', () => {
    renderWith('/verify-email?email=ada@example.com&type=password_reset');

    expect(screen.getByText(/enter the reset code/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /verify code/i })).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /try a different email/i }),
    ).toBeInTheDocument();
  });
});
