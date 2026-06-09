// Tests for the Team seat manager (per-seat plan seat management).
//
// Pins the contract:
//   1. Gating — renders nothing unless the plan is per-seat AND there's an
//      active owned subscription id to target.
//   2. Stepper — clamps at `minSeats` (decrement disabled) and updates the live
//      price preview (seats × per-seat catalog price).
//   3. Update flow — "Update seats" opens the confirm modal; confirming calls
//      updateSeats(id, nextSeats) and surfaces success. A backend error message
//      is surfaced verbatim (toast).
//
// `@/lib/billingApi` (network), `@/hooks/useAuth`, `@/hooks/useCurrency`,
// `@/hooks/useCurrentSubscription`, `sonner`, and react-i18next are mocked at
// the module boundary so we test the component contract, not the wire.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { ApiError } from '@/lib/api';
import type { CatalogPlan, Entitlements } from '@/lib/billingApi';

const mockGetPlans = vi.fn();
const mockUpdateSeats = vi.fn();

vi.mock('@/lib/billingApi', async () => {
  const actual = await vi.importActual<typeof import('@/lib/billingApi')>('@/lib/billingApi');
  return {
    ...actual,
    getPlans: (...a: unknown[]) => mockGetPlans(...a),
    updateSeats: (...a: unknown[]) => mockUpdateSeats(...a),
  };
});

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    getAuthToken: vi.fn().mockResolvedValue('jwt-token'),
    isAuthenticated: true,
    clerkLoaded: true,
  }),
}));

vi.mock('@/hooks/useCurrency', () => ({
  useCurrency: () => ({ currency: 'USD', setCurrency: vi.fn() }),
}));

const mockCurrentSub = vi.fn();
vi.mock('@/hooks/useCurrentSubscription', () => ({
  useCurrentSubscription: () => mockCurrentSub(),
}));

const toastSuccess = vi.fn();
const toastError = vi.fn();
vi.mock('sonner', () => ({
  toast: { success: (...a: unknown[]) => toastSuccess(...a), error: (...a: unknown[]) => toastError(...a) },
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => {
      if (opts && typeof opts === 'object') {
        let out = key;
        for (const [k, v] of Object.entries(opts)) {
          if (k === 'defaultValue') continue;
          out = out.replace(`{${k}}`, String(v)).replace(`{{${k}}}`, String(v));
        }
        return out;
      }
      return key;
    },
    i18n: { language: 'en-US' },
  }),
}));

import { SeatManager } from './SeatManager';

function teamPlan(overrides: Partial<CatalogPlan> = {}): CatalogPlan {
  return {
    slug: 'team',
    name: 'Team',
    description: null,
    orderIndex: 4,
    isPerSeat: true,
    highlight: false,
    minSeats: 3,
    price: {
      inr: { monthly: '500', annual: '5000' },
      usd: { monthly: '7', annual: '84', monthlyEnabled: true },
    },
    limits: {} as CatalogPlan['limits'],
    ...overrides,
  };
}

function ent(overrides: Partial<Entitlements> = {}): Entitlements {
  return {
    planSlug: 'team',
    planName: 'Team',
    status: 'active',
    isPaid: true,
    isPerSeat: true,
    currentPeriodEnd: null,
    aiRunsPerDay: -1,
    aiRunsPerMonth: -1,
    premiumAiRunsPerMonth: -1,
    videoMinutesPerMonth: -1,
    maxFileSizeBytes: null,
    draftsMax: -1,
    sharingEnabled: true,
    priorityQueue: true,
    videoEnabled: true,
    activeSubscriptionId: 'sub_123',
    seats: 5,
    ...overrides,
  };
}

function renderManager(entitlements: Entitlements) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <SeatManager entitlements={entitlements} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mockGetPlans.mockReset();
  mockGetPlans.mockResolvedValue({
    geo: { country: 'US', suggestedCurrency: 'USD' },
    plans: [teamPlan()],
  });
  mockUpdateSeats.mockReset();
  mockCurrentSub.mockReset();
  mockCurrentSub.mockReturnValue({ id: 'sub_me_fallback', planSlug: 'team', status: 'active', isLoaded: true });
  toastSuccess.mockReset();
  toastError.mockReset();
});

describe('SeatManager gating', () => {
  it('renders nothing for a non-per-seat plan', () => {
    const { container } = renderManager(ent({ isPerSeat: false, planSlug: 'pro' }));
    expect(container.firstChild).toBeNull();
  });

  it('renders nothing when there is no subscription id to target', async () => {
    mockCurrentSub.mockReturnValue({ id: null, planSlug: null, status: null, isLoaded: true });
    const { container } = renderManager(ent({ activeSubscriptionId: null }));
    // plans load async; give it a tick then assert still empty (no id → no card).
    await waitFor(() => expect(mockGetPlans).toHaveBeenCalled());
    expect(container.querySelector('[data-testid="seat-manager"]')).toBeNull();
  });

  it('renders the card for an active team plan with an owned subscription', async () => {
    renderManager(ent());
    expect(await screen.findByTestId('seat-manager')).toBeInTheDocument();
    expect(screen.getByTestId('seat-count')).toHaveTextContent('5');
  });
});

describe('SeatManager stepper + price', () => {
  it('shows the live price preview as seats × per-seat price', async () => {
    renderManager(ent());
    await screen.findByTestId('seat-manager');
    // 5 seats × $7/mo = $35.00
    expect(screen.getByTestId('seat-price-preview')).toHaveTextContent('$35.00');
  });

  it('clamps decrement at minSeats', async () => {
    renderManager(ent({ seats: 3 })); // minSeats is 3
    await screen.findByTestId('seat-manager');
    expect(screen.getByTestId('seat-decrement')).toBeDisabled();
    // Update is disabled while the draft equals the current count.
    expect(screen.getByTestId('seat-update')).toBeDisabled();
  });

  it('increments the draft and enables Update', async () => {
    renderManager(ent());
    await screen.findByTestId('seat-manager');
    fireEvent.click(screen.getByTestId('seat-increment'));
    expect(screen.getByTestId('seat-draft')).toHaveTextContent('6');
    // 6 × $7 = $42.00
    expect(screen.getByTestId('seat-price-preview')).toHaveTextContent('$42.00');
    expect(screen.getByTestId('seat-update')).toBeEnabled();
  });
});

describe('SeatManager update flow', () => {
  it('confirms and calls updateSeats with the targeted id + new count', async () => {
    mockUpdateSeats.mockResolvedValue({ seats: 6, status: 'active', effectiveAt: null });
    renderManager(ent());
    await screen.findByTestId('seat-manager');

    fireEvent.click(screen.getByTestId('seat-increment'));
    fireEvent.click(screen.getByTestId('seat-update'));

    // Confirm modal → confirm button.
    const confirmBtn = await screen.findByText('seats.confirm.confirm');
    fireEvent.click(confirmBtn);

    await waitFor(() =>
      expect(mockUpdateSeats).toHaveBeenCalledWith('jwt-token', 'sub_123', 6),
    );
    await waitFor(() => expect(toastSuccess).toHaveBeenCalled());
  });

  it('surfaces a backend error message verbatim', async () => {
    mockUpdateSeats.mockRejectedValue(new ApiError(400, 'SEATS_BELOW_MIN', 'Minimum 3 seats required.'));
    renderManager(ent());
    await screen.findByTestId('seat-manager');

    fireEvent.click(screen.getByTestId('seat-increment'));
    fireEvent.click(screen.getByTestId('seat-update'));
    fireEvent.click(await screen.findByText('seats.confirm.confirm'));

    await waitFor(() => expect(toastError).toHaveBeenCalledWith('Minimum 3 seats required.'));
  });

  it('falls back to the /api/me subscription id when entitlements omit it', async () => {
    mockUpdateSeats.mockResolvedValue({ seats: 6, status: 'active', effectiveAt: null });
    renderManager(ent({ activeSubscriptionId: undefined }));
    await screen.findByTestId('seat-manager');

    fireEvent.click(screen.getByTestId('seat-increment'));
    fireEvent.click(screen.getByTestId('seat-update'));
    fireEvent.click(await screen.findByText('seats.confirm.confirm'));

    await waitFor(() =>
      expect(mockUpdateSeats).toHaveBeenCalledWith('jwt-token', 'sub_me_fallback', 6),
    );
  });
});
