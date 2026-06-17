// Tests for useCheckout (PRD-07 billing — T-182).
//
// Pins the two checkout-open paths + the money/secret safety contract:
//   1. Hosted redirect (shortUrl present) → window.location.assign(shortUrl).
//      No Checkout.js script is ever loaded.
//   2. Embedded fallback (shortUrl null) → loadRazorpayCheckout() runs and the
//      Razorpay constructor is invoked with ONLY the public keyId (never a
//      secret) + the subscription_id, and opening routes to the polling return.
//   3. useCouponPreview debounces and exposes the discount preview.
//
// `@/lib/billingApi` (network) and `@/hooks/useAuth` (Clerk token) are mocked
// at the module boundary so we test the hook contract, not the wire.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

const mockCreateSubscription = vi.fn();
const mockValidateCoupon = vi.fn();
const mockVerifyCheckout = vi.fn();

vi.mock('@/lib/billingApi', () => ({
  createSubscription: (...args: unknown[]) => mockCreateSubscription(...args),
  validateCoupon: (...args: unknown[]) => mockValidateCoupon(...args),
  verifyCheckout: (...args: unknown[]) => mockVerifyCheckout(...args),
}));

const mockGetAuthToken = vi.fn();
vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ getAuthToken: mockGetAuthToken }),
}));

import {
  useCreateSubscription,
  useCouponPreview,
  loadRazorpayCheckout,
} from './useCheckout';

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

const assignSpy = vi.fn();

beforeEach(() => {
  mockCreateSubscription.mockReset();
  mockValidateCoupon.mockReset();
  mockVerifyCheckout.mockReset();
  mockVerifyCheckout.mockResolvedValue({ activated: true, status: 'active', entitlements: {} });
  mockGetAuthToken.mockReset();
  mockGetAuthToken.mockResolvedValue('jwt-token');
  assignSpy.mockReset();
  // jsdom's location.assign warns; route it through a spy via vi.stubGlobal so
  // the rest of the location object stays a real jsdom Location (RTL's DOM
  // cleanup + React internals keep working between tests).
  vi.stubGlobal('location', { ...window.location, assign: assignSpy, href: 'http://localhost/' });
  // Reset any Checkout.js script the embedded path may have appended.
  delete (window as unknown as { Razorpay?: unknown }).Razorpay;
  document
    .querySelectorAll('script[src="https://checkout.razorpay.com/v1/checkout.js"]')
    .forEach((s) => s.remove());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useCreateSubscription — hosted redirect path', () => {
  it('redirects to checkout.shortUrl via window.location.assign and never loads Checkout.js', async () => {
    mockCreateSubscription.mockResolvedValueOnce({
      checkout: {
        userSubscriptionId: 'usub_1',
        razorpaySubscriptionId: 'sub_rzp_1',
        shortUrl: 'https://rzp.io/i/hosted123',
        status: 'created',
        keyId: 'rzp_test_public_key',
      },
    });

    const { result } = renderHook(() => useCreateSubscription(), { wrapper });

    let res: { mode: string } | undefined;
    await act(async () => {
      res = await result.current.mutateAsync({
        planSlug: 'pro',
        cycle: 'annual',
        currency: 'INR',
      });
    });

    expect(res?.mode).toBe('hosted_redirect');
    expect(assignSpy).toHaveBeenCalledWith('https://rzp.io/i/hosted123');
    // No Checkout.js script element should have been appended.
    expect(
      document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]'),
    ).toBeNull();
  });

  it('forwards the request body (plan, cycle, currency, coupon) to createSubscription', async () => {
    mockCreateSubscription.mockResolvedValueOnce({
      checkout: { shortUrl: 'https://rzp.io/i/x', keyId: 'k', razorpaySubscriptionId: 's' },
    });
    const { result } = renderHook(() => useCreateSubscription(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({
        planSlug: 'starter',
        cycle: 'monthly',
        currency: 'INR',
        couponCode: 'SAVE10',
      });
    });
    expect(mockCreateSubscription).toHaveBeenCalledWith('jwt-token', {
      planSlug: 'starter',
      cycle: 'monthly',
      currency: 'INR',
      seats: undefined,
      couponCode: 'SAVE10',
    });
  });
});

describe('useCreateSubscription — embedded fallback (null shortUrl)', () => {
  it('loads Checkout.js and opens Razorpay with ONLY the public keyId + subscription_id', async () => {
    mockCreateSubscription.mockResolvedValueOnce({
      checkout: {
        userSubscriptionId: 'usub_2',
        razorpaySubscriptionId: 'sub_rzp_2',
        shortUrl: null,
        status: 'created',
        keyId: 'rzp_test_public_key',
      },
    });

    // Capture the options the constructor is built with. We pre-attach
    // window.Razorpay so loadRazorpayCheckout() resolves synchronously without
    // touching document.body.appendChild (which React/RTL also use).
    let capturedOptions: Record<string, unknown> | null = null;
    const open = vi.fn();
    const on = vi.fn();
    const RazorpayCtor = vi.fn(function (this: unknown, options: Record<string, unknown>) {
      capturedOptions = options;
      return { open, on };
    });
    (window as unknown as { Razorpay: unknown }).Razorpay = RazorpayCtor;

    const navigate = vi.fn();
    const { result } = renderHook(() => useCreateSubscription({ navigate }), { wrapper });

    // Kick off the mutation; the embedded path resolves only after the success
    // handler fires, so we hold the promise and drive the handler below.
    let res: { mode: string } | undefined;
    let mutation: Promise<{ mode: string }> | undefined;
    await act(async () => {
      mutation = result.current.mutateAsync({
        planSlug: 'pro',
        cycle: 'annual',
        currency: 'INR',
      });
      await waitFor(() => expect(open).toHaveBeenCalled());
      (capturedOptions!.handler as (r: unknown) => void)({ razorpay_payment_id: 'pay_1' });
      res = await mutation;
    });

    expect(res?.mode).toBe('embedded');
    expect(RazorpayCtor).toHaveBeenCalledTimes(1);
    expect(capturedOptions).toMatchObject({
      key: 'rzp_test_public_key',
      subscription_id: 'sub_rzp_2',
    });
    // Secret-safety: the only credential passed is the public keyId.
    const optKeys = Object.keys(capturedOptions!);
    expect(optKeys).toContain('key');
    expect(optKeys).not.toContain('keySecret');
    expect(optKeys).not.toContain('key_secret');
    expect(JSON.stringify(capturedOptions)).not.toContain('secret');
    // The success handler routes to the polling return surface.
    expect(navigate).toHaveBeenCalledWith('/billing?checkout=success');
  });

  it('R1.3: verifies the signed return synchronously before routing to the success surface', async () => {
    mockCreateSubscription.mockResolvedValueOnce({
      checkout: {
        userSubscriptionId: 'usub_v',
        razorpaySubscriptionId: 'sub_rzp_v',
        shortUrl: null,
        status: 'created',
        keyId: 'rzp_test_public_key',
      },
    });

    let capturedOptions: Record<string, unknown> | null = null;
    const open = vi.fn();
    const RazorpayCtor = vi.fn(function (this: unknown, options: Record<string, unknown>) {
      capturedOptions = options;
      return { open, on: vi.fn() };
    });
    (window as unknown as { Razorpay: unknown }).Razorpay = RazorpayCtor;

    const navigate = vi.fn();
    const { result } = renderHook(() => useCreateSubscription({ navigate }), { wrapper });

    await act(async () => {
      const mutation = result.current.mutateAsync({ planSlug: 'pro', cycle: 'annual', currency: 'INR' });
      await waitFor(() => expect(open).toHaveBeenCalled());
      // A real signed success carries the subscription id + signature.
      (capturedOptions!.handler as (r: unknown) => void)({
        razorpay_payment_id: 'pay_v',
        razorpay_subscription_id: 'sub_rzp_v',
        razorpay_signature: 'sig_v',
      });
      await mutation;
    });

    expect(mockVerifyCheckout).toHaveBeenCalledWith('jwt-token', {
      razorpay_payment_id: 'pay_v',
      razorpay_subscription_id: 'sub_rzp_v',
      razorpay_signature: 'sig_v',
    });
    expect(navigate).toHaveBeenCalledWith('/billing?checkout=success');
  });

  it('still routes to success when sync verify fails (webhook is the backstop)', async () => {
    mockCreateSubscription.mockResolvedValueOnce({
      checkout: { shortUrl: null, keyId: 'pub', razorpaySubscriptionId: 'sub_err' },
    });
    mockVerifyCheckout.mockRejectedValueOnce(new Error('VERIFY_FAILED'));

    let capturedOptions: Record<string, unknown> | null = null;
    const open = vi.fn();
    const RazorpayCtor = vi.fn(function (options: Record<string, unknown>) {
      capturedOptions = options;
      return { open, on: vi.fn() };
    });
    (window as unknown as { Razorpay: unknown }).Razorpay = RazorpayCtor;

    const navigate = vi.fn();
    const { result } = renderHook(() => useCreateSubscription({ navigate }), { wrapper });

    await act(async () => {
      const mutation = result.current.mutateAsync({ planSlug: 'pro', cycle: 'annual', currency: 'INR' });
      await waitFor(() => expect(open).toHaveBeenCalled());
      (capturedOptions!.handler as (r: unknown) => void)({
        razorpay_payment_id: 'pay_err',
        razorpay_subscription_id: 'sub_err',
        razorpay_signature: 'sig_err',
      });
      await mutation;
    });

    expect(mockVerifyCheckout).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith('/billing?checkout=success');
  });

  it('routes to the pending return surface when the modal is dismissed', async () => {
    mockCreateSubscription.mockResolvedValueOnce({
      checkout: { shortUrl: null, keyId: 'pub', razorpaySubscriptionId: 'sub_3' },
    });

    let capturedOptions: Record<string, unknown> | null = null;
    const RazorpayCtor = vi.fn(function (options: Record<string, unknown>) {
      capturedOptions = options;
      return { open: vi.fn(), on: vi.fn() };
    });
    (window as unknown as { Razorpay: unknown }).Razorpay = RazorpayCtor;

    const navigate = vi.fn();
    const { result } = renderHook(() => useCreateSubscription({ navigate }), { wrapper });

    await act(async () => {
      const p = result.current.mutateAsync({ planSlug: 'pro', cycle: 'annual', currency: 'INR' });
      await waitFor(() => expect(capturedOptions).not.toBeNull());
      (capturedOptions!.modal as { ondismiss: () => void }).ondismiss();
      await p;
    });

    expect(navigate).toHaveBeenCalledWith('/billing?checkout=pending');
  });
});

describe('loadRazorpayCheckout', () => {
  it('resolves immediately when window.Razorpay is already present (no new script)', async () => {
    const ctor = vi.fn();
    (window as unknown as { Razorpay: unknown }).Razorpay = ctor;
    const resolved = await loadRazorpayCheckout();
    expect(resolved).toBe(ctor);
    expect(
      document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]'),
    ).toBeNull();
  });
});

describe('useCouponPreview', () => {
  it('debounces, validates, and exposes the discount preview', async () => {
    mockValidateCoupon.mockResolvedValue({
      coupon: {
        code: 'SAVE10',
        type: 'percent',
        value: 10,
        discountMinor: 1200,
        finalAmountMinor: 10800,
        baseAmountMinor: 12000,
        currency: 'INR',
      },
    });

    const { result } = renderHook(
      () =>
        useCouponPreview({
          code: 'SAVE10',
          planSlug: 'pro',
          cycle: 'annual',
          currency: 'INR',
        }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.preview?.code).toBe('SAVE10'));
    expect(result.current.preview?.discountMinor).toBe(1200);
    expect(result.current.errorCode).toBeNull();
    expect(mockValidateCoupon).toHaveBeenCalledWith('jwt-token', {
      code: 'SAVE10',
      planSlug: 'pro',
      cycle: 'annual',
      currency: 'INR',
    });
  });

  it('surfaces the backend error CODE and clears the preview on an invalid coupon', async () => {
    mockValidateCoupon.mockRejectedValue(Object.assign(new Error('nope'), { code: 'COUPON_EXPIRED' }));

    const { result } = renderHook(
      () => useCouponPreview({ code: 'OLD', planSlug: 'pro', cycle: 'annual', currency: 'INR' }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.errorCode).toBe('COUPON_EXPIRED'));
    expect(result.current.preview).toBeNull();
  });

  it('makes no request and clears state for empty input', async () => {
    const { result } = renderHook(
      () => useCouponPreview({ code: '   ', planSlug: 'pro', cycle: 'annual', currency: 'INR' }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(mockValidateCoupon).not.toHaveBeenCalled();
    expect(result.current.preview).toBeNull();
  });
});
