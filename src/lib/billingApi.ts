// Billing API client (fyxel-backend). Talks to the Hono backend (NOT the node
// media app): the public plan catalog + the signed-in user's entitlements. Reuses
// the shared `api` wrapper (relative /api/* paths → backend via VITE_API_BASE_URL
// or the Vite dev proxy).
import { api } from './api';

export type Currency = 'INR' | 'USD';
export type PlanSlug = 'free' | 'starter' | 'pro' | 'pro_plus' | 'team';

export interface PlanPriceSet {
  inr: { monthly: string; annual: string };
  usd: { monthly: string; annual: string; monthlyEnabled: boolean };
}

export interface PlanLimits {
  aiRunsPerDay: number;
  aiRunsPerMonth: number;
  premiumAiRunsPerMonth: number;
  runsPerDay: number;
  maxFileSizeBytes: number | null;
  maxBatch: number;
  videoMinutesPerMonth: number;
  maxVideoHeight: number | null;
  draftsMax: number;
  outputRetentionHours: number;
  maxConcurrentRuns: number;
  priorityQueue: boolean;
  sharingEnabled: boolean;
  watermarkExports: boolean;
  teamSeats: number;
  apiAccess: boolean;
  /**
   * Blog entitlements (PRD blog surfacing). Optional because the backend adds
   * these to the plan-limits projection in a parallel Worker deploy — older
   * cached `/api/billing/plans` payloads omit them, so the pricing page
   * feature-detects each field and simply drops the bullet when absent.
   *   - `blogPostsPerMonth`: -1 = unlimited, 0/absent = no blog bullet.
   *   - `blogProPresentation`: pro layouts + pro themes (custom Google Fonts
   *     are FREE for every tier and are NOT gated by this flag).
   *   - `blogAiImagesPerDay`: 0/absent = AI blog images not included.
   *   - `blogScheduling`: schedule posts to publish later.
   */
  blogPostsPerMonth?: number;
  blogProPresentation?: boolean;
  blogAiImagesPerDay?: number;
  blogScheduling?: boolean;
}

export interface CatalogPlan {
  slug: PlanSlug;
  name: string;
  description: string | null;
  orderIndex: number;
  isPerSeat: boolean;
  highlight: boolean;
  minSeats: number;
  price: PlanPriceSet;
  limits: PlanLimits;
}

/**
 * Resolve the cycle a plan can actually be billed on for a given currency.
 *
 * Some plans disable monthly billing on USD (`price.usd.monthlyEnabled === false`)
 * and are sold annual-only there — e.g. Starter on USD shows $12/yr, not $1/mo.
 * This is the SINGLE source of truth for that rule: the pricing card and the
 * checkout modal must both call it so the displayed price and the
 * `createSubscription` body can never diverge (a mismatch mischarges the user).
 */
export function effectiveCycle(
  plan: CatalogPlan,
  cycle: 'monthly' | 'annual',
  currency: Currency,
): 'monthly' | 'annual' {
  if (currency === 'USD' && plan.price.usd.monthlyEnabled === false) return 'annual';
  return cycle;
}

export interface PlansResponse {
  geo: { country: string | null; suggestedCurrency: Currency };
  plans: CatalogPlan[];
}

export function getPlans(): Promise<PlansResponse> {
  // Public endpoint — no token.
  return api.get<PlansResponse>('/api/billing/plans');
}

export interface Entitlements {
  planSlug: PlanSlug;
  planName: string;
  status: string;
  isPaid: boolean;
  isPerSeat: boolean;
  currentPeriodEnd: string | null;
  aiRunsPerDay: number;
  aiRunsPerMonth: number;
  premiumAiRunsPerMonth: number;
  videoMinutesPerMonth: number;
  maxFileSizeBytes: number | null;
  draftsMax: number;
  sharingEnabled: boolean;
  priorityQueue: boolean;
  videoEnabled: boolean;
  /**
   * True for Pro / Pro+ / Team — gates the Google Drive integration UI.
   * The backend leaves `/api/drive/status` + `/disconnect` open even when
   * false (so a downgraded user can still see + remove an existing
   * connection), but rejects connect/import/export with `DRIVE_PLAN_REQUIRED`.
   * Optional so older cached `/api/me/entitlements` payloads degrade to gated.
   */
  driveEnabled?: boolean;
  /**
   * Internal id of the user's ACTIVE subscription (user_subscriptions.id).
   * Exposed by the billing agent on `/api/me/entitlements` so the seat manager
   * can POST `/api/billing/subscriptions/:id/seats` without a second read.
   * Optional: absent on Free, and on older cached payloads — the seat manager
   * falls back to `/api/me.current_subscription.id` when this is missing.
   */
  activeSubscriptionId?: string | null;
  /**
   * Seat count on the active per-seat/team subscription. Exposed by the billing
   * agent alongside `activeSubscriptionId`. Optional: absent on non-team plans
   * and older payloads — the seat manager falls back to the plan's `minSeats`.
   */
  seats?: number | null;
}

export interface UsageWindow {
  used: number;
  /** -1 = unlimited. */
  limit: number;
}
export interface UsageSummary {
  aiRunsDay: UsageWindow;
  aiRunsMonth: UsageWindow;
  premiumAiMonth: UsageWindow;
  videoMinutesMonth: UsageWindow;
  toolRunsDay: UsageWindow;
  dailyResetAt: string;
  monthlyResetAt: string;
}

export function getEntitlements(
  token: string,
): Promise<{ entitlements: Entitlements; usage: UsageSummary | null }> {
  return api.get<{ entitlements: Entitlements; usage: UsageSummary | null }>(
    '/api/me/entitlements',
    { token },
  );
}

export interface CheckoutResult {
  userSubscriptionId: string;
  razorpaySubscriptionId: string;
  shortUrl: string | null;
  status: string;
  keyId: string;
}

/** Create a Razorpay subscription and get the hosted-checkout short_url. */
export function createSubscription(
  token: string,
  body: {
    planSlug: Exclude<PlanSlug, 'free' | 'pro_plus'>;
    cycle: 'monthly' | 'annual';
    currency: Currency;
    seats?: number;
    couponCode?: string;
  },
): Promise<{ checkout: CheckoutResult }> {
  return api.post<{ checkout: CheckoutResult }>('/api/billing/subscriptions', body, { token });
}

export interface VerifyCheckoutResult {
  /** True when the call drove the subscription into the active state. */
  activated: boolean;
  /** Authoritative gateway status (active / authenticated / pending / …). */
  status: string;
  /** Fresh entitlements after activation, so callers can update without a re-read. */
  entitlements: Entitlements;
}

/**
 * R1.3 — synchronously verify a Razorpay Checkout SUBSCRIPTION return and
 * activate it server-side, so the upgrade reflects immediately instead of
 * waiting for the webhook. The backend verifies the signature with the KEY
 * SECRET (never exposed client-side) and is idempotent w.r.t. the webhook, so
 * calling this is always safe even if the webhook already landed.
 */
export function verifyCheckout(
  token: string,
  body: {
    razorpay_payment_id: string;
    razorpay_subscription_id: string;
    razorpay_signature: string;
  },
): Promise<VerifyCheckoutResult> {
  return api.post<VerifyCheckoutResult>('/api/billing/verify', body, { token });
}

export interface PaymentView {
  id: string;
  /** Amount in the currency's minor unit (paise / cents). */
  amount: number;
  currency: string;
  status: string;
  method: string | null;
  invoiceUrl: string | null;
  description: string | null;
  paidAt: string | null;
  createdAt: string;
}

export function getPayments(token: string): Promise<{ payments: PaymentView[] }> {
  return api.get<{ payments: PaymentView[] }>('/api/me/payments', { token });
}

export interface CouponPreview {
  code: string;
  type: 'percent' | 'flat';
  value: number;
  /** All in the currency's minor unit (paise / cents). */
  discountMinor: number;
  finalAmountMinor: number;
  baseAmountMinor: number;
  currency: string;
}

/** Validate a coupon and preview the discount before checkout. */
export function validateCoupon(
  token: string,
  body: { code: string; planSlug: Exclude<PlanSlug, 'free' | 'pro_plus'>; cycle: 'monthly' | 'annual'; currency: Currency },
): Promise<{ coupon: CouponPreview }> {
  return api.post<{ coupon: CouponPreview }>('/api/billing/coupons/validate', body, { token });
}

// ── Credits add-on (never-expiring overflow pool) ──────────────────────────
// Credits are a top-up pool the user BUYS. When their AI quota is exhausted, a
// run is paid by credits instead of being blocked. Balance is a plain integer
// count (NOT a minor-unit money amount) — 1 credit = a standard AI run, premium
// (image/audio) runs cost more (see CREDIT_SPEND_WEIGHTS). Money only enters at
// checkout: the backend prices the order and returns the amount in the
// currency's minor unit, same as subscriptions.

/** Display-only spend weights (the backend is authoritative at run time). */
export const CREDIT_SPEND_WEIGHTS = { standard: 1, premium: 15 } as const;

/** Credits granted per purchased pack. Display fallback only — see CreditCheckout. */
export const CREDITS_PER_PACK = 1_000;

export interface CreditTransaction {
  id: string;
  /** Signed change to the balance: positive = purchase/grant, negative = spend. */
  delta: number;
  /** Balance immediately after this transaction was applied. */
  balanceAfter: number;
  /** Canonical machine reason code (rendered via t('billing.credits.reason.<reason>', …)). */
  reason: string;
  createdAt: string;
}

export interface CreditsResponse {
  balance: number;
  transactions: CreditTransaction[];
}

/** Current credit balance + recent ledger for the signed-in user. */
export function getCredits(token: string): Promise<CreditsResponse> {
  return api.get<CreditsResponse>('/api/me/credits', { token });
}

export interface CreditCheckout {
  /** Razorpay ORDER id (one-time payment) — for Checkout.js `order_id`. */
  orderId: string;
  /** Amount to charge, in the currency's minor unit (paise / cents). */
  amount: number;
  currency: string;
  /** Public Razorpay key. The secret never leaves the backend. */
  keyId: string;
  /** Credits the user receives once the payment settles. */
  credits: number;
}

/** Create a Razorpay ORDER for a credit top-up. `packs` defaults server-side to 1. */
export function createCreditCheckout(
  token: string,
  body: { currency?: Currency; packs?: number; couponCode?: string },
): Promise<CreditCheckout> {
  return api.post<CreditCheckout>('/api/billing/credits/checkout', body, { token });
}

export interface VerifyCreditsPaymentResult {
  verified: boolean;
}

/**
 * Verify the Razorpay ORDER payment signature after Checkout.js fires the success
 * handler. Best-effort (R1.3 pattern): any failure is swallowed by the caller and
 * the webhook remains the authoritative credit-grant backstop. The backend never
 * exposes KEY_SECRET — it computes HMAC-SHA256(order_id + "|" + payment_id) with it.
 */
export function verifyCreditsPayment(
  token: string,
  body: {
    razorpay_payment_id: string;
    razorpay_order_id: string;
    razorpay_signature: string;
  },
): Promise<VerifyCreditsPaymentResult> {
  return api.post<VerifyCreditsPaymentResult>('/api/billing/credits/verify', body, { token });
}

// ── Seat management (per-seat / Team plans) ────────────────────────────────
// A Team-plan owner changes the seat count on their ACTIVE subscription. The
// backend enforces `min_seats` server-side, updates the Razorpay subscription
// quantity, and prorates the change. Money never enters the FE here: the new
// seat count is the only input; the gateway computes the charge/credit.

export interface UpdateSeatsResult {
  /** The seat count the backend settled on (already clamped to >= min_seats). */
  seats: number;
  /** Subscription status after the change (e.g. `active`). */
  status: string;
  /**
   * When the change takes effect. Razorpay proration is usually immediate, but
   * the backend may schedule a seat REMOVAL for the next cycle — surface this
   * verbatim so the confirmation copy is honest about timing. ISO string.
   */
  effectiveAt: string | null;
}

/**
 * Change the seat count on an active per-seat/team subscription.
 *
 * Errors (surfaced via `ApiError.message`):
 *   - 400 — below `min_seats`, not a team plan, or caller isn't the owner.
 *   - 402 / 409 — Razorpay couldn't apply the quantity/proration change.
 * The seat manager renders `e.message` directly so the backend owns the copy.
 */
export function updateSeats(
  token: string,
  subscriptionId: string,
  seats: number,
): Promise<UpdateSeatsResult> {
  return api.post<UpdateSeatsResult>(
    `/api/billing/subscriptions/${encodeURIComponent(subscriptionId)}/seats`,
    { seats },
    { token },
  );
}

/** Schedule a downgrade to a lower plan at the end of the current period. */
export function scheduleDowngrade(
  token: string,
  body: { planSlug: PlanSlug },
): Promise<{ scheduled: { planSlug: string; effectiveAt: string | null } }> {
  return api.post('/api/billing/subscriptions/schedule-downgrade', body, { token });
}
