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
  /** `domains.id` — lets the FE target this exact domain for a domain-kind
   *  alert or share report without a second resolution call. `null` only in
   *  the rare fail-open race where the `domains` upsert lost AND the
   *  re-select came back empty (see lookup.ts's `getOrCreateDomainId`).
   *  Present on every `/value` row (routes/domains/index.ts's
   *  `attachValuationChange`); ABSENT on portfolio revalue's `results`
   *  (`POST /:id/revalue` calls `lookupDomains` directly, bypassing that
   *  wrapper) — optional so both call sites typecheck against this same row
   *  shape. */
  domain_id?: string | null;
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
  /** `domains.id` — lets the FE create a domain-target alert or share report directly from the deep report dialog. `null` only in the rare upsert race described on `DomainValuationRow.domain_id`. */
  domain_id: string | null;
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

// ── Bulk (CSV scale, beyond the 10-domain /value cap) ───────────────────────
// Two-lane flow: `submitBulkValuation` creates/reuses an `export_records` row
// on fyxel-backend (bills nothing itself — it just intakes the row + checks
// the plan's row-count cap), then the caller separately enqueues the actual
// processing via `createJob` (`@/lib/mediaApi.ts`, tool `'valuation_bulk'`)
// on the node media API. `getBulkStatus` polls the SAME fyxel-backend row —
// the processor (fyxel-processor) durably checkpoints `progress_json` onto
// it as it works (see valuationBulk.ts: `{ domains, cursor, rows_done,
// errors }`), so polling never touches the media API directly.

/** One raw input that failed `normalizeDomain` server-side — never counted toward `row_count`, never billed. */
export interface BulkInvalidRow {
  input: string;
  error: string;
}

export interface SubmitBulkResponseData {
  export_record_id: string;
  row_count: number;
  invalid: BulkInvalidRow[];
  /** True when this call reused an in-flight (queued|processing) row for the same idempotency_key rather than creating a new one. */
  reused?: boolean;
}

/**
 * POST /api/domains/bulk — up to 5000 domains. Enforces the plan's
 * `bulkRowsCap` (free=50, pro=2000 as of this program's design; the
 * backend is authoritative — this FE never hardcodes the gate, only
 * displays it as help copy) and throws `QUOTA_EXCEEDED` over cap.
 */
export function submitBulkValuation(
  token: string,
  args: { domains: string[]; idempotency_key: string },
): Promise<SubmitBulkResponseData> {
  return api
    .post<{ success: true; data: SubmitBulkResponseData }>('/api/domains/bulk', args, { token })
    .then((res) => res.data);
}

/** Durable checkpoint the processor writes as it works through `domains` — see valuationBulk.ts. */
export interface BulkProgress {
  domains: string[];
  cursor: number;
  rows_done: number;
  errors: number;
}

export type BulkJobStatus = 'queued' | 'processing' | 'done' | 'failed';

export interface BulkStatusResponseData {
  id: string;
  status: BulkJobStatus;
  progress: BulkProgress | null;
  job_id: string | null;
  r2_key: string | null;
  error: string | null;
  created_at: string;
  completed_at: string | null;
}

/**
 * GET /api/domains/bulk/:id — poll while queued/processing. Format-agnostic
 * despite the path: it reads `export_records` by id with no `format`
 * filter, so this same function polls BOTH `valuation_bulk` exports (this
 * tab) and `report_pdf` portfolio-report exports
 * (`useExportJobPoll.ts`/`DomainsPortfoliosTab.tsx`). `progress`'s
 * `{domains,cursor,rows_done,errors}` shape is specific to `valuation_bulk`
 * (see `BulkProgress`'s doc comment) — a `report_pdf` record's
 * `progress_json` starts as `{portfolio_id,cursor,rows_done,errors}` and
 * never changes until the one-shot render completes (reportPdf.ts has no
 * chunked checkpoint loop), so callers polling a report export should only
 * read `.status`, never `.progress.domains`.
 */
export function getBulkStatus(token: string, exportRecordId: string): Promise<BulkStatusResponseData> {
  return api
    .get<{ success: true; data: BulkStatusResponseData }>(`/api/domains/bulk/${exportRecordId}`, { token })
    .then((res) => res.data);
}

// ── Portfolios ───────────────────────────────────────────────────────────────

export interface PortfolioSummary {
  id: string;
  name: string;
  domain_count: number;
  total_marketplace_usd: number;
  created_at: string;
}

export function listPortfolios(token: string): Promise<PortfolioSummary[]> {
  return api
    .get<{ success: true; data: { portfolios: PortfolioSummary[] } }>('/api/domains/portfolios', { token })
    .then((res) => res.data.portfolios);
}

export interface CreatedPortfolio {
  id: string;
  name: string;
  created_at: string;
}

/** POST /api/domains/portfolios — throws `QUOTA_EXCEEDED` at the plan's `portfoliosCap`. */
export function createPortfolio(token: string, args: { name: string }): Promise<CreatedPortfolio> {
  return api
    .post<{ success: true; data: CreatedPortfolio }>('/api/domains/portfolios', args, { token })
    .then((res) => res.data);
}

export function deletePortfolio(token: string, id: string): Promise<{ id: string }> {
  return api
    .delete<{ success: true; data: { id: string } }>(`/api/domains/portfolios/${id}`, { token })
    .then((res) => res.data);
}

/**
 * A member domain's latest valuation as returned by the portfolios routes
 * (`loadLatestValuation` in portfolios.ts) — narrower than
 * `DomainValuationRow`: no `input`/`domain`/`unicode`/`cached`/`change`/
 * `domain_id`, just the 3-channel appraisal + provenance.
 */
export interface PortfolioMemberValuation {
  auction_usd: number;
  marketplace_usd: number;
  brokerage_usd: number;
  valued_at: string;
  model_version: string;
  source: string;
}

export interface PortfolioMember {
  domain_id: string;
  domain: string;
  unicode: string;
  /** ISO timestamp the domain was added to this portfolio. */
  added_at: string;
  valuation: PortfolioMemberValuation | null;
}

/** Raw shape of `POST /:id/domains`'s response — no `added_at` (the row was just created; the FE stamps "now" itself rather than round-tripping for it). */
interface AddPortfolioDomainResponse {
  domain_id: string;
  domain: string;
  unicode: string;
  valuation: PortfolioMemberValuation | null;
}

/**
 * GET /api/domains/portfolios/:id/domains — full member list (≤1000),
 * newest-added first, each with its latest known valuation. Added
 * post-1B specifically so the FE can populate a portfolio's member panel
 * without requiring a prior (billed) Revalue in the same session.
 */
export function getPortfolioMembers(token: string, portfolioId: string): Promise<PortfolioMember[]> {
  return api
    .get<{ success: true; data: { members: PortfolioMember[] } }>(`/api/domains/portfolios/${portfolioId}/domains`, {
      token,
    })
    .then((res) => res.data.members);
}

/**
 * POST /api/domains/portfolios/:id/domains — adds a member. FREE (no
 * lookupDomains call, no billing) — `valuation` reflects whatever was
 * already cached for the domain, or `null` if it's never been valued. Use
 * the Revalue action to price a freshly-added member.
 */
export function addPortfolioDomain(
  token: string,
  portfolioId: string,
  args: { domain: string },
): Promise<PortfolioMember> {
  return api
    .post<{ success: true; data: AddPortfolioDomainResponse }>(`/api/domains/portfolios/${portfolioId}/domains`, args, {
      token,
    })
    .then((res) => ({ ...res.data, added_at: new Date().toISOString() }));
}

export function removePortfolioDomain(
  token: string,
  portfolioId: string,
  domainId: string,
): Promise<{ domain_id: string }> {
  return api
    .delete<{ success: true; data: { domain_id: string } }>(
      `/api/domains/portfolios/${portfolioId}/domains/${domainId}`,
      { token },
    )
    .then((res) => res.data);
}

export interface RevaluePortfolioResponseData {
  results: DomainRow[];
  billedCount: number;
}

/** POST /api/domains/portfolios/:id/revalue — force-fresh lookupDomains over every member; bills per the standard lookup rules. */
export function revaluePortfolio(token: string, portfolioId: string): Promise<RevaluePortfolioResponseData> {
  return api
    .post<{ success: true; data: RevaluePortfolioResponseData }>(
      `/api/domains/portfolios/${portfolioId}/revalue`,
      undefined,
      { token },
    )
    .then((res) => res.data);
}

/** Both report formats render via the SAME media-API tool id (`report_pdf`) — the `export_records.format` column picked at intake decides what the processor renders (see `reportPdf.ts`'s doc comment). Never a separate `MediaTool` value for DOCX. */
export type ReportFormat = 'report_pdf' | 'report_docx';

export interface RequestPortfolioReportResponseData {
  export_record_id: string;
  /** True when this call reused an in-flight (queued|processing) row for the same idempotency_key rather than creating a new one — mirrors submitBulkValuation's `reused`. */
  reused?: boolean;
}

/**
 * POST /api/domains/portfolios/:id/report — intakes a portfolio report
 * export, PDF or DOCX (metered against the plan's MONTHLY export cap, not
 * the daily domain-lookup one — `QUOTA_EXCEEDED` on `checkExports`). Mirrors
 * `submitBulkValuation`'s intake shape exactly (SELECT-first idempotent
 * reuse, 23505-catch race fallback), just for a single portfolio instead of
 * a domain list. Bills nothing itself — the caller still has to
 * `createJob(tool:'report_pdf', ...)` on the media API to actually render
 * (same tool id for both formats — see `ReportFormat`'s doc comment).
 */
export function requestPortfolioReport(
  token: string,
  portfolioId: string,
  args: { idempotency_key: string; format?: ReportFormat },
): Promise<RequestPortfolioReportResponseData> {
  return api
    .post<{ success: true; data: RequestPortfolioReportResponseData }>(
      `/api/domains/portfolios/${portfolioId}/report`,
      args,
      { token },
    )
    .then((res) => res.data);
}

export interface RequestSelectionReportResponseData {
  export_record_id: string;
  valid_count: number;
  invalid: BulkInvalidRow[];
  reused?: boolean;
}

/**
 * POST /api/domains/report — combined report for a user-picked list of
 * domains (checked rows in the Lookup tab table, or a single domain from
 * the Deep Report dialog's Export action), up to 50. No portfolio required.
 * Same metered-export shape as `requestPortfolioReport` (monthly export cap,
 * idempotent reuse) — bills nothing itself; still needs
 * `createJob(tool:'report_pdf', ...)` to actually render.
 */
export function requestSelectionReport(
  token: string,
  args: { domains: string[]; format?: ReportFormat; idempotency_key: string },
): Promise<RequestSelectionReportResponseData> {
  return api
    .post<{ success: true; data: RequestSelectionReportResponseData }>('/api/domains/report', args, { token })
    .then((res) => res.data);
}

// ── Generated reports (exports) list ────────────────────────────────────────

export interface ExportRecordSummary {
  id: string;
  format: 'pptx' | 'pdf' | 'png' | 'zip' | 'csv' | 'report_pdf' | 'report_docx';
  status: BulkJobStatus;
  /** Server-derived from `progress_json`'s shape: 'portfolio' | 'selection (N domains)' | 'bulk csv'. Free text, not an i18n key — rendered verbatim with a light client-side re-format (see DomainsReportsTab.tsx). */
  label: string;
  created_at: string;
  completed_at: string | null;
  error: string | null;
}

/** GET /api/domains/exports?limit=N — every export lane (bulk CSV, portfolio report, selection report), newest first. Powers the "Generated reports" panel. */
export function listExports(token: string, limit = 50): Promise<ExportRecordSummary[]> {
  return api
    .get<{ success: true; data: { exports: ExportRecordSummary[] } }>(`/api/domains/exports?limit=${limit}`, {
      token,
    })
    .then((res) => res.data.exports);
}

// ── Alerts ───────────────────────────────────────────────────────────────────

export interface DomainAlert {
  id: string;
  portfolio_id: string | null;
  domain_id: string | null;
  /** Portfolio name or domain, whichever target this alert points at. */
  target_name: string | null;
  threshold_pct: number;
  direction: 'up' | 'down' | 'both';
  active: boolean;
  last_triggered_at: string | null;
  created_at: string;
}

export function listAlerts(token: string): Promise<DomainAlert[]> {
  return api
    .get<{ success: true; data: { alerts: DomainAlert[] } }>('/api/domains/alerts', { token })
    .then((res) => res.data.alerts);
}

export interface CreateAlertArgs {
  /** Exactly one of portfolio_id / domain_id — enforced server-side (zod `.refine`). */
  portfolio_id?: string;
  domain_id?: string;
  threshold_pct: number;
  direction: 'up' | 'down' | 'both';
}

export interface CreatedAlert {
  id: string;
  portfolio_id: string | null;
  domain_id: string | null;
  threshold_pct: number;
  direction: 'up' | 'down' | 'both';
  active: boolean;
  created_at: string;
}

export function createAlert(token: string, args: CreateAlertArgs): Promise<CreatedAlert> {
  return api
    .post<{ success: true; data: CreatedAlert }>('/api/domains/alerts', args, { token })
    .then((res) => res.data);
}

export function setAlertActive(token: string, id: string, active: boolean): Promise<{ id: string; active: boolean }> {
  return api
    .patch<{ success: true; data: { id: string; active: boolean } }>(
      `/api/domains/alerts/${id}`,
      { active },
      { token },
    )
    .then((res) => res.data);
}

export function deleteAlert(token: string, id: string): Promise<{ id: string }> {
  return api
    .delete<{ success: true; data: { id: string } }>(`/api/domains/alerts/${id}`, { token })
    .then((res) => res.data);
}

// ── History ──────────────────────────────────────────────────────────────────

export interface DomainHistoryRun {
  at: string | null;
  domains: string[];
  cached_hits: number;
  billed: number;
}

/** GET /api/domains/history?limit=N — recent tool_runs, newest first. */
export function getDomainHistory(token: string, limit = 50): Promise<DomainHistoryRun[]> {
  return api
    .get<{ success: true; data: { runs: DomainHistoryRun[] } }>(`/api/domains/history?limit=${limit}`, { token })
    .then((res) => res.data.runs);
}

// ── Shared reports ───────────────────────────────────────────────────────────
// `kind: 'portfolio'` uses `PortfolioSummary.id`; `kind: 'domain'` uses the
// `domain_id` now attached to `/deep` (`DeepAnalysisResult.domain_id`) —
// wired from `DeepReportDialog.tsx`'s footer Share button, hidden when
// `domain_id` is null (the rare fail-open race documented on
// `DomainValuationRow.domain_id`).

export interface CreatedSharedReport {
  slug: string;
  url_path: string;
}

export function createSharedReport(
  token: string,
  args: { kind: 'domain' | 'portfolio'; target_id: string; expires_in_days?: number },
): Promise<CreatedSharedReport> {
  return api
    .post<{ success: true; data: CreatedSharedReport }>('/api/domains/reports', args, { token })
    .then((res) => res.data);
}

interface SharedValuationSnapshot {
  auction_usd: number;
  marketplace_usd: number;
  brokerage_usd: number;
  valued_at: string;
  model_version: string;
  source: string;
}

export interface SharedDomainReport {
  kind: 'domain';
  domain: { domain: string; display_unicode: string };
  /** Latest-12 valuation history, newest first. */
  history: SharedValuationSnapshot[];
  created_at: string;
}

export interface SharedPortfolioReport {
  kind: 'portfolio';
  name: string;
  members: Array<{ domain: string; valuation: SharedValuationSnapshot | null }>;
  totals: { total_auction_usd: number; total_marketplace_usd: number; total_brokerage_usd: number };
  created_at: string;
}

export type SharedReport = SharedDomainReport | SharedPortfolioReport;

/**
 * GET /api/domains/reports/:slug — PUBLIC, no auth. Missing/expired both
 * read as a plain 404/NOT_FOUND (existence-hiding — see alerts-reports.ts).
 * Deliberately called with no `token` opt: `api.get`'s `RequestOptions.token`
 * is optional, so omitting it sends no Authorization header, matching the
 * route's public posture.
 */
export function getSharedReport(slug: string): Promise<SharedReport> {
  return api
    .get<{ success: true; data: SharedReport }>(`/api/domains/reports/${slug}`)
    .then((res) => res.data);
}
