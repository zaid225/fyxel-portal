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

export function getEntitlements(token: string): Promise<{ entitlements: Entitlements }> {
  return api.get<{ entitlements: Entitlements }>('/api/me/entitlements', { token });
}
