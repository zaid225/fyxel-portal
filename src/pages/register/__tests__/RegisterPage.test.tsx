// Smoke tests for the /register page (AUTH-INIT-05).
//
// What this pins
// ──────────────
//   1. Page renders with the form-field set declared in the AUTH-INIT-05
//      acceptance criteria: firstName, lastName, organizationName, email,
//      password, agreeToTerms checkbox + "Continue with Google" button.
//   2. `captureAttributionFromUrl` runs ONCE on mount and writes to the
//      `nexvert.attribution` localStorage key when UTM params are present
//      in the URL. This is the load-bearing behavior — without it, the
//      first-touch marketing signal would be lost before the user reaches
//      /verify-email.
//   3. Idempotency contract: a SECOND mount with NEW UTM params still
//      keeps the original attribution (first-touch wins). This is the
//      property that lets the user navigate away and come back without
//      polluting the attribution column with a self-referrer.
//
// What is intentionally NOT here
// ──────────────────────────────
//   - The Clerk `signUp.create` → `prepareEmailAddressVerification` →
//     `navigate('/verify-email?...')` flow. That's the AUTH-INIT-14 E2E
//     test's concern; here we'd be mocking Clerk so deeply that the test
//     would only assert our own mock. The smoke surface is the form
//     fields + attribution capture.
//   - The OAuth `authenticateWithRedirect` round-trip. Same reasoning —
//     /verify-user (AUTH-INIT-08) owns the post-OAuth provisioning test.
//   - Visual regression. Tailwind tokens + the shared Card/Button shadcn
//     surface are already exercised by Login / Signup tests; re-asserting
//     them here would be duplicative.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';

// Mock Clerk BEFORE the page import so the lazy `useSignUp` hook resolves
// against our stub instead of trying to read a missing ClerkProvider.
vi.mock('@clerk/clerk-react', () => ({
  useSignUp: vi.fn(() => ({
    signUp: {
      create: vi.fn().mockResolvedValue(undefined),
      prepareEmailAddressVerification: vi.fn().mockResolvedValue(undefined),
      authenticateWithRedirect: vi.fn().mockResolvedValue(undefined),
    },
    isLoaded: true,
    setActive: vi.fn(),
  })),
}));

// Import AFTER the vi.mock declaration so the page resolves the stubbed
// Clerk module at lazy-import time.
import RegisterPage from '@/pages/register';

const STORAGE_KEY = 'nexvert.attribution';

// jsdom does not implement ResizeObserver, but the Radix Checkbox the
// page uses for the agree-to-terms control reaches for it during layout
// effects. Per `src/test/setup.ts`'s policy, polyfill it locally instead
// of polluting the global setup file.
class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
(globalThis as unknown as { ResizeObserver: typeof ResizeObserverStub }).ResizeObserver =
  ResizeObserverStub;

function renderWith(children: ReactNode, initialPath = '/register') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>{children}</MemoryRouter>,
  );
}

describe('AUTH-INIT-05 /register page', () => {
  beforeEach(() => {
    // Each test gets a clean slate — attribution localStorage is the
    // primary persistence surface this page touches.
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('renders the AUTH-INIT-05 form fields', () => {
    renderWith(<RegisterPage />);

    // Inputs (label-association exercised via the htmlFor wiring).
    expect(screen.getByLabelText(/first name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/last name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/organization name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^email$/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^password$/i)).toBeInTheDocument();

    // Terms checkbox + the OAuth button.
    expect(screen.getByText(/i agree to the/i)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /continue with google/i }),
    ).toBeInTheDocument();

    // Submit CTA + the cross-link to /login (pre-existing-account path).
    expect(screen.getByRole('button', { name: /create account/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /sign in/i })).toBeInTheDocument();
  });

  it('captures first-touch UTM params from the URL on mount', () => {
    // Inject UTM params into the document URL before the page mounts —
    // captureAttributionFromUrl reads window.location.search.
    const originalLocation = window.location;
    Object.defineProperty(window, 'location', {
      writable: true,
      value: new URL('https://app.nexvert.app/register?utm_source=google&utm_medium=cpc&utm_campaign=launch'),
    });

    try {
      renderWith(<RegisterPage />);

      const stored = localStorage.getItem(STORAGE_KEY);
      expect(stored).not.toBeNull();
      const parsed = JSON.parse(stored ?? '{}');
      expect(parsed.utm_source).toBe('google');
      expect(parsed.utm_medium).toBe('cpc');
      expect(parsed.utm_campaign).toBe('launch');
    } finally {
      Object.defineProperty(window, 'location', { writable: true, value: originalLocation });
    }
  });

  it('respects first-touch: a second mount with new UTMs does NOT overwrite', () => {
    // First touch — google/cpc/launch.
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ utm_source: 'google', utm_medium: 'cpc', utm_campaign: 'launch' }),
    );

    // Mount with a DIFFERENT UTM set — the page should not overwrite.
    const originalLocation = window.location;
    Object.defineProperty(window, 'location', {
      writable: true,
      value: new URL('https://app.nexvert.app/register?utm_source=facebook&utm_medium=social&utm_campaign=q2'),
    });

    try {
      renderWith(<RegisterPage />);

      const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
      expect(stored.utm_source).toBe('google'); // unchanged from first touch
      expect(stored.utm_medium).toBe('cpc');
      expect(stored.utm_campaign).toBe('launch');
    } finally {
      Object.defineProperty(window, 'location', { writable: true, value: originalLocation });
    }
  });
});
