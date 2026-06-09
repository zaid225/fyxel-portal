// Consent API client (T-402 — PRD-19 §5.2 + §5.3).
//
// Thin wrappers over the two authenticated backend endpoints that already
// exist for signed-in users:
//
//   GET  /api/me/consent          → authoritative per-category state + history.
//   POST /api/me/consent/withdraw → record a withdrawal (granted=false) for
//                                    one or more non-essential categories.
//
// BACKEND GAP (flagged in the task report): there is NO authenticated
// per-category GRANT endpoint mounted under `/api/me/*`. PRD-19 §5.1 defines
// a PUBLIC `POST /api/consent` that records grants (anonymous-friendly), but
// that route is not yet wired in nexvert-backend (only `/api/me/consent` +
// `/withdraw` are). Consequences for the FE, encoded here:
//   - Grants for signed-in users are persisted LOCALLY (consentStore) and the
//     authoritative GET is treated as the read. Turning a category OFF calls
//     `/withdraw`. Turning a category back ON cannot be persisted server-side
//     until either `POST /api/consent` or a `/grant` route lands — see
//     `withdrawConsent` note + the report follow-ups.
//   - Anonymous visitors are fully local until they sign in, at which point
//     the backend signup handler reconciles via session-migration (PRD-19 §3).

import { api } from './api';
import type { ConsentCategory } from '@/stores/consentStore';

/** Mirrors the backend GET /api/me/consent `data.current` map (PRD-19 §5.2). */
export interface ServerConsentCurrent {
  essential: boolean;
  analytics: boolean;
  marketing: boolean;
  ai_training: boolean;
  sharing: boolean;
}

export interface ConsentHistoryEntry {
  id: string;
  category: string;
  granted: boolean;
  source: string;
  bannerVariant: string | null;
  createdAt: string | null;
}

export interface GetConsentResponse {
  success: true;
  data: {
    current: ServerConsentCurrent;
    history: ConsentHistoryEntry[];
    geoipCountry: string | null;
    lastBannerVariant: string | null;
  };
  requestId?: string;
}

export interface WithdrawConsentResponse {
  success: true;
  data: {
    recordIds: string[];
    withdrawnCategories: ConsentCategory[];
  };
  requestId?: string;
}

/** Authoritative read of the signed-in user's consent state (PRD-19 §5.2). */
export function getConsent(token: string | null, signal?: AbortSignal) {
  return api.get<GetConsentResponse>('/api/me/consent', { token, signal });
}

/**
 * Withdraw one or more non-essential categories (PRD-19 §5.3). `essential`
 * is rejected server-side by the Zod enum — never include it. Returns the
 * created `consent_records` ids.
 */
export function withdrawConsent(
  categories: ConsentCategory[],
  token: string | null,
  signal?: AbortSignal,
) {
  return api.post<WithdrawConsentResponse>(
    '/api/me/consent/withdraw',
    { categories },
    { token, signal },
  );
}
