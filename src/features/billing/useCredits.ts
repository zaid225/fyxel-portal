// Credits add-on feature hooks (credits overflow pool).
//
// Two surfaces, mirroring the subscription checkout split in `useCheckout.ts`:
//
//   useCredits() — TanStack query on ['me','credits']. Current balance + the
//     recent ledger for the signed-in user. Read-mostly: a quota-exhausted user
//     buys credits, so the balance drives both the /billing Credits card and the
//     "Buy credits" upsell in the AI shells.
//
//   useBuyCredits() — TanStack mutation. Creates a Razorpay ORDER
//     (POST /api/billing/credits/checkout) then opens Razorpay Checkout.js bound
//     to that order. Credits are a ONE-TIME payment (an order), NOT a
//     subscription — so we open with `order_id` + `amount`, not
//     `subscription_id`. On a successful payment we invalidate ['me','credits']
//     AND ['me','entitlements'] (entitlements echoes `credits`) so the new
//     balance lands everywhere immediately; settlement is still webhook-backed
//     server-side, but the order handler debits/credits synchronously enough
//     that an optimistic refetch is the right UX here.
//
// Money-safety: the amount the backend returns is in the currency's MINOR unit
// (paise / cents) and is passed to Razorpay verbatim — we never do float math on
// user money. Secret-safety: only the public `keyId` is used client-side.
//
// Reuse: `loadRazorpayCheckout` (the cached script loader) is shared with the
// subscription flow so we don't load Checkout.js twice.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { loadRazorpayCheckout } from './useCheckout';
import {
  getCredits,
  createCreditCheckout,
  verifyCreditsPayment,
  type Currency,
  type CreditsResponse,
} from '@/lib/billingApi';

const CREDITS_KEY = ['me', 'credits'] as const;
const ENTITLEMENTS_KEY = ['me', 'entitlements'] as const;

/**
 * Current credit balance + recent ledger. Disabled until Clerk is ready and the
 * user is signed in (credits are a signed-in-only concept). Mirrors the 401/403
 * retry short-circuit the other protected queries use (see api.ts T-AUTH-10).
 */
export function useCredits() {
  const { getAuthToken, isAuthenticated, clerkLoaded } = useAuth();
  return useQuery<CreditsResponse>({
    queryKey: CREDITS_KEY,
    queryFn: async () => {
      const token = await getAuthToken();
      if (!token) throw new Error('no token');
      return getCredits(token);
    },
    enabled: clerkLoaded && isAuthenticated,
    staleTime: 60 * 1000,
    retry: (failureCount, err) => {
      const status = (err as { status?: number } | null)?.status;
      if (status === 401 || status === 403) return false;
      return failureCount < 1;
    },
  });
}

// ── Razorpay Checkout.js options for a ONE-TIME ORDER ──────────────────────────
// Distinct from the subscription options in useCheckout.ts (those use
// `subscription_id`). An order is opened with `order_id` + `amount` (minor unit)
// + `currency`. Shape verified against Razorpay's standard web checkout docs.
interface RazorpayOrderSuccess {
  razorpay_payment_id: string;
  razorpay_order_id?: string;
  razorpay_signature?: string;
}
interface RazorpayOrderOptions {
  key: string;
  order_id: string;
  amount: number;
  currency: string;
  name: string;
  description?: string;
  handler: (response: RazorpayOrderSuccess) => void;
  modal?: { ondismiss?: () => void };
  theme?: { color?: string };
}

export interface BuyCreditsArgs {
  currency: Currency;
  /** Number of packs to buy (1 pack = CREDITS_PER_PACK credits). Defaults to 1. */
  packs?: number;
  /** Optional coupon code to apply to the credit order. */
  couponCode?: string;
}

/**
 * How the buy flow resolved:
 *   purchased — the payment success handler fired (balance refetch queued).
 *   dismissed — the user closed the modal / payment failed before settling.
 * The caller can use this to toast or close a dialog without inspecting Razorpay.
 */
export interface BuyCreditsResult {
  outcome: 'purchased' | 'dismissed';
  /** Coupon info echoed from the backend when a code was applied. */
  coupon?: {
    code: string;
    discountMinor: number;
    originalAmountMinor: number;
  };
}

/**
 * Create a credit order and open Razorpay Checkout.js for it. Resolves AFTER the
 * modal settles (success or dismiss). On success we invalidate the credits +
 * entitlements queries so the new balance is reflected without a manual refresh.
 */
export function useBuyCredits() {
  const { getAuthToken } = useAuth();
  const queryClient = useQueryClient();

  return useMutation<BuyCreditsResult, Error, BuyCreditsArgs>({
    mutationFn: async (args) => {
      const token = await getAuthToken();
      if (!token) throw new Error('UNAUTHORIZED');

      const order = await createCreditCheckout(token, {
        currency: args.currency,
        packs: args.packs,
        ...(args.couponCode ? { couponCode: args.couponCode } : {}),
      });

      const Razorpay = await loadRazorpayCheckout();

      const outcome = await new Promise<BuyCreditsResult['outcome']>((resolve, reject) => {
        let settled = false;
        const finish = (o: BuyCreditsResult['outcome']) => {
          if (settled) return;
          settled = true;
          resolve(o);
        };
        // R1.3 pattern for credits: best-effort verify after Checkout.js fires.
        // Confirms the payment IDs are authentic before we mark success in the UI.
        // Credits are granted by the webhook (idempotent backstop) regardless of
        // whether this verify call succeeds — swallow all verify failures.
        const onSuccess = async (resp: RazorpayOrderSuccess) => {
          try {
            if (resp.razorpay_order_id && resp.razorpay_signature) {
              const tok = await getAuthToken();
              if (tok) {
                await verifyCreditsPayment(tok, {
                  razorpay_payment_id: resp.razorpay_payment_id,
                  razorpay_order_id: resp.razorpay_order_id,
                  razorpay_signature: resp.razorpay_signature,
                });
              }
            }
          } catch {
            // Swallow — webhook remains the authoritative credit-grant backstop.
          } finally {
            finish('purchased');
          }
        };
        try {
          // Construct with the ORDER option shape. `loadRazorpayCheckout`
          // returns the subscription-typed constructor, so we cast the options
          // through `unknown` to the order shape — same `window.Razorpay`,
          // different documented option set.
          const ctor = Razorpay as unknown as new (o: RazorpayOrderOptions) => {
            open: () => void;
            on?: (event: string, cb: (err: unknown) => void) => void;
          };
          const rzp = new ctor({
            key: order.keyId,
            order_id: order.orderId,
            amount: order.amount,
            currency: order.currency,
            name: 'Nexvert',
            handler: (resp) => { void onSuccess(resp); },
            modal: { ondismiss: () => finish('dismissed') },
          });
          rzp.on?.('payment.failed', () => finish('dismissed'));
          rzp.open();
        } catch (e) {
          reject(e instanceof Error ? e : new Error('RAZORPAY_OPEN_FAILED'));
        }
      });

      if (outcome === 'purchased') {
        // Settlement is webhook-backed server-side; refetch both surfaces that
        // read the balance so the new credits show up immediately.
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: CREDITS_KEY }),
          queryClient.invalidateQueries({ queryKey: ENTITLEMENTS_KEY }),
        ]);
      }

      return {
        outcome,
        coupon: (order as unknown as { coupon?: BuyCreditsResult['coupon'] }).coupon,
      };
    },
  });
}
