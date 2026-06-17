// Checkout feature hooks (PRD-07 billing — T-182).
//
// Wires plan selection → Razorpay checkout for a signed-in user. Two surfaces:
//
//   useCreateSubscription() — TanStack mutation. Calls POST /api/billing/
//     subscriptions, then OPENS the checkout:
//       1. Primary: if `checkout.shortUrl` is present → window.location.assign
//          to Razorpay's hosted checkout. Simplest + most robust (no script
//          dependency, survives ad-blockers that nuke checkout.js, works on
//          the first paint). This is the path the backend is built around.
//       2. Fallback: if `shortUrl` is null → lazy-load Razorpay Checkout.js and
//          open the embedded modal bound to `subscription_id`. Activation is
//          STILL webhook-driven on our backend (the handler does not flip the
//          plan synchronously) — so on the modal's success/dismiss we just
//          route the user to the /billing return surface, which polls
//          entitlements until the webhook lands.
//
//   useCouponPreview() — debounced live discount preview via POST /api/billing/
//     coupons/validate. Returns the preview + a loading/error state so the
//     checkout panel can render base/discount/final as the user types, without
//     a manual "Apply" round-trip on every keystroke.
//
// Money-safety: every amount the backend returns is in the currency's MINOR
// unit (paise / cents). We never do float math on user money here — the
// breakdown UI consumes `*Minor` fields verbatim.
//
// Secret-safety: only `keyId` (the public Razorpay key) is ever used
// client-side. The key secret never leaves the backend.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { useDebounce } from '@/hooks/useDebounce';
import {
  createSubscription,
  validateCoupon,
  verifyCheckout,
  type Currency,
  type CouponPreview,
} from '@/lib/billingApi';

export type CheckoutSlug = 'starter' | 'pro' | 'team';
export type Cycle = 'monthly' | 'annual';

const RZP_SCRIPT_SRC = 'https://checkout.razorpay.com/v1/checkout.js';

/** Where the user lands after checkout so /billing can run the activating poll. */
const RETURN_PATH = '/billing?checkout=success';
const PENDING_PATH = '/billing?checkout=pending';

// ── Razorpay Checkout.js types (the embedded fallback only) ────────────────────
// Minimal surface — we only use what the subscription flow needs. The script
// attaches `window.Razorpay` once loaded. Shape verified against the Razorpay
// web-integration docs (subscriptions use `subscription_id`, success handler
// receives `razorpay_payment_id` / `razorpay_subscription_id` / signature).
interface RazorpaySuccessResponse {
  razorpay_payment_id: string;
  razorpay_subscription_id?: string;
  razorpay_signature?: string;
}
interface RazorpayOptions {
  key: string;
  subscription_id: string;
  name: string;
  description?: string;
  handler: (response: RazorpaySuccessResponse) => void;
  modal?: { ondismiss?: () => void };
  theme?: { color?: string };
}
interface RazorpayInstance {
  open: () => void;
  on?: (event: string, cb: (err: unknown) => void) => void;
}
type RazorpayConstructor = new (options: RazorpayOptions) => RazorpayInstance;
interface RazorpayWindow extends Window {
  Razorpay?: RazorpayConstructor;
}

/** Lazy-load Checkout.js once; resolve with the constructor. Cached per page. */
let scriptPromise: Promise<RazorpayConstructor> | null = null;
export function loadRazorpayCheckout(): Promise<RazorpayConstructor> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('NO_WINDOW'));
  }
  const w = window as RazorpayWindow;
  if (w.Razorpay) return Promise.resolve(w.Razorpay);
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise<RazorpayConstructor>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${RZP_SCRIPT_SRC}"]`,
    );
    const onLoad = () => {
      const ctor = (window as RazorpayWindow).Razorpay;
      if (ctor) resolve(ctor);
      else reject(new Error('RAZORPAY_SCRIPT_INVALID'));
    };
    if (existing) {
      existing.addEventListener('load', onLoad, { once: true });
      existing.addEventListener('error', () => reject(new Error('RAZORPAY_SCRIPT_FAILED')), {
        once: true,
      });
      return;
    }
    const script = document.createElement('script');
    script.src = RZP_SCRIPT_SRC;
    script.async = true;
    script.onload = onLoad;
    script.onerror = () => {
      script.remove(); // remove dead tag so the next call can attach a fresh one
      scriptPromise = null; // allow a retry on a later attempt
      reject(new Error('RAZORPAY_SCRIPT_FAILED'));
    };
    document.body.appendChild(script);
  });
  return scriptPromise;
}

export interface CreateSubscriptionArgs {
  planSlug: CheckoutSlug;
  cycle: Cycle;
  currency: Currency;
  seats?: number;
  couponCode?: string;
}

/**
 * Result of a successful create+open. The mutation resolves AFTER the checkout
 * surface is opened (hosted redirect fired, or the embedded modal launched).
 * `mode` lets the caller decide what to render next — a hosted redirect unmounts
 * the page so there's nothing more to do; the embedded modal stays in-app.
 */
export interface CreateSubscriptionResult {
  mode: 'hosted_redirect' | 'embedded';
}

/**
 * Create a Razorpay subscription and open the checkout.
 *
 * @param onNavigate  Injected navigation (default: hard `window.location.assign`).
 *   The pricing flow passes React Router's `navigate` so the embedded-modal
 *   return stays a client transition. Hosted redirects always use assign().
 */
export function useCreateSubscription(opts?: {
  navigate?: (to: string) => void;
}) {
  const { getAuthToken } = useAuth();
  const navigate = opts?.navigate;
  const queryClient = useQueryClient();

  return useMutation<CreateSubscriptionResult, Error, CreateSubscriptionArgs>({
    mutationFn: async (args) => {
      const token = await getAuthToken();
      if (!token) throw new Error('UNAUTHORIZED');

      const { checkout } = await createSubscription(token, {
        planSlug: args.planSlug,
        cycle: args.cycle,
        currency: args.currency,
        seats: args.seats,
        couponCode: args.couponCode,
      });

      // Primary path: hosted checkout. Robust, no script dependency.
      if (checkout.shortUrl) {
        window.location.assign(checkout.shortUrl);
        return { mode: 'hosted_redirect' };
      }

      // Fallback: embedded Checkout.js bound to the subscription id.
      const Razorpay = await loadRazorpayCheckout();
      await new Promise<void>((resolve, reject) => {
        let settled = false;
        const finish = (to: string) => {
          if (settled) return;
          settled = true;
          // Activation is webhook-driven; route to the polling return surface.
          if (navigate) navigate(to);
          else window.location.assign(to);
          resolve();
        };
        // R1.3: on a checkout success we hold the signed return params, so we can
        // verify+activate synchronously (POST /api/billing/verify) and refresh the
        // plan BEFORE routing — the upgrade then shows instantly instead of waiting
        // for the webhook. Best-effort: any failure falls through to finish(), and
        // the webhook + /billing polling remain the authoritative backstop.
        const onSuccess = async (resp: RazorpaySuccessResponse) => {
          try {
            if (resp.razorpay_subscription_id && resp.razorpay_signature) {
              const token = await getAuthToken();
              if (token) {
                await verifyCheckout(token, {
                  razorpay_payment_id: resp.razorpay_payment_id,
                  razorpay_subscription_id: resp.razorpay_subscription_id,
                  razorpay_signature: resp.razorpay_signature,
                });
                // Refresh every plan surface at once: header + AI shells read
                // ['me']; billing/pricing read ['me','entitlements'] — both share
                // the ['me'] prefix, so one invalidation covers them.
                await queryClient.invalidateQueries({ queryKey: ['me'] });
              }
            }
          } catch {
            // Swallow — webhook + polling reconcile the plan regardless.
          } finally {
            finish(RETURN_PATH);
          }
        };
        try {
          const rzp = new Razorpay({
            key: checkout.keyId,
            subscription_id: checkout.razorpaySubscriptionId,
            name: 'Nexvert',
            handler: (resp) => {
              void onSuccess(resp);
            },
            modal: { ondismiss: () => finish(PENDING_PATH) },
          });
          rzp.on?.('payment.failed', () => finish(PENDING_PATH));
          rzp.open();
        } catch (e) {
          reject(e instanceof Error ? e : new Error('RAZORPAY_OPEN_FAILED'));
        }
      });
      return { mode: 'embedded' };
    },
  });
}

export interface CouponPreviewState {
  preview: CouponPreview | null;
  isLoading: boolean;
  /** Backend error CODE (e.g. COUPON_INVALID) for `t(['errors.<CODE>', …])`. */
  errorCode: string | null;
}

/**
 * Debounced live coupon preview. Feed it the raw input value; it validates
 * `validateCoupon` ~400ms after the user stops typing and exposes the discount
 * preview + loading/error. Empty input clears the preview (no request).
 */
export function useCouponPreview(args: {
  code: string;
  planSlug: CheckoutSlug;
  cycle: Cycle;
  currency: Currency;
  /** Skip validation entirely (e.g. modal closed). */
  enabled?: boolean;
}): CouponPreviewState {
  const { getAuthToken } = useAuth();
  const debounced = useDebounce(args.code.trim(), 400);
  const enabled = args.enabled ?? true;

  const [state, setState] = useState<CouponPreviewState>({
    preview: null,
    isLoading: false,
    errorCode: null,
  });

  // Guard against out-of-order responses: only the latest request commits.
  const reqId = useRef(0);

  // Re-validate when the debounced code OR the plan/cycle/currency change
  // (the discount math is plan/cycle/currency-scoped on the backend).
  const key = useMemo(
    () => `${debounced}|${args.planSlug}|${args.cycle}|${args.currency}|${enabled}`,
    [debounced, args.planSlug, args.cycle, args.currency, enabled],
  );

  useEffect(() => {
    const id = ++reqId.current;
    if (!enabled || !debounced) {
      setState({ preview: null, isLoading: false, errorCode: null });
      return;
    }
    setState((s) => ({ ...s, isLoading: true, errorCode: null }));
    let cancelled = false;
    (async () => {
      try {
        const token = await getAuthToken();
        if (!token) throw new Error('UNAUTHORIZED');
        const { coupon } = await validateCoupon(token, {
          code: debounced,
          planSlug: args.planSlug,
          cycle: args.cycle,
          currency: args.currency,
        });
        if (cancelled || id !== reqId.current) return;
        setState({ preview: coupon, isLoading: false, errorCode: null });
      } catch (e) {
        if (cancelled || id !== reqId.current) return;
        const code = extractErrorCode(e);
        setState({ preview: null, isLoading: false, errorCode: code });
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return state;
}

/** Pull the canonical backend error code off an ApiError-shaped throwable. */
function extractErrorCode(e: unknown): string {
  if (e && typeof e === 'object' && 'code' in e && typeof (e as { code: unknown }).code === 'string') {
    return (e as { code: string }).code;
  }
  return 'COUPON_INVALID';
}
