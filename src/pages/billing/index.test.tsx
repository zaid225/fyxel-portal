// Tests for the /billing activation poll (PRD-07 billing — T-182).
//
// After a checkout redirect the user lands at /billing?checkout=success.
// Activation is webhook-driven, so the plan may still read `free`. The page
// must:
//   1. Show the "activating…" banner while the plan is not yet paid.
//   2. Poll getEntitlements every ~3s and flip to the "active" banner once the
//      plan goes paid.
//   3. Fall back to a calm "still processing" banner (NOT an error) if the plan
//      hasn't flipped by the ~30s timeout.
//   4. Show no banner at all on a normal /billing visit (no ?checkout param).
//
// Timers are faked so the 3s/30s waits run instantly. `@/lib/billingApi`,
// `@/hooks/useAuth`, and react-i18next are mocked at the module boundary.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';
import type { Entitlements } from '@/lib/billingApi';

const mockGetEntitlements = vi.fn();
const mockGetPayments = vi.fn();
const mockGetCredits = vi.fn();

vi.mock('@/lib/billingApi', () => ({
  getEntitlements: (...a: unknown[]) => mockGetEntitlements(...a),
  getPayments: (...a: unknown[]) => mockGetPayments(...a),
  getCredits: (...a: unknown[]) => mockGetCredits(...a),
  createCreditCheckout: vi.fn(),
  // The SeatManager (rendered by the billing page) reads the plan catalog to
  // price seats. The free-plan fixtures here self-gate it to null, but the
  // query still fires `getPlans` on mount — stub it so the mock is complete.
  getPlans: vi.fn().mockResolvedValue({ geo: { country: null, suggestedCurrency: 'USD' }, plans: [] }),
  updateSeats: vi.fn(),
  // Display constants the CreditsCard imports.
  CREDITS_PER_PACK: 1000,
  CREDIT_SPEND_WEIGHTS: { standard: 1, premium: 15 },
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    getAuthToken: vi.fn().mockResolvedValue('jwt-token'),
    isAuthenticated: true,
    clerkLoaded: true,
  }),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => {
      if (opts && typeof opts === 'object') {
        let out = key;
        for (const [k, v] of Object.entries(opts)) {
          if (k === 'defaultValue') continue;
          out = out.replace(`{${k}}`, String(v));
        }
        return out;
      }
      return key;
    },
    i18n: { language: 'en-US' },
  }),
}));

import BillingPage from './index';

function ent(overrides: Partial<Entitlements> = {}): Entitlements {
  return {
    planSlug: 'free',
    planName: 'Free',
    status: 'active',
    isPaid: false,
    isPerSeat: false,
    currentPeriodEnd: null,
    aiRunsPerDay: 5,
    aiRunsPerMonth: 50,
    premiumAiRunsPerMonth: 0,
    videoMinutesPerMonth: 0,
    maxFileSizeBytes: null,
    draftsMax: 1,
    sharingEnabled: false,
    priorityQueue: false,
    videoEnabled: false,
    ...overrides,
  };
}

function renderAt(path: string) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <BillingPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mockGetEntitlements.mockReset();
  mockGetPayments.mockReset();
  mockGetPayments.mockResolvedValue({ payments: [] });
  mockGetCredits.mockReset();
  mockGetCredits.mockResolvedValue({ balance: 0, transactions: [] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('/billing activation poll', () => {
  it('shows the activating banner then flips to active once the plan goes paid', async () => {
    // First reads return the free plan; the 3rd read flips to paid (webhook landed).
    mockGetEntitlements
      .mockResolvedValueOnce({ entitlements: ent(), usage: null })
      .mockResolvedValueOnce({ entitlements: ent(), usage: null })
      .mockResolvedValue({
        entitlements: ent({ planSlug: 'pro', planName: 'Pro', isPaid: true }),
        usage: null,
      });

    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderAt('/billing?checkout=success');

    // Activating banner is visible while the plan reads free.
    await waitFor(() =>
      expect(screen.getByText('activation.activating.title')).toBeInTheDocument(),
    );

    // Advance through a couple of poll intervals; the query refetches and flips.
    await vi.advanceTimersByTimeAsync(3_000);
    await vi.advanceTimersByTimeAsync(3_000);

    await waitFor(() =>
      expect(screen.getByText('activation.active.title')).toBeInTheDocument(),
    );
    expect(screen.queryByText('activation.activating.title')).not.toBeInTheDocument();
  });

  it('falls back to the calm "still processing" banner after the timeout', async () => {
    // The plan never flips within the window.
    mockGetEntitlements.mockResolvedValue({ entitlements: ent(), usage: null });

    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderAt('/billing?checkout=success');

    await waitFor(() =>
      expect(screen.getByText('activation.activating.title')).toBeInTheDocument(),
    );

    // Blow past the 30s timeout.
    await vi.advanceTimersByTimeAsync(31_000);

    await waitFor(() =>
      expect(screen.getByText('activation.pending.title')).toBeInTheDocument(),
    );
    // It is NOT rendered as an error.
    expect(screen.queryByText('error')).not.toBeInTheDocument();
  });

  it('shows no activation banner on a normal /billing visit', async () => {
    mockGetEntitlements.mockResolvedValue({ entitlements: ent(), usage: null });
    renderAt('/billing');

    await waitFor(() => expect(screen.getByText('title')).toBeInTheDocument());
    expect(screen.queryByText('activation.activating.title')).not.toBeInTheDocument();
    expect(screen.queryByText('activation.active.title')).not.toBeInTheDocument();
    expect(screen.queryByText('activation.pending.title')).not.toBeInTheDocument();
  });
});
