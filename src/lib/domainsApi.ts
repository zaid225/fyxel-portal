// Domain Valuation API client (fyxel-backend `/api/domains/*`).
//
// Every route here mounts under the STANDARD `{ success, data }` envelope
// (routes/domains/index.ts's own doc comment: "Errors are ServiceError →
// handleServiceError ... NOT the flat AI-route envelope detect.ts uses").
// So unlike `billingApi.ts`'s flat responses (`api.get<CreditsResponse>(...)`),
// every function here types the FULL envelope and unwraps `.data` — matching
// the route handlers verbatim (`c.json({ success: true, data: {...} })`).
//
// Auth: every route requires a Clerk session (`requireUserId` throws
// FORBIDDEN, not UNAUTHORIZED, when signed out — routes/domains/shared.ts).
// Callers must resolve a token via `useAuth().getAuthToken()` before calling;
// there is no anonymous/IP-quota path for this tool, unlike the AI shells.
import { api } from './api';

export interface DomainQuota {
  used: number;
  limit: number;
  remaining: number;
}

/** One successfully-valued domain row (shape returned by `lookupDomains`). */
export interface DomainValuationRow {
  input: string;
  domain: string;
  unicode: string;
  auction_usd: number;
  marketplace_usd: number;
  brokerage_usd: number;
  cached: boolean;
  valued_at: string;
  model_version: string;
  source: 'replicate' | 'self_hosted';
  /** Week-over-week movement vs the previous valuation. `null` = no prior
   *  history yet; absent entirely on rows the backend never attaches it to. */
  change?: { pct: number; prev_marketplace_usd: number; prev_valued_at: string } | null;
}

/** A raw input that failed normalization (bad TLD, empty, too long, …). */
export interface DomainInvalidRow {
  input: string;
  error: string;
}

export type DomainRow = DomainValuationRow | DomainInvalidRow;

/** Narrows a `DomainRow` to the success variant. */
export function isValuationRow(row: DomainRow): row is DomainValuationRow {
  return 'domain' in row;
}

export interface DomainValueResponseData {
  results: DomainRow[];
  quota: DomainQuota;
}

/**
 * POST /api/domains/value — up to 10 domains. `fresh: true` bypasses the
 * 30-day cache (bills a lookup per domain) — the FE's "Refresh" affordance.
 */
export function valueDomains(
  token: string,
  args: { domains: string[]; fresh?: boolean },
): Promise<DomainValueResponseData> {
  return api
    .post<{ success: true; data: DomainValueResponseData }>('/api/domains/value', args, { token })
    .then((res) => res.data);
}

/** GET /api/domains/quota — today's domain-lookup quota status. */
export function getDomainQuota(token: string): Promise<DomainQuota> {
  return api
    .get<{ success: true; data: DomainQuota }>('/api/domains/quota', { token })
    .then((res) => res.data);
}

// ── Deep report ("DNA analysis") ────────────────────────────────────────────

export interface AudienceIcp {
  name: string;
  description: string;
  value: 'low' | 'moderate' | 'high' | 'very_high';
  competition: 'untapped' | 'low' | 'moderate' | 'saturated';
}

export interface DeepAnalysis {
  score: number; // 0-100
  recommendation: 'warm_grow' | 'warm_sell' | 'drop';
  liquidity_horizon_months: [number, number];
  est_value_low_usd: number;
  est_value_high_usd: number;
  subject_dna: string;
  author_dna: string;
  audience_dna: { obvious_icp: AudienceIcp; neglected_icp: AudienceIcp; insight: string };
  category_positioning: string[];
  reasoning: string;
  opportunity: string;
}

export interface DeepAnalysisResult {
  domain: string;
  unicode: string;
  valuation: DomainValuationRow | null;
  analysis: DeepAnalysis;
  deep_cached: boolean;
  analyzed_at: string;
  models: { extraction: string | null; synthesis: string };
}

/**
 * POST /api/domains/deep — the premium per-domain "DNA analysis" report.
 * Cached (≤30d) analyses are free; `fresh: true` forces a resynthesis and
 * bills premium AI quota / credits (only on success — routes/domains/index.ts).
 */
export function getDeepAnalysis(
  token: string,
  args: { domain: string; fresh?: boolean },
): Promise<DeepAnalysisResult> {
  return api
    .post<{ success: true; data: DeepAnalysisResult }>('/api/domains/deep', args, { token })
    .then((res) => res.data);
}
