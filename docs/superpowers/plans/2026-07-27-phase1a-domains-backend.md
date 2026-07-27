# Phase 1A — Domain Valuation Backend + Processor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the complete server side of the Domain Valuation tool: quota-gated single lookup with 30-day cache, bulk valuation on the processor job lane with checkpoint resume, portfolios/alerts/shared-reports routes, and the weekly revalue + alert-evaluation cron.

**Architecture:** Single lookups go directly backend→Replicate (`src/services/valuation/replicate.ts`, already built) — no processor job. Bulk goes portal→`POST /api/domains/bulk` (quota-charged, creates `export_records` row) →portal→`mediaApi.createJob('valuation_bulk')`→processor handler (reads/writes the backend's `public.*` tables via raw SQL — processor shares the same Supabase). **The quota gate lives entirely in the backend route: the processor handler refuses any export_record it did not find in `queued` state owned by the job's user, so the un-billed `createJob` path (gap finding #2) cannot mint free work.** Weekly revalue + alerts run in the backend Worker's existing `scheduled()` fan-out.

**Tech Stack:** Hono + Drizzle on CF Workers (fyxel-backend), Fastify + node-postgres job lane (fyxel-processor), Replicate `humbleworth/price-predict-v1` (pinned), Vitest.

## Global Constraints

- **MUST #1:** every quota read over `usage_counters` SUMs across **ALL tool_ids** for the window — the table is bucketed per `(user_id, tool_id, day)`; filtering to one tool_id undercounts.
- **MUST #2:** the bulk handler asserts `export_records.format === 'csv'` for tool `valuation_bulk` and writes `status` / `r2_key` / `error` / `completed_at` back to the `public.export_records` row (cross-schema raw SQL; `job_id` has no FK by design).
- **MUST #3:** processor `createJob()` bills nothing for program tools — server-side enforcement is: `POST /api/domains/bulk` charges quota BEFORE creating the export_record; the handler hard-fails unless the record exists, is `queued`, and `user_id` matches `ctx.userId`. Never trust the client's params beyond the record id.
- Plan caps come from `getProgramLimits(db, userId)` (`src/services/billing/program-limits.ts:39`) — `domainLookupsDay` free 10 / pro 500, `bulkRowsCap` free 50 / pro 2000, `portfoliosCap` free 1 / pro −1. `-1` means unlimited. Never hardcode caps in routes.
- Replicate constants come from `src/services/valuation/replicate.ts`: `VALUATION_MODEL_VERSION`, `VALUATION_COST_USD_PER_DOMAIN = 0.0001`, `MAX_DOMAINS_PER_PREDICTION = 2560`. `valueDomains()` never throws for provider failure (per-domain `{domain, error}` rows); it throws `ServiceError(VALIDATION_ERROR)` on empty/oversized input and `ServiceError(NOT_IMPLEMENTED)` on missing `REPLICATE_API_TOKEN`.
- Cache window: **30 days** (`VALUATION_CACHE_DAYS = 30`). Cache hits bill nothing and are marked `cached: true`.
- Replicate cost rows land in `tool_runs.metadata.gpu.cost` (→ generated `gpu_cost_usd` column, `schema.ts:1807-1809`). NOT `metadata.ai.cost` — that is OpenRouter LLM spend. The JSON key must be exactly `metadata.gpu.cost` or the STORED column reads NULL.
- Response envelope: standard shape — success `{ success: true, data: {...} }`, failure via `throw new ServiceError(ErrorCode.X, 'msg')` caught by `handleServiceError` (NOT the flat AI-contract shape). Error semantics use existing `ErrorCode` members (see `src/errors/service-error.ts`): `QUOTA_EXCEEDED`, `VALIDATION_ERROR`, `NOT_FOUND`, `FORBIDDEN`, `NOT_IMPLEMENTED`.
- Zod validation is manual `schema.safeParse(await c.req.json().catch(() => null))` — `@hono/zod-validator` is NOT a dependency (house style, see `src/routes/internal/credits.ts:131-137`).
- Backend is language-agnostic (PRD-19): error codes only, no user-facing English in responses.
- **No new migrations** — all tables exist (0075 applied). drizzle-kit generate is broken anyway; if a task believes it needs a migration, that's a BLOCKED escalation, not a hand-written file.
- fyxel-backend tests: `npx vitest run <path>`; typecheck `npx tsc -b --noEmit` (never pipe through `head`). fyxel-processor tests: `npx vitest run <path>` from repo root.
- Commits: conventional, one per task, scoped to that task's files.

## File Structure (both repos)

```
fyxel-backend/src/
  services/billing/program-quota.ts          (Task 1)  + .test.ts
  services/valuation/lookup.ts               (Task 2)  + .test.ts
  routes/domains/index.ts                    (Task 3)  + lookup/bulk/history routes
  routes/domains/portfolios.ts               (Task 4)
  routes/domains/alerts-reports.ts           (Task 5)
  cron/domains-weekly.ts                     (Task 6)  + .test.ts
  db/seeds/... (inventory JSON entry)        (Task 3)
fyxel-processor/
  apps/processor/src/services/replicateValuation.ts   (Task 7)
  apps/processor/src/db/programRepo.ts                 (Task 7)
  apps/processor/src/jobs/valuationBulk.ts             (Task 7, replaces skeleton)
  apps/api/src/routes/... exports download presign     (Task 8)
```

---

### Task 1: Program quota service (`program-quota.ts`)

**Files:**
- Create: `fyxel-backend/src/services/billing/program-quota.ts`
- Test: `fyxel-backend/src/services/billing/program-quota.test.ts`

**Interfaces:**
- Consumes: `getProgramLimits(db, userId): Promise<ProgramLimits>` (`program-limits.ts:39`); `usage_counters` model (`schema.ts:1128-1166`, unique `(user_id, tool_id, day)`); upsert idiom from `incrementUsageCounter` (`src/services/analytics/emit.ts:279-305`) — copy its `day` computation exactly.
- Produces (Tasks 2/3/6 rely on these exact signatures):

```ts
export interface ProgramQuotaStatus { used: number; limit: number; remaining: number } // limit -1 = unlimited, remaining = Infinity semantics via Number.MAX_SAFE_INTEGER

export async function getDomainLookupStatus(db: Database, userId: string): Promise<ProgramQuotaStatus>;
export async function checkDomainLookups(db: Database, userId: string, count?: number): Promise<ProgramQuotaStatus>; // throws ServiceError(QUOTA_EXCEEDED)
export async function consumeDomainLookups(db: Database, userId: string, toolId: string, count?: number): Promise<void>;
export async function checkBulkRows(db: Database, userId: string, rowCount: number): Promise<void>; // per-REQUEST cap: rowCount > bulkRowsCap → QUOTA_EXCEEDED (bulkRowsCap is a per-submission cap, not a window sum)
export async function consumeBulkRows(db: Database, userId: string, toolId: string, count: number): Promise<void>;
```

- [ ] **Step 1: Write the failing tests** — mock `getProgramLimits` (vi.mock) returning FREE limits `{ domainLookupsDay: 10, bulkRowsCap: 50, ... }`; use the same DB-mocking style as `program-limits.test.ts` (same directory — read it first and mirror its harness). Test cases:
  1. `getDomainLookupStatus` SUMs `domain_lookups_used` across **multiple tool_id rows** for today (seed/mock two rows, tool A used=4 + tool B used=3 → used 7). **This is the MUST #1 pin — a single-tool_id filter must fail this test.**
  2. `checkDomainLookups` at used=10/limit=10 throws `ServiceError` with code `QUOTA_EXCEEDED`; at used=9 returns status.
  3. limit `-1` → never throws, `remaining` is `Number.MAX_SAFE_INTEGER`.
  4. `checkBulkRows(…, 51)` under free (cap 50) throws `QUOTA_EXCEEDED`; `50` passes; cap `-1` always passes.
  5. `consumeDomainLookups` issues an upsert incrementing `domain_lookups_used` (assert the `onConflictDoUpdate` set includes `domain_lookups_used` and `count` is untouched or incremented per your implementation — pin whichever you implement).
- [ ] **Step 2: Run to verify failure** — `npx vitest run src/services/billing/program-quota.test.ts` → FAIL (module not found).
- [ ] **Step 3: Implement** —

```ts
// src/services/billing/program-quota.ts
// Program (4-tools) quota over usage_counters + getProgramLimits.
// usage_counters is bucketed per (user_id, tool_id, day): ALL reads SUM across tool_ids.
import { and, eq, sql } from 'drizzle-orm';
import type { Database } from '../../db';
import { usage_counters } from '../../db/schema';
import { ErrorCode, ServiceError } from '../../errors/service-error';
import { getProgramLimits } from './program-limits';

const UNLIMITED = -1;

// Mirror emit.ts incrementUsageCounter's `day` computation EXACTLY (UTC date string).
function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

async function sumTodayColumn(db: Database, userId: string, column: 'domain_lookups_used' | 'bulk_rows_used'): Promise<number> {
  const col = column === 'domain_lookups_used' ? usage_counters.domain_lookups_used : usage_counters.bulk_rows_used;
  const rows = await db
    .select({ total: sql<number>`coalesce(sum(${col}), 0)` })
    .from(usage_counters)
    .where(and(eq(usage_counters.user_id, userId), eq(usage_counters.day, todayUtc())));
  return Number(rows[0]?.total ?? 0);
}

export interface ProgramQuotaStatus { used: number; limit: number; remaining: number }

export async function getDomainLookupStatus(db: Database, userId: string): Promise<ProgramQuotaStatus> {
  const limits = await getProgramLimits(db, userId);
  const used = await sumTodayColumn(db, userId, 'domain_lookups_used');
  const limit = limits.domainLookupsDay;
  const remaining = limit === UNLIMITED ? Number.MAX_SAFE_INTEGER : Math.max(0, limit - used);
  return { used, limit, remaining };
}

export async function checkDomainLookups(db: Database, userId: string, count = 1): Promise<ProgramQuotaStatus> {
  const status = await getDomainLookupStatus(db, userId);
  if (status.limit !== UNLIMITED && status.used + count > status.limit) {
    throw new ServiceError(ErrorCode.QUOTA_EXCEEDED, `domain lookups: ${status.used}+${count} > ${status.limit}/day`);
  }
  return status;
}

async function consumeColumn(db: Database, userId: string, toolId: string, column: 'domain_lookups_used' | 'bulk_rows_used', count: number): Promise<void> {
  const col = column === 'domain_lookups_used' ? usage_counters.domain_lookups_used : usage_counters.bulk_rows_used;
  await db
    .insert(usage_counters)
    .values({ user_id: userId, tool_id: toolId, day: todayUtc(), count: 0, [column]: count } as never)
    .onConflictDoUpdate({
      target: [usage_counters.user_id, usage_counters.tool_id, usage_counters.day],
      set: { [column]: sql`${col} + ${count}`, updated_at: new Date() } as never,
    });
}

export async function consumeDomainLookups(db: Database, userId: string, toolId: string, count = 1): Promise<void> {
  await consumeColumn(db, userId, toolId, 'domain_lookups_used', count);
}

export async function checkBulkRows(db: Database, userId: string, rowCount: number): Promise<void> {
  const limits = await getProgramLimits(db, userId);
  if (limits.bulkRowsCap !== UNLIMITED && rowCount > limits.bulkRowsCap) {
    throw new ServiceError(ErrorCode.QUOTA_EXCEEDED, `bulk rows: ${rowCount} > cap ${limits.bulkRowsCap}`);
  }
}

export async function consumeBulkRows(db: Database, userId: string, toolId: string, count: number): Promise<void> {
  await consumeColumn(db, userId, toolId, 'bulk_rows_used', count);
}
```

  Adjust the two `as never` casts to real types if the schema's insert type accepts the computed column keys directly (prefer typed; the cast is a fallback). If `usage_counters.day` is not a plain `YYYY-MM-DD` string column, mirror whatever `emit.ts` writes.
- [ ] **Step 4: Run tests + typecheck** — `npx vitest run src/services/billing/program-quota.test.ts` → PASS; `npx tsc -b --noEmit` → exit 0.
- [ ] **Step 5: Commit** — `git add src/services/billing/program-quota.*` → `feat(domains): program quota service over usage_counters (sums across tool_ids)`

---

### Task 2: Cached lookup orchestrator (`lookup.ts`)

**Files:**
- Create: `fyxel-backend/src/services/valuation/lookup.ts`
- Test: `fyxel-backend/src/services/valuation/lookup.test.ts`

**Interfaces:**
- Consumes: `normalizeDomain` (`normalize.ts:37`), `valueDomains`/`ValuationEnv`/`VALUATION_MODEL_VERSION`/`VALUATION_COST_USD_PER_DOMAIN` (`replicate.ts`), Task 1's `checkDomainLookups`/`consumeDomainLookups`, Drizzle models `domains`/`domain_valuations` (`schema.ts:5887-5922`), `tool_runs` insert idiom (`src/routes/ai/run.ts:463-490`).
- Produces (Task 3/4/6 rely on):

```ts
export const VALUATION_CACHE_DAYS = 30;
export type DomainLookupRow =
  | { input: string; domain: string; unicode: string; auction_usd: number; marketplace_usd: number; brokerage_usd: number; cached: boolean; valued_at: string; model_version: string; source: 'replicate' | 'self_hosted' }
  | { input: string; error: string }; // error ∈ normalize errors ∪ replicate per-domain errors
export async function lookupDomains(args: {
  db: Database; env: ValuationEnv; userId: string; toolId: string;
  inputs: string[];            // raw user strings, 1..N (caller caps N)
  forceFresh?: boolean;        // bypass cache (portfolio revalue); every success billed
}): Promise<{ results: DomainLookupRow[]; billedCount: number }>;
```

**Behavior (implement exactly):**
1. Normalize every input; invalid → `{ input, error }` rows (never bill). Dedupe by ascii (keep first input string per ascii).
2. Unless `forceFresh`: for each ascii, find `domains` row + latest `domain_valuations` row with `valued_at > now() − 30 days` (use the `(domain_id, valued_at DESC)` index; one query with `inArray` + window or per-domain `orderBy/limit 1` loop — either is acceptable at this scale). Hits → `cached: true` rows, zero billing.
3. Misses (or all, when `forceFresh`): `await checkDomainLookups(db, userId, missCount)` BEFORE calling Replicate. Then `valueDomains(missAsciis, env)`.
4. Per successful result: upsert `domains` (`.onConflictDoNothing()` then select id, or `.onConflictDoUpdate` no-op returning id), insert `domain_valuations` row (`auction_usd`/`marketplace_usd`/`brokerage_usd` as strings for numeric columns, `model_version: VALUATION_MODEL_VERSION`, `source: 'replicate'`). Per failed result: `{ input, error }` row, not billed.
5. `billedCount` = number of successful fresh valuations. If > 0: `consumeDomainLookups(db, userId, toolId, billedCount)` + one `tool_runs` insert with `status: 'succeeded'`, `metadata: { gpu: { cost: billedCount * VALUATION_COST_USD_PER_DOMAIN }, domains: successfulAsciis, cached_hits: hitCount }`. (`metadata.gpu.cost` feeds the generated `gpu_cost_usd` column.)
6. Provider fully down (every miss errored) → still return rows; no billing; no throw.

- [ ] **Step 1: Write failing tests** — mock `valueDomains` (vi.mock `./replicate` keeping real constants via `importActual`), mock db with the harness style used in `replicate.test.ts`/`program-limits.test.ts`. Cases: (a) cache hit within 30d → `cached: true`, `valueDomains` NOT called, billedCount 0; (b) stale valuation (31d) → miss path, billed; (c) invalid input → error row, no quota call; (d) quota exhausted → `QUOTA_EXCEEDED` thrown before `valueDomains`; (e) mixed provider success/error → only successes billed; (f) `forceFresh` skips cache reads; (g) tool_runs metadata carries `gpu.cost` = billed × 0.0001.
- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement per the behavior spec above.** Keep it one file; small pure helpers (`splitNormalized`, `partitionCached`) are fine inline.
- [ ] **Step 4: Run tests + typecheck** — target file PASS, `npx tsc -b --noEmit` exit 0.
- [ ] **Step 5: Commit** — `feat(domains): cached lookup orchestrator (30d cache, quota, gpu-cost tool_runs)`

---

### Task 3: Lookup/history/bulk routes + inventory entry

**Files:**
- Create: `fyxel-backend/src/routes/domains/index.ts`
- Modify: `fyxel-backend/src/index.ts` (mount `/api/domains`)
- Modify: the tools inventory JSON consumed by `src/db/seeds/tools-inventory.ts` — add ONE entry, `tool_id: 'domains.valuation'`, `slug: 'domain-valuation'`, in the SEO category (design decision #5; find the exact `category_id` by grepping the inventory for the SEO category's other tools), `flags: { enabled: true, coming_soon: false }`, `entitlements: { requires_auth: true }`, short_description mentioning appraisal/valuation.
- Test: `fyxel-backend/src/routes/domains/index.test.ts`

**Interfaces:**
- Consumes: Task 2 `lookupDomains`; Task 1 `checkBulkRows`/`consumeBulkRows`/`getDomainLookupStatus`; `optionalClerkAuth` + `rateLimit(LIMITS.serverSideToolRun)` (`rate-limit.ts:431`); `export_records` model (`schema.ts:5842-5885`); `normalizeDomain`.
- Produces routes (portal Phase 1B consumes; all require auth — `if (!userId) throw new ServiceError(ErrorCode.FORBIDDEN, 'auth required')`):
  - `POST /api/domains/value` body `{ domains: string[] }` (zod: `z.object({ domains: z.array(z.string().min(1).max(300)).min(1).max(10) }).strict()`) → `{ success: true, data: { results: DomainLookupRow[], quota: ProgramQuotaStatus } }` (quota = post-consumption status).
  - `GET /api/domains/quota` → `{ success: true, data: ProgramQuotaStatus }`.
  - `GET /api/domains/history?limit=50` → user's `tool_runs` rows for the domains tool (id resolved from `tools` by slug once per request), newest first, mapped to `{ at, domains, cached_hits, billed }` from metadata → `{ success: true, data: { runs } }`.
  - `POST /api/domains/bulk` body `{ domains: string[], idempotency_key: z.string().min(8).max(128) }` → normalize+dedupe server-side; reject if 0 valid; `checkBulkRows(db, userId, validCount)`; **idempotency**: if an `export_records` row exists for `(user_id, idempotency_key)` in status `queued|processing` (partial unique index from 0075), return that row's id with `reused: true` instead of erroring; else insert `export_records` `{ user_id, format: 'csv', source: 'processor', status: 'queued', idempotency_key, progress_json: { domains: [ascii...], cursor: 0, rows_done: 0, errors: 0 } }`; `consumeBulkRows(db, userId, toolId, validCount)` → `{ success: true, data: { export_record_id, row_count, invalid: [{input,error}...], reused? } }`.
  - `GET /api/domains/bulk/:id` → ownership-checked export_records row → `{ success: true, data: { id, status, progress: progress_json, job_id, r2_key, error, created_at, completed_at } }`.
- Route wiring mirrors `detect.ts:70-99`: `domainsApp.use('*', optionalClerkAuth)`; `rateLimit(LIMITS.serverSideToolRun)` chained on the two POSTs; errors via `handleServiceError`.

- [ ] **Step 1: Write failing route tests** — use the existing route-test harness style (find a sibling route test, e.g. for internal/credits, and mirror its app-invocation approach). Cases: unauthenticated POST /value → 4xx FORBIDDEN envelope; happy lookup (mock `lookupDomains`); `/bulk` with 51 rows free → QUOTA_EXCEEDED; `/bulk` idempotent resubmit returns same id + `reused: true`; `/bulk/:id` of another user → NOT_FOUND (don't leak existence); history maps metadata.
- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement routes + mount** (`src/index.ts`: import + `app.route('/api/domains', domainsApp)` near the other tool mounts). Add the inventory JSON entry.
- [ ] **Step 4: Run tests + typecheck** — PASS + exit 0.
- [ ] **Step 5: Commit** — `feat(domains): lookup/quota/history/bulk routes + domains.valuation inventory entry`

---

### Task 4: Portfolio routes

**Files:**
- Create: `fyxel-backend/src/routes/domains/portfolios.ts` (sub-app mounted from `routes/domains/index.ts` at `/portfolios` so URLs are `/api/domains/portfolios/*`)
- Test: `fyxel-backend/src/routes/domains/portfolios.test.ts`

**Interfaces:**
- Consumes: models `portfolios`/`portfolio_domains`/`domains`/`domain_valuations`; `getProgramLimits` (`portfoliosCap`); Task 2 `lookupDomains` (revalue = `forceFresh: true`); `normalizeDomain`.
- Produces (auth required on all):
  - `GET /api/domains/portfolios` → list user's portfolios with `{ id, name, domain_count, total_marketplace_usd, created_at }` (totals from each domain's latest valuation; LEFT JOIN + `DISTINCT ON`-equivalent via a lateral/`max(valued_at)` subquery — a two-query implementation (portfolios, then latest valuations for all member domains) is acceptable and simpler than one SQL statement).
  - `POST /api/domains/portfolios` `{ name: z.string().min(1).max(120) }` → enforce `portfoliosCap` (count user's rows; `-1` unlimited) → created row.
  - `DELETE /api/domains/portfolios/:id` → ownership check → delete (cascades member rows).
  - `POST /api/domains/portfolios/:id/domains` `{ domain: string }` → normalize; upsert `domains` row; insert `portfolio_domains` `.onConflictDoNothing()`; return member row + current latest valuation if any (adding is FREE — no lookup call, no billing; the UI offers Revalue for pricing).
  - `DELETE /api/domains/portfolios/:id/domains/:domainId` → ownership via join → delete.
  - `POST /api/domains/portfolios/:id/revalue` → collect member asciis → `lookupDomains({ …, inputs, forceFresh: true })` (bills per Task 2 rules; QUOTA_EXCEEDED propagates) → `{ success: true, data: { results, billedCount } }`.
- Ownership failures are `NOT_FOUND` (never `FORBIDDEN` — don't leak existence).

- [ ] **Step 1: Failing tests** — cap enforcement (free cap 1: second create → QUOTA_EXCEEDED), add/dedupe member, cross-user :id → NOT_FOUND, revalue calls `lookupDomains` with `forceFresh: true` (mock).
- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Tests + typecheck PASS.**
- [ ] **Step 5: Commit** — `feat(domains): portfolio CRUD + member management + sync revalue`

---

### Task 5: Alerts + shared reports routes

**Files:**
- Create: `fyxel-backend/src/routes/domains/alerts-reports.ts` (mounted from `routes/domains/index.ts`: alerts at `/alerts`, reports at `/reports`)
- Modify: `fyxel-backend/src/index.ts` ONLY if the public report route needs a separate unauthenticated mount (`GET /api/domains/reports/:slug` stays on the same sub-app — it simply skips the userId requirement).
- Test: `fyxel-backend/src/routes/domains/alerts-reports.test.ts`

**Interfaces:**
- Consumes: models `domain_alerts`/`shared_reports`/`portfolios`/`domains`/`domain_valuations`.
- Produces:
  - `POST /api/domains/alerts` `{ portfolio_id?: uuid, domain_id?: uuid, threshold_pct: z.number().positive().max(1000), direction: z.enum(['up','down','both']).default('both') }` — exactly one of portfolio_id/domain_id (zod `.refine`); ownership check on portfolio; for domain_id verify the domain exists → row.
  - `GET /api/domains/alerts` → user's alerts with joined target name/domain.
  - `PATCH /api/domains/alerts/:id` `{ active: boolean }` → toggle.
  - `DELETE /api/domains/alerts/:id`.
  - `POST /api/domains/reports` `{ kind: z.enum(['domain','portfolio']), target_id: uuid, expires_in_days: z.number().int().min(1).max(90).optional() }` — ownership: portfolio must be user's; for `kind: 'domain'` the domain must exist (domains are global — a domain report shares public cache data, that's fine). Slug: 32 hex chars from `crypto.getRandomValues(new Uint8Array(16))`. → `{ slug, url_path: '/r/' + slug }`.
  - `GET /api/domains/reports/:slug` — **PUBLIC (no auth)**: 404 if missing or `expires_at < now()`; returns snapshot: for `domain` → domain + latest 12 valuations (history series); for `portfolio` → name + members each with latest valuation + totals. Never include user_id/email in the payload.
  - `DELETE /api/domains/reports/:slug` — owner only.

- [ ] **Step 1: Failing tests** — refine-violation (both/neither target) → VALIDATION_ERROR; alert on another user's portfolio → NOT_FOUND; public GET works with no auth; expired slug → NOT_FOUND; payload contains no user identifiers (assert).
- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Tests + typecheck PASS.**
- [ ] **Step 5: Commit** — `feat(domains): alerts CRUD + public shared reports`

---

### Task 6: Weekly revalue + alert evaluation cron

**Files:**
- Create: `fyxel-backend/src/cron/domains-weekly.ts`
- Modify: `fyxel-backend/src/index.ts` — inside `scheduled()`'s existing `'0 2 * * *'` case, append one `ctx.waitUntil(runDomainsWeekly({ env, scheduledTime: controller.scheduledTime }).catch((err) => console.error('[cron] domains-weekly failed:', err)))` — same never-throw pattern as the other daily jobs (`index.ts:1253-1309`). **Do not add a new cron string** (free-tier cron-slot ceiling).
- Test: `fyxel-backend/src/cron/domains-weekly.test.ts`

**Interfaces:**
- Consumes: raw `valueDomains` from `replicate.ts` directly (NOT Task 2's `lookupDomains` — cron revaluation is unbilled platform work with its own staleness query; the user-facing quota/billing path does not apply); models; existing email service `src/services/email/send.ts` (fail-soft: unset `POSTMARK_SERVER_TOKEN` → skipped outcome, never throws).
- Produces: `export async function runDomainsWeekly(args: { env: WorkerEnv; scheduledTime: number }): Promise<{ ran: boolean; revalued: number; alertsTriggered: number }>`

**Behavior:**
1. Gate: only run when `new Date(scheduledTime).getUTCDay() === 1` (Mondays); otherwise `{ ran: false, ... }`.
2. Select distinct domain_ids that are members of any portfolio owned by a user who has ≥1 `active` alert OR any portfolio at all, whose latest valuation is older than 7 days. **Cap at 2000 domains per run** (log the drop count if capped).
3. Value them via `valueDomains(asciis, env)` directly in chunks of ≤`MAX_DOMAINS_PER_PREDICTION` — cron revaluation is a PLATFORM cost, not user-billed: do NOT call quota/consume; write ONE `tool_runs` row with `user_id: null`-equivalent system marker if the schema requires user_id, else skip the tool_runs row and record cost in the cron result log (check `tool_runs.user_id` nullability; if NOT NULL, skip the row — the Replicate spend still totals from bulk/lookup rows and this is a capped ≤$0.20/run).
4. Insert new `domain_valuations` rows.
5. Alert evaluation: for each active alert, compute pct change between the two most recent valuations of the target (portfolio → sum of `marketplace_usd`; domain → its `marketplace_usd`). Trigger when `|change| ≥ threshold_pct` AND direction matches sign (`up` = increase only, `down` = decrease only, `both` = either). On trigger: set `last_triggered_at = now()`, and send email via the global email service (subject key style: stable English identifier; body = plain factual summary — value before/after/percent). **Skip alerts triggered within the last 6 days** (`last_triggered_at` guard) to avoid weekly spam on a still-breached threshold.
6. Everything is best-effort: wrap each phase; a Replicate failure aborts revaluation but alert evaluation still runs on existing data.

- [ ] **Step 1: Failing tests** — non-Monday no-op; Monday selects only stale domains; alert math: +12% with threshold 10 direction `up` triggers, direction `down` does not; 6-day retrigger guard; email failure does not throw.
- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Tests + typecheck PASS.**
- [ ] **Step 5: Commit** — `feat(domains): weekly portfolio revalue + alert evaluation cron (Mon 02:00 UTC)`

---

### Task 7: Real `valuation_bulk` processor handler

**Files (fyxel-processor):**
- Create: `apps/processor/src/services/replicateValuation.ts` — port of the backend client. Copy `fyxel-backend/src/services/valuation/replicate.ts` and adapt: env from `process.env.REPLICATE_API_TOKEN` (via `env.ts`), replace `ServiceError` throws with plain `Error` subclasses (`ValuationConfigError`, `ValuationInputError`). Keep the identical retry/backoff/partial-success contract and the same exported constants. Header comment: twin-file note pointing at the backend original.
- Create: `apps/processor/src/db/programRepo.ts` — raw parameterized SQL against the **public** schema (same pool as `jobsRepo.ts` — reuse its pool/client export):

```ts
export interface ExportRecordRow { id: string; user_id: string; format: string; status: string; progress_json: { domains: string[]; cursor: number; rows_done: number; errors: number } | null; idempotency_key: string | null }
export async function claimExportRecord(id: string, userId: string, jobId: string): Promise<ExportRecordRow | null>;
// UPDATE public.export_records SET status='processing', job_id=$jobId WHERE id=$id AND user_id=$userId AND status IN ('queued','processing') RETURNING ... ;
// 'processing' allowed for retry/resume after a crashed attempt. NULL → hard fail (MUST #3).
export async function updateExportProgress(id: string, progress: object): Promise<void>;
export async function completeExportRecord(id: string, r2Key: string): Promise<void>; // status='done', r2_key, completed_at=now()
export async function failExportRecord(id: string, error: string): Promise<void>;     // status='failed', error
export async function upsertValuations(rows: Array<{ ascii: string; unicode: string; auction: number; marketplace: number; brokerage: number; modelVersion: string }>): Promise<void>;
// per row: INSERT INTO public.domains(domain, display_unicode) VALUES ... ON CONFLICT (domain) DO UPDATE SET display_unicode = EXCLUDED.display_unicode RETURNING id;
// then INSERT INTO public.domain_valuations(domain_id, auction_usd, marketplace_usd, brokerage_usd, model_version, source) VALUES (..., 'replicate');
```

- Modify: `apps/processor/src/env.ts` — add `REPLICATE_API_TOKEN: z.string().optional()` (unset → handler fails the job with a config error, matching the FYXEL_API_URL optional idiom at `env.ts:35-39`).
- Rewrite: `apps/processor/src/jobs/valuationBulk.ts` (replacing the phase0 skeleton — keep `phase0.ts` itself; the other 6 skeletons still use it).
- Test: `apps/processor/src/jobs/valuationBulk.test.ts` (mock programRepo + replicateValuation + r2 uploadFrom).

**Handler behavior (implement exactly):**
1. `valuationBulkParams.parse(ctx.params)` → `{ export_record_id, idempotency_key }`.
2. `claimExportRecord(export_record_id, ctx.userId, ctx.jobId)` → `null` → throw `Error('export_record not found/not claimable for this user')` (job fails; **this is the MUST #3 gate** — no quota-charged backend row, no work).
3. Assert `record.format === 'csv'` else fail (**MUST #2**). Assert `record.idempotency_key === params.idempotency_key` if the record has one.
4. Domains come from `record.progress_json.domains` (NEVER from job params). Resume from `progress_json.cursor`.
5. Loop in chunks of **500** (checkpoint granularity; well under `MAX_DOMAINS_PER_PREDICTION`): `valueDomains(chunk)` → `upsertValuations(successes)` → accumulate result rows (both successes and `{domain, error}` rows) into an in-memory array AND append them to a CSV file in `ctx.workDir` incrementally → `updateExportProgress(id, { domains, cursor, rows_done, errors })` → `ctx.reportProgress({ percent: Math.round(cursor / total * 95) })`. Honor `ctx.signal.aborted` between chunks (throw to let the lane's retry resume from the checkpoint).
6. CSV columns: `domain,unicode,auction_usd,marketplace_usd,brokerage_usd,error` (empty error for successes). On resume, rebuild prior rows' CSV lines from `domain_valuations`? NO — keep it simple and deterministic: on resume with `cursor > 0`, re-run from cursor and only include rows from this run PLUS regenerate earlier rows by querying the latest valuation per already-done domain (one `upsertValuations`-module helper `latestValuations(asciis)`); document this in a comment.
7. Upload: `uploadFrom(localCsvPath, `program/exports/valuation_bulk/${export_record_id}.csv`, 'text/csv')` (same helper the skeleton used) → `completeExportRecord(id, key)` → `ctx.reportProgress({ percent: 100 })` → return `{ outputs: [] }` and `setResult(ctx.jobId, { export_record_id, r2_key: key, rows_done, errors })` (mirror `videoDetect.ts:132`'s setResult usage).
8. Any thrown error after claim: `failExportRecord(id, message)` in a finally-ish guard ONLY when attempts are exhausted is not knowable in-handler — instead: catch, `updateExportProgress` (persist checkpoint), write `failExportRecord` ONLY for non-retryable errors (config/ownership/format); rethrow otherwise so the lane retries.

- [ ] **Step 1: Failing tests** — claim-null → throws, no Replicate call; format mismatch → fails; happy path 1200 domains → 3 chunks, 3 progress updates, CSV rows == domains, completeExportRecord with the deterministic key; resume from cursor 500 → first chunk skipped; provider partial errors → error rows in CSV, `errors` count persisted; abort signal between chunks → throws after checkpoint.
- [ ] **Step 2: Run to verify failure** — `npx vitest run apps/processor/src/jobs/valuationBulk.test.ts`.
- [ ] **Step 3: Implement** (all four files).
- [ ] **Step 4: Tests + repo typecheck PASS** (`npx vitest run apps/processor/src/jobs` — the other job tests must stay green; run the repo's tsc check the same way earlier program tasks did).
- [ ] **Step 5: Commit** — `feat(processor): real valuation_bulk handler (checkpoint resume, cross-schema writeback, CSV export)`

---

### Task 8: Export download presign endpoint (apps/api)

**Files (fyxel-processor):**
- Create: `apps/api/src/routes/exports.ts` (or follow the existing route-registration pattern in apps/api — mirror how `/jobs` routes are registered)
- Test: colocated per apps/api's existing test convention.

**Interfaces:**
- Consumes: apps/api's existing Clerk JWT verification (same guard as `POST /jobs`), its R2 presigner (the machinery that presigns job outputs), and a read-only raw-SQL lookup of `public.export_records` (add `getExportRecordForUser(id, userId)` to a small apps/api-side repo module or reuse Task 7's `programRepo` if the workspace layout allows importing it — prefer whichever matches how apps/api and apps/processor currently share the pool; they do NOT share one, so write the 15-line query locally in apps/api).
- Produces: `GET /exports/:id/download` (auth: Clerk bearer) → 404 unless the record exists, belongs to the caller, `status === 'done'`, and has `r2_key` → `{ url, expiresAt }` presigned GET (same TTL convention as job-output presigns).

- [ ] **Step 1: Failing tests** — other user's record → 404; status `processing` → 404 (or 409 — pick 404 for consistency with "don't leak"); done → presigned URL shape.
- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement + register route.**
- [ ] **Step 4: Tests + typecheck PASS.**
- [ ] **Step 5: Commit** — `feat(api): export_records download presign endpoint`

---

## DoD (Phase 1A)

- All 8 task suites green + both repos' typechecks clean.
- MUST #1/#2/#3 each pinned by at least one test (Task 1 case 1; Task 7 format assert; Task 7 claim-null).
- `POST /api/domains/value` round-trips against mocked Replicate in route tests; live smoke deferred until the operator sets `REPLICATE_API_TOKEN` (documented in SECRETS.md — already done in gap pass).
- No new migrations, no new cron strings, no processor `createJob` billing-hook changes.
- Final whole-branch review (opus) before merge, per SDD.

## Out of scope (Phase 1B — next plan)

Portal hub page `/tools/domains` + tabs, Lookup/Bulk/Portfolios/Alerts/History UIs, public report page `/r/:slug`, `SHIPPED_TOOL_PAGES` wrapper, i18n namespace ×3 locales, telemetry wiring (`captureProgramEvent`), USD+₹ display helper (major-unit — `formatMoney` is minor-unit, do NOT reuse), QuotaUpsellActions wiring. Also out: `report_pdf` PDF generation (needs the Phase-3 Puppeteer infra; the shareable web report ships in 1B), `portfolio_revalue` processor job stays a skeleton (sync route covers Phase-1 scale).
