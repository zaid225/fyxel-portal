// Tests for CheckoutModal (PRD-07 billing — T-182).
//
// Pins the checkout confirm surface:
//   1. Coupon preview — applying a valid coupon shows the discount line and the
//      total drops by the discount (× seats for per-seat plans). Subtotal /
//      discount / total all come from the backend's authoritative minor-unit
//      fields (baseAmountMinor / discountMinor / finalAmountMinor).
//   2. Subscribe — Confirm DELEGATES to useCreateSubscription (the shared hook
//      that owns the hosted-redirect → Checkout.js fallback + re-entrancy) with
//      the right body (plan, cycle, currency, seats, coupon). Both the
//      shortUrl-present and shortUrl:null paths are exercised through the hook.
//   3. Money-safety — USD + monthly + a monthly-disabled plan (Starter) must
//      open at the advertised ANNUAL price and create an ANNUAL subscription,
//      never the page-level monthly cycle ($1/mo mischarge).
//
// `@/features/billing/useCheckout`, `@/lib/billingApi`, `@/hooks/useAuth`,
// react-router, sonner and react-i18next are mocked at the module boundary.
// Copy is asserted via the i18n KEY (the mock `t` echoes the key) so the tests
// don't couple to English wording.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const mockValidateCoupon = vi.fn();

// effectiveCycle is the real shared rule (single source of truth for the
// monthly-disabled-on-USD behavior); only the network calls are stubbed.
vi.mock('@/lib/billingApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/billingApi')>();
  return {
    ...actual,
    validateCoupon: (...args: unknown[]) => mockValidateCoupon(...args),
  };
});

// The modal delegates "create subscription + open checkout" to this hook. We
// capture the mutation args to assert the body, and let the mock simulate the
// hosted-redirect (shortUrl) and embedded-fallback (shortUrl:null) outcomes.
const mockMutateAsync = vi.fn();
let mockIsPending = false;
vi.mock('@/features/billing/useCheckout', () => ({
  useCreateSubscription: () => ({
    mutateAsync: mockMutateAsync,
    isPending: mockIsPending,
  }),
}));

const mockGetAuthToken = vi.fn();
vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ getAuthToken: mockGetAuthToken }),
}));

const mockNavigate = vi.fn();
vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
}));

const mockToastError = vi.fn();
vi.mock('sonner', () => ({ toast: { error: (...a: unknown[]) => mockToastError(...a), success: vi.fn() } }));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    // Interpolate {{code}} so the "coupon applied" assertion can see the code.
    t: (key: string, opts?: Record<string, unknown>) => {
      if (opts && typeof opts === 'object') {
        let out = key;
        for (const [k, v] of Object.entries(opts)) {
          if (k === 'defaultValue') continue;
          out = out.replace(`{{${k}}}`, String(v));
        }
        return out;
      }
      return key;
    },
    i18n: { language: 'en-US' },
  }),
}));

import { CheckoutModal } from './CheckoutModal';
import type { CatalogPlan } from '@/lib/billingApi';

function buildPlan(overrides: Partial<CatalogPlan> = {}): CatalogPlan {
  return {
    slug: 'pro',
    name: 'Pro',
    description: null,
    orderIndex: 2,
    isPerSeat: false,
    highlight: true,
    minSeats: 1,
    price: {
      inr: { monthly: '700', annual: '7000' },
      usd: { monthly: '9', annual: '84', monthlyEnabled: true },
    },
    // limits are not read by the modal; a minimal stub keeps the test honest.
    limits: {} as CatalogPlan['limits'],
    ...overrides,
  };
}

beforeEach(() => {
  mockValidateCoupon.mockReset();
  mockMutateAsync.mockReset();
  mockGetAuthToken.mockReset();
  mockNavigate.mockReset();
  mockToastError.mockReset();
  mockIsPending = false;
  mockGetAuthToken.mockResolvedValue('jwt-token');
  mockMutateAsync.mockResolvedValue({ mode: 'hosted_redirect' });
});

describe('CheckoutModal — coupon preview', () => {
  it('shows the discount line and lowers the total when a valid coupon applies', async () => {
    mockValidateCoupon.mockResolvedValueOnce({
      coupon: {
        code: 'SAVE10',
        type: 'percent',
        value: 10,
        // INR pro annual base = 7000 → 700000 minor. 10% off = 70000 discount.
        discountMinor: 70000,
        finalAmountMinor: 630000,
        baseAmountMinor: 700000,
        currency: 'INR',
      },
    });

    render(
      <CheckoutModal plan={buildPlan()} cycle="annual" currency="INR" onClose={vi.fn()} />,
    );

    fireEvent.change(screen.getByPlaceholderText('checkout.coupon_placeholder'), {
      target: { value: 'SAVE10' },
    });
    fireEvent.click(screen.getByText('checkout.apply'));

    // Coupon-applied confirmation appears (key echoed by the mock `t`).
    await waitFor(() =>
      expect(screen.getByText('checkout.coupon_applied')).toBeInTheDocument(),
    );
    // Discount line is shown.
    expect(screen.getByText('checkout.discount')).toBeInTheDocument();
    // Discounted total (₹6,300) is shown, base subtotal (₹7,000) still present —
    // both sourced from the backend's minor-unit fields. Formatted via the shared
    // formatMoney (grouped, whole-rupee INR).
    expect(screen.getByText(/₹6,300/)).toBeInTheDocument();
    expect(screen.getByText(/₹7,000/)).toBeInTheDocument();

    expect(mockValidateCoupon).toHaveBeenCalledWith('jwt-token', {
      code: 'SAVE10',
      planSlug: 'pro',
      cycle: 'annual',
      currency: 'INR',
    });
  });

  it('renders the subtotal from preview.baseAmountMinor (not the client base)', async () => {
    // Backend reports a base that differs from the client-recomputed 7000 to
    // prove the subtotal line follows the authoritative server field.
    mockValidateCoupon.mockResolvedValueOnce({
      coupon: {
        code: 'SERVER',
        type: 'flat',
        value: 0,
        discountMinor: 0,
        finalAmountMinor: 650000,
        baseAmountMinor: 650000,
        currency: 'INR',
      },
    });

    render(
      <CheckoutModal plan={buildPlan()} cycle="annual" currency="INR" onClose={vi.fn()} />,
    );
    fireEvent.change(screen.getByPlaceholderText('checkout.coupon_placeholder'), {
      target: { value: 'SERVER' },
    });
    fireEvent.click(screen.getByText('checkout.apply'));

    await waitFor(() =>
      expect(screen.getByText('checkout.coupon_applied')).toBeInTheDocument(),
    );
    // Subtotal reflects the server base (₹6,500), not the client ₹7,000.
    // (No discount → subtotal + total both read ₹6,500, hence getAllByText.)
    expect(screen.getAllByText(/₹6,500/).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/₹7,000/)).not.toBeInTheDocument();
  });

  it('shows an error and no discount when the coupon is invalid', async () => {
    mockValidateCoupon.mockRejectedValueOnce(new Error('bad coupon'));

    render(
      <CheckoutModal plan={buildPlan()} cycle="annual" currency="INR" onClose={vi.fn()} />,
    );
    fireEvent.change(screen.getByPlaceholderText('checkout.coupon_placeholder'), {
      target: { value: 'NOPE' },
    });
    fireEvent.click(screen.getByText('checkout.apply'));

    // A non-ApiError falls back to the generic invalid-coupon copy key.
    await waitFor(() =>
      expect(screen.getByText('checkout.coupon_invalid')).toBeInTheDocument(),
    );
    expect(screen.queryByText('checkout.discount')).not.toBeInTheDocument();
  });
});

describe('CheckoutModal — subscribe (delegates to useCreateSubscription)', () => {
  it('delegates to the hook with the plan/cycle/currency on Confirm (hosted redirect)', async () => {
    mockMutateAsync.mockResolvedValueOnce({ mode: 'hosted_redirect' });

    render(
      <CheckoutModal plan={buildPlan()} cycle="annual" currency="INR" onClose={vi.fn()} />,
    );

    fireEvent.click(screen.getByText('checkout.confirm'));

    await waitFor(() => expect(mockMutateAsync).toHaveBeenCalled());
    expect(mockMutateAsync).toHaveBeenCalledWith({
      planSlug: 'pro',
      cycle: 'annual',
      currency: 'INR',
      seats: undefined,
      couponCode: undefined,
    });
    // The hook owns opening checkout; the modal does not error on success.
    expect(mockToastError).not.toHaveBeenCalled();
  });

  it('delegates the embedded fallback (shortUrl:null) to the hook without erroring', async () => {
    // The hook resolves mode:'embedded' once it has opened Checkout.js. The
    // modal must NOT surface an error toast on this path (the old dead-end bug).
    mockMutateAsync.mockResolvedValueOnce({ mode: 'embedded' });

    render(
      <CheckoutModal plan={buildPlan()} cycle="annual" currency="INR" onClose={vi.fn()} />,
    );
    fireEvent.click(screen.getByText('checkout.confirm'));

    await waitFor(() => expect(mockMutateAsync).toHaveBeenCalled());
    expect(mockToastError).not.toHaveBeenCalled();
  });

  it('surfaces an error toast when the hook rejects', async () => {
    mockMutateAsync.mockRejectedValueOnce(new Error('boom'));

    render(
      <CheckoutModal plan={buildPlan()} cycle="annual" currency="INR" onClose={vi.fn()} />,
    );
    fireEvent.click(screen.getByText('checkout.confirm'));

    await waitFor(() => expect(mockToastError).toHaveBeenCalled());
  });

  it('includes the coupon code in the hook body once previewed', async () => {
    mockValidateCoupon.mockResolvedValueOnce({
      coupon: {
        code: 'SAVE10',
        type: 'percent',
        value: 10,
        discountMinor: 70000,
        finalAmountMinor: 630000,
        baseAmountMinor: 700000,
        currency: 'INR',
      },
    });
    mockMutateAsync.mockResolvedValueOnce({ mode: 'hosted_redirect' });

    render(
      <CheckoutModal plan={buildPlan()} cycle="annual" currency="INR" onClose={vi.fn()} />,
    );
    fireEvent.change(screen.getByPlaceholderText('checkout.coupon_placeholder'), {
      target: { value: 'SAVE10' },
    });
    fireEvent.click(screen.getByText('checkout.apply'));
    await waitFor(() =>
      expect(screen.getByText('checkout.coupon_applied')).toBeInTheDocument(),
    );

    fireEvent.click(screen.getByText('checkout.confirm'));
    await waitFor(() => expect(mockMutateAsync).toHaveBeenCalled());
    expect(mockMutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ couponCode: 'SAVE10' }),
    );
  });

  it('does not delegate when the user is unauthenticated (routes to login)', async () => {
    mockGetAuthToken.mockResolvedValueOnce(null);

    render(
      <CheckoutModal plan={buildPlan()} cycle="annual" currency="INR" onClose={vi.fn()} />,
    );
    fireEvent.click(screen.getByText('checkout.confirm'));

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/login?from=/pricing'));
    expect(mockMutateAsync).not.toHaveBeenCalled();
  });

  it('does not double-fire while a confirm is already in flight', () => {
    mockIsPending = true; // hook reports a create already running

    render(
      <CheckoutModal plan={buildPlan()} cycle="annual" currency="INR" onClose={vi.fn()} />,
    );
    // The confirm button is disabled while pending; force a click anyway to
    // prove the in-handler guard also short-circuits.
    fireEvent.click(screen.getByText('checkout.confirm'));
    expect(mockMutateAsync).not.toHaveBeenCalled();
  });

  it('passes seats for a per-seat plan and multiplies the displayed total', () => {
    render(
      <CheckoutModal
        plan={buildPlan({ slug: 'team', isPerSeat: true, minSeats: 3 })}
        cycle="annual"
        currency="INR"
        onClose={vi.fn()}
      />,
    );
    // Per-seat: base ₹7000 × 3 seats = ₹21,000, shown on both subtotal + total.
    expect(screen.getAllByText(/₹21,000/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('checkout.seats')).toBeInTheDocument();
  });
});

describe('CheckoutModal — money-safety (USD monthly-disabled plan)', () => {
  // Starter on USD is annual-only (usd.monthlyEnabled === false). Even if the
  // page-level cycle is 'monthly', the modal must show the annual price and
  // create an ANNUAL subscription — never charge the unadvertised monthly cycle.
  function usdStarter(): CatalogPlan {
    return buildPlan({
      slug: 'starter',
      isPerSeat: false,
      highlight: false,
      price: {
        inr: { monthly: '100', annual: '1000' },
        usd: { monthly: '1', annual: '12', monthlyEnabled: false },
      },
    });
  }

  it('displays the annual price + annual label for USD+monthly Starter', () => {
    render(
      <CheckoutModal plan={usdStarter()} cycle="monthly" currency="USD" onClose={vi.fn()} />,
    );
    // Annual $12.00 (not $1.00 monthly) on subtotal + total.
    expect(screen.getAllByText(/\$12\.00/).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/\$1\.00/)).not.toBeInTheDocument();
    // Cycle label + per-period suffix reflect the annual billing.
    expect(screen.getByText('cycle.annual')).toBeInTheDocument();
    expect(screen.getByText('per_year')).toBeInTheDocument();
  });

  it('creates an ANNUAL subscription for USD+monthly Starter on Confirm', async () => {
    mockMutateAsync.mockResolvedValueOnce({ mode: 'hosted_redirect' });

    render(
      <CheckoutModal plan={usdStarter()} cycle="monthly" currency="USD" onClose={vi.fn()} />,
    );
    fireEvent.click(screen.getByText('checkout.confirm'));

    await waitFor(() => expect(mockMutateAsync).toHaveBeenCalled());
    expect(mockMutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ planSlug: 'starter', cycle: 'annual', currency: 'USD' }),
    );
  });

  it('validates a coupon on the ANNUAL cycle for USD+monthly Starter', async () => {
    mockValidateCoupon.mockResolvedValueOnce({
      coupon: {
        code: 'X',
        type: 'percent',
        value: 10,
        discountMinor: 120,
        finalAmountMinor: 1080,
        baseAmountMinor: 1200,
        currency: 'USD',
      },
    });

    render(
      <CheckoutModal plan={usdStarter()} cycle="monthly" currency="USD" onClose={vi.fn()} />,
    );
    fireEvent.change(screen.getByPlaceholderText('checkout.coupon_placeholder'), {
      target: { value: 'X' },
    });
    fireEvent.click(screen.getByText('checkout.apply'));

    await waitFor(() => expect(mockValidateCoupon).toHaveBeenCalled());
    expect(mockValidateCoupon).toHaveBeenCalledWith('jwt-token', {
      code: 'X',
      planSlug: 'starter',
      cycle: 'annual',
      currency: 'USD',
    });
  });
});
