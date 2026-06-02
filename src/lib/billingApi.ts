// Billing API client (nexvert-backend). Talks to the Hono backend (NOT the node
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

/** Schedule a downgrade to a lower plan at the end of the current period. */
export function scheduleDowngrade(
  token: string,
  body: { planSlug: PlanSlug },
): Promise<{ scheduled: { planSlug: string; effectiveAt: string | null } }> {
  return api.post('/api/billing/subscriptions/schedule-downgrade', body, { token });
}
