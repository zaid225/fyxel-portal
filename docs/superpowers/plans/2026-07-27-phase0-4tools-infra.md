# Phase 0 — 4-Tools Program Shared Infrastructure Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Land every shared foundation the 4-tools program needs — schema, plan limits, document schemas, processor job types, Replicate client, GPU inference service, analytics events — so Phase 1 (Domains) builds on tested rails.

**Architecture:** Extend the three existing repos in place (no new workspace): `fyxel-backend` gets migration 0075 + Drizzle models + plan-limit extensions; `fyxel-processor` gets 7 new Tool-enum job types in its existing DB-poll lane plus a new Python inference service; `fyxel-portal` gets the shared Zod document schemas and the typed PostHog event union. No pg-boss, no parallel billing — approved reconciliation (design doc 2026-07-27).

**Tech Stack:** Drizzle ORM (hand-written SQL migrations), Hono, Zod, Node 20 (processor), Python 3.11 + FastAPI + rembg (Modal ASGI), Replicate REST API, PostHog.

## Global Constraints

- Migrations are **hand-written numbered SQL** in `fyxel-backend/src/db/migrations/` — `drizzle-kit generate` is broken in this repo. Next number: **0075**. Apply via psql/`db:push` workflow; NEVER run DDL against prod yourself — the user applies it (session precedent).
- Backend typecheck: `npx tsc -b --noEmit` in `fyxel-backend`. Portal: `npx tsc -b --noEmit --force`. Tests: `npx vitest run <path>`.
- Processor memory rules (2 GB droplets): job payloads carry **R2 keys, never blobs**; handlers must be idempotent (at-least-once delivery).
- Replicate model pinned: `humbleworth/price-predict-v1` version `a925db842c707850e4ca7b7e86b217692b0353a9ca05eb028802c4a85db93843`; input `{ domains: "a.com, b.net" }` comma-separated, ≤2,560/prediction; output 3 channels (auction, marketplace, brokerage); cost 0.0001 USD/domain.
- Inference HMAC contract: headers `X-Nexvert-Timestamp` + `X-Nexvert-Signature = hex(HMAC_SHA256(secret, timestamp + "." + rawBody))`; reject |now−ts| > 300 s; constant-time compare.
- i18n (PRD-19): backend emits stable error CODES only; no user-facing English in throws destined for UI.
- All doc schemas `.strict()`, versioned. Plan caps live in DB (`subscription_plans` metadata), never code constants.
- Secrets via wrangler secrets / processor env — never in code. New env names: `REPLICATE_API_TOKEN`, `VALUATION_SOURCE` (default `replicate`), `INFERENCE_BASE_URL`, `INFERENCE_HMAC_SECRET`.

## File Structure (all new/modified files)

```
fyxel-backend/
  src/db/migrations/0075_program_4tools.sql          # Task 1
  src/db/schema.ts                                    # Task 2 (append tables)
  src/db/seeds/program-plan-limits.ts                 # Task 3
  src/services/valuation/replicate.ts                 # Task 6
  src/services/valuation/normalize.ts                 # Task 5 (backend mirror)
fyxel-portal/
  src/lib/schemas/program/docs.ts                     # Task 5 (TemplateDoc/DeckDoc/CardDoc)
  src/lib/schemas/program/domain.ts                   # Task 5 (normalize transform)
  src/lib/analytics/program-events.ts                 # Task 8
fyxel-processor/
  packages/shared/src/constants/index.ts              # Task 4 (Tool enum + PARAMS_ONLY + VIDEO_TOOLS untouched)
  packages/shared/src/schemas/toolParams.ts           # Task 4 (param schemas for 7 jobs)
  apps/processor/src/jobs/{exportPptx,exportPrint,templateThumbnail,valuationBulk,portfolioRevalue,reportPdf}.ts  # Task 4
  apps/processor/src/jobs/registry.ts                 # Task 4 (register handlers)
  services/inference/{app.py,hmac_auth.py,tasks/bg_removal.py,modal_app.py,Dockerfile,requirements.txt,README.md}  # Task 7
```

---

### Task 1: Migration 0075 — all program tables

**Files:**
- Create: `fyxel-backend/src/db/migrations/0075_program_4tools.sql`

**Interfaces:**
- Produces: tables `templates, projects, assets, export_records, domains, domain_valuations, portfolios, portfolio_domains, domain_alerts, shared_reports` consumed by Tasks 2, 4, 6 and Phases 1–4. Reuses EXISTING `usage_counters`, `tool_runs`, `user_credits`, `audit_logs` — do NOT create parallels.

- [ ] **Step 1: Write the migration SQL exactly as below**

```sql
-- 0075_program_4tools.sql — 4-tools program foundation (PPT / Cards / Domains / Template Studio).
-- Hand-written per repo workflow (drizzle-kit journal broken). Idempotent: IF NOT EXISTS everywhere.
-- Reuses existing usage_counters / tool_runs / user_credits / audit_logs — no parallel billing tables.

CREATE TABLE IF NOT EXISTS "templates" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tool" varchar(8) NOT NULL CHECK ("tool" IN ('ppt','card')),
  "category" varchar(64) NOT NULL,
  "name" varchar(120) NOT NULL,
  "tags" text[] NOT NULL DEFAULT '{}',
  "is_pro" boolean NOT NULL DEFAULT false,
  "status" varchar(12) NOT NULL DEFAULT 'draft' CHECK ("status" IN ('draft','published','archived')),
  "version" integer NOT NULL DEFAULT 1,
  "doc_json" jsonb NOT NULL,
  "thumbnail_r2_key" text,
  "created_by" text NOT NULL,
  "usage_count" integer NOT NULL DEFAULT 0,
  "published_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "idx_templates_gallery" ON "templates" ("tool","status","category");
CREATE INDEX IF NOT EXISTS "idx_templates_usage" ON "templates" ("usage_count" DESC) WHERE "status" = 'published';

CREATE TABLE IF NOT EXISTS "projects" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" text NOT NULL,
  "tool" varchar(8) NOT NULL CHECK ("tool" IN ('ppt','card')),
  "title" varchar(120) NOT NULL DEFAULT 'Untitled',
  "data_json" jsonb NOT NULL,
  "doc_version" integer NOT NULL DEFAULT 1,        -- optimistic autosave lock (409 on mismatch)
  "template_id" uuid REFERENCES "templates"("id") ON DELETE SET NULL,
  "template_version" integer,
  "thumbnail_r2_key" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  "deleted_at" timestamptz
);
CREATE INDEX IF NOT EXISTS "idx_projects_user" ON "projects" ("user_id","tool") WHERE "deleted_at" IS NULL;

CREATE TABLE IF NOT EXISTS "assets" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" text NOT NULL,
  "project_id" uuid REFERENCES "projects"("id") ON DELETE SET NULL,
  "template_id" uuid REFERENCES "templates"("id") ON DELETE SET NULL,
  "r2_key" text NOT NULL,
  "mime" varchar(64) NOT NULL,
  "bytes" integer NOT NULL,
  "width" integer,
  "height" integer,
  "status" varchar(12) NOT NULL DEFAULT 'pending' CHECK ("status" IN ('pending','committed','orphaned')),
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "idx_assets_user" ON "assets" ("user_id");
CREATE INDEX IF NOT EXISTS "idx_assets_orphan_scan" ON "assets" ("status","created_at") WHERE "status" = 'pending';

CREATE TABLE IF NOT EXISTS "export_records" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" text NOT NULL,
  "project_id" uuid REFERENCES "projects"("id") ON DELETE SET NULL,
  "format" varchar(12) NOT NULL CHECK ("format" IN ('pptx','pdf','png','zip','csv','report_pdf')),
  "watermark" boolean NOT NULL DEFAULT false,
  "source" varchar(10) NOT NULL CHECK ("source" IN ('client','processor')),
  "job_id" uuid,                                    -- existing jobs-lane id (processor)
  "status" varchar(12) NOT NULL DEFAULT 'queued' CHECK ("status" IN ('queued','processing','done','failed')),
  "progress_json" jsonb,                            -- bulk-valuation checkpoints resume from here
  "idempotency_key" text,
  "r2_key" text,
  "error" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "completed_at" timestamptz
);
CREATE INDEX IF NOT EXISTS "idx_export_records_user" ON "export_records" ("user_id","created_at" DESC);
CREATE UNIQUE INDEX IF NOT EXISTS "idx_export_records_idem" ON "export_records" ("user_id","idempotency_key") WHERE "idempotency_key" IS NOT NULL AND "status" IN ('queued','processing');

CREATE TABLE IF NOT EXISTS "domains" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "domain" text NOT NULL UNIQUE,                    -- normalized ASCII/punycode
  "display_unicode" text,
  "created_at" timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "domain_valuations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "domain_id" uuid NOT NULL REFERENCES "domains"("id") ON DELETE CASCADE,
  "auction_usd" numeric(14,2) NOT NULL,
  "marketplace_usd" numeric(14,2) NOT NULL,
  "brokerage_usd" numeric(14,2) NOT NULL,
  "model_version" text NOT NULL,
  "source" varchar(12) NOT NULL DEFAULT 'replicate' CHECK ("source" IN ('replicate','self_hosted')),
  "valued_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "idx_domain_valuations_latest" ON "domain_valuations" ("domain_id","valued_at" DESC);

CREATE TABLE IF NOT EXISTS "portfolios" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" text NOT NULL,
  "name" varchar(120) NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "idx_portfolios_user" ON "portfolios" ("user_id");

CREATE TABLE IF NOT EXISTS "portfolio_domains" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "portfolio_id" uuid NOT NULL REFERENCES "portfolios"("id") ON DELETE CASCADE,
  "domain_id" uuid NOT NULL REFERENCES "domains"("id") ON DELETE CASCADE,
  "added_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "portfolio_domains_unique" UNIQUE ("portfolio_id","domain_id")
);

CREATE TABLE IF NOT EXISTS "domain_alerts" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" text NOT NULL,
  "portfolio_id" uuid REFERENCES "portfolios"("id") ON DELETE CASCADE,
  "domain_id" uuid REFERENCES "domains"("id") ON DELETE CASCADE,
  "threshold_pct" numeric(6,2) NOT NULL,
  "direction" varchar(6) NOT NULL DEFAULT 'both' CHECK ("direction" IN ('up','down','both')),
  "active" boolean NOT NULL DEFAULT true,
  "last_triggered_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "domain_alerts_target" CHECK (("portfolio_id" IS NOT NULL) OR ("domain_id" IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS "idx_domain_alerts_user" ON "domain_alerts" ("user_id") WHERE "active" = true;

CREATE TABLE IF NOT EXISTS "shared_reports" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" text NOT NULL,
  "kind" varchar(10) NOT NULL CHECK ("kind" IN ('domain','portfolio')),
  "target_id" uuid NOT NULL,
  "slug" text NOT NULL UNIQUE,                      -- unguessable (32+ hex chars)
  "expires_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT now()
);

-- usage_counters: add program counters (existing table; additive columns).
ALTER TABLE "usage_counters" ADD COLUMN IF NOT EXISTS "exports_used" integer NOT NULL DEFAULT 0;
ALTER TABLE "usage_counters" ADD COLUMN IF NOT EXISTS "bg_removals_used" integer NOT NULL DEFAULT 0;
ALTER TABLE "usage_counters" ADD COLUMN IF NOT EXISTS "domain_lookups_used" integer NOT NULL DEFAULT 0;  -- daily reset handled in code by (user, date) window
ALTER TABLE "usage_counters" ADD COLUMN IF NOT EXISTS "bulk_rows_used" integer NOT NULL DEFAULT 0;
ALTER TABLE "usage_counters" ADD COLUMN IF NOT EXISTS "storage_bytes" bigint NOT NULL DEFAULT 0;
ALTER TABLE "usage_counters" ADD COLUMN IF NOT EXISTS "projects_count" integer NOT NULL DEFAULT 0;
```

- [ ] **Step 2: Sanity-parse the SQL locally** (no prod apply — user applies)

Run: `node -e "const s=require('fs').readFileSync('src/db/migrations/0075_program_4tools.sql','utf8'); console.log('stmts:', s.split(';').filter(x=>x.trim()).length)"` from `fyxel-backend`.
Expected: `stmts: 30` (±2). No exceptions.

- [ ] **Step 3: Commit**

```bash
git add src/db/migrations/0075_program_4tools.sql
git commit -m "feat(db): migration 0075 — 4-tools program tables (templates/projects/assets/exports/domains suite)"
```

---

### Task 2: Drizzle models for the 0075 tables

**Files:**
- Modify: `fyxel-backend/src/db/schema.ts` (append after the last existing table block)

**Interfaces:**
- Consumes: Task 1 table DDL (names/columns must match EXACTLY).
- Produces: exported Drizzle tables `templates, projects, assets, export_records, domains, domain_valuations, portfolios, portfolio_domains, domain_alerts, shared_reports` for route/service code in Phases 1–4.

- [ ] **Step 1: Append the Drizzle definitions** — mirror the SQL of Task 1 1:1 using the file's existing conventions (`pgTable`, `varchar`, `jsonb`, `timestamptz` via the repo's column helpers — READ two neighboring tables first, e.g. `user_subscriptions` and `tool_runs`, and copy their exact import/helper style; the repo uses `timestamp('x', { withTimezone: true })`). Every column in Task 1 appears; every index via the same `(table) => ({ ... })` style used elsewhere. `tool`/`status`/`format`/`source`/`kind`/`direction` as `varchar` with TS union types (`$type<'ppt'|'card'>()`), matching how existing tables encode enums-as-varchar (grep `subscription_status_v2` for the alternative pgEnum style — use varchar+CHECK to avoid new pg enums).

- [ ] **Step 2: Typecheck**

Run: `cd fyxel-backend && npx tsc -b --noEmit`
Expected: no output (exit 0).

- [ ] **Step 3: Commit**

```bash
git add src/db/schema.ts
git commit -m "feat(db): drizzle models for 4-tools program tables"
```

---

### Task 3: Plan-limit extensions (DB-driven caps)

**Files:**
- Create: `fyxel-backend/src/db/seeds/program-plan-limits.ts`
- Test: `fyxel-backend/src/services/billing/program-limits.test.ts`
- Create: `fyxel-backend/src/services/billing/program-limits.ts`

**Interfaces:**
- Consumes: existing `subscription_plans` table (limits live in its `metadata` jsonb — verify the existing key name by reading `entitlements.ts` first; extend the SAME object, do not add a new column).
- Produces: `getProgramLimits(db, userId): Promise<ProgramLimits>` where `ProgramLimits = { exportsMonth: number; aiCreditsMonth: number; bgRemovalsMonth: number; storageMb: number; projectsCap: number; domainLookupsDay: number; bulkRowsCap: number; portfoliosCap: number; brandKit: boolean; premiumModels: boolean; watermark: boolean }`. Free: `{10, 30, 3, 200, 10, 10, 50, 1, false, false, true}`. Pro: `{-1 (unlimited w/ abuse ceiling), 1000, 100, 5120, -1, 500, 2000, -1, true, true, false}`.

- [ ] **Step 1: Write the failing test**

```ts
// fyxel-backend/src/services/billing/program-limits.test.ts
import { describe, expect, it } from 'vitest';
import { resolveProgramLimits, PROGRAM_LIMIT_DEFAULTS } from './program-limits';

describe('resolveProgramLimits', () => {
  it('returns free defaults when plan metadata has no program block', () => {
    const l = resolveProgramLimits('free', null);
    expect(l.domainLookupsDay).toBe(10);
    expect(l.bulkRowsCap).toBe(50);
    expect(l.watermark).toBe(true);
  });
  it('returns pro defaults for pro-tier plans', () => {
    const l = resolveProgramLimits('pro', null);
    expect(l.domainLookupsDay).toBe(500);
    expect(l.bulkRowsCap).toBe(2000);
    expect(l.watermark).toBe(false);
  });
  it('DB metadata overrides defaults', () => {
    const l = resolveProgramLimits('free', { program_limits: { domainLookupsDay: 25 } });
    expect(l.domainLookupsDay).toBe(25);
    expect(l.bulkRowsCap).toBe(50); // untouched keys keep defaults
  });
  it('team/pro_plus map to the pro tier', () => {
    expect(resolveProgramLimits('team', null).premiumModels).toBe(true);
    expect(resolveProgramLimits('pro_plus', null).premiumModels).toBe(true);
  });
});
```

- [ ] **Step 2: Run to verify it fails** — `npx vitest run src/services/billing/program-limits.test.ts` → FAIL (module not found).

- [ ] **Step 3: Implement**

```ts
// fyxel-backend/src/services/billing/program-limits.ts
// DB-driven caps for the 4-tools program. Tier defaults here; per-plan override
// via subscription_plans.metadata.program_limits (partial). -1 = unlimited
// (abuse ceilings enforced separately).
export interface ProgramLimits {
  exportsMonth: number; aiCreditsMonth: number; bgRemovalsMonth: number;
  storageMb: number; projectsCap: number; domainLookupsDay: number;
  bulkRowsCap: number; portfoliosCap: number; brandKit: boolean;
  premiumModels: boolean; watermark: boolean;
}
const FREE: ProgramLimits = { exportsMonth: 10, aiCreditsMonth: 30, bgRemovalsMonth: 3, storageMb: 200, projectsCap: 10, domainLookupsDay: 10, bulkRowsCap: 50, portfoliosCap: 1, brandKit: false, premiumModels: false, watermark: true };
const PRO: ProgramLimits = { exportsMonth: -1, aiCreditsMonth: 1000, bgRemovalsMonth: 100, storageMb: 5120, projectsCap: -1, domainLookupsDay: 500, bulkRowsCap: 2000, portfoliosCap: -1, brandKit: true, premiumModels: true, watermark: false };
export const PROGRAM_LIMIT_DEFAULTS = { FREE, PRO };
const PRO_TIER = new Set(['pro', 'pro_plus', 'team']);

export function resolveProgramLimits(planSlug: string, metadata: Record<string, unknown> | null): ProgramLimits {
  const base = PRO_TIER.has(planSlug) ? PRO : FREE;
  const override = (metadata as { program_limits?: Partial<ProgramLimits> } | null)?.program_limits ?? {};
  return { ...base, ...override };
}
```
Plus `getProgramLimits(db, userId)` in the same file: look up the user's current plan slug via the existing entitlements/current-subscription query pattern (read `entitlements.ts` and reuse its plan-resolution helper — do not duplicate the query), then `resolveProgramLimits(slug, plan.metadata)`.
And `src/db/seeds/program-plan-limits.ts`: a seed script (following existing `seeds/*.ts` style) that writes the FREE/PRO objects into `subscription_plans.metadata.program_limits` for slugs free/starter→FREE and pro/pro_plus/team→PRO, preserving existing metadata keys (spread-merge).

- [ ] **Step 4: Run tests** — `npx vitest run src/services/billing/program-limits.test.ts` → PASS (4).
- [ ] **Step 5: Commit** — `git add -A src/services/billing src/db/seeds/program-plan-limits.ts && git commit -m "feat(billing): DB-driven program limits (free/pro caps, tier mapping)"`

---

### Task 4: Processor — 7 new job types in the existing lane

**Files:**
- Modify: `fyxel-processor/packages/shared/src/constants/index.ts` (extend `TOOLS` array + `PARAMS_ONLY_TOOLS` set)
- Modify: `fyxel-processor/packages/shared/src/schemas/toolParams.ts` (7 new `.strict()` param schemas + registry entries)
- Create: `fyxel-processor/apps/processor/src/jobs/exportPptx.ts`, `exportPrint.ts` (pdf+png share the Puppeteer path), `templateThumbnail.ts`, `valuationBulk.ts`, `portfolioRevalue.ts`, `reportPdf.ts`
- Modify: `fyxel-processor/apps/processor/src/jobs/registry.ts`
- Test: `fyxel-processor/packages/shared/src/schemas/toolParams.program.test.ts`

**Interfaces:**
- Consumes: existing `ToolHandler`/`HandlerContext` types (`apps/processor/src/jobs/types.ts`), existing R2 storage + DB helpers used by current handlers (read `videoCompress.ts` for the canonical handler shape first).
- Produces: Tool ids `export_pptx | export_pdf_print | export_png_print | template_thumbnail | valuation_bulk | portfolio_revalue | report_pdf`. Param schemas (all `.strict()`):
  - `exportPptxParams/exportPdfPrintParams/exportPngPrintParams = { export_record_id: uuid }`
  - `templateThumbnailParams = { template_id: uuid }`
  - `valuationBulkParams = { export_record_id: uuid, idempotency_key: string.min(8) }` (domain list/CSV key read from the export_records row)
  - `portfolioRevalueParams = { portfolio_id: uuid, force: boolean.default(false) }`
  - `reportPdfParams = { report_id: uuid }`
- These are **PARAMS_ONLY tools** (no assetIds) — add all 7 to `PARAMS_ONLY_TOOLS`.

- [ ] **Step 1: Failing test** — schema registry has all 7, `.strict()` rejects extras:

```ts
// packages/shared/src/schemas/toolParams.program.test.ts
import { describe, expect, it } from 'vitest';
import { parseToolParams } from './toolParams';
const CASES: Array<[string, Record<string, unknown>]> = [
  ['export_pptx', { export_record_id: '5f0c1f6a-0000-4000-8000-000000000001' }],
  ['export_pdf_print', { export_record_id: '5f0c1f6a-0000-4000-8000-000000000001' }],
  ['export_png_print', { export_record_id: '5f0c1f6a-0000-4000-8000-000000000001' }],
  ['template_thumbnail', { template_id: '5f0c1f6a-0000-4000-8000-000000000002' }],
  ['valuation_bulk', { export_record_id: '5f0c1f6a-0000-4000-8000-000000000001', idempotency_key: 'abcd1234' }],
  ['portfolio_revalue', { portfolio_id: '5f0c1f6a-0000-4000-8000-000000000003' }],
  ['report_pdf', { report_id: '5f0c1f6a-0000-4000-8000-000000000004' }],
];
describe('program tool params', () => {
  for (const [tool, params] of CASES) {
    it(`${tool} accepts its params and rejects extras`, () => {
      expect(() => parseToolParams(tool as never, params)).not.toThrow();
      expect(() => parseToolParams(tool as never, { ...params, extra: 1 })).toThrow();
    });
  }
});
```

- [ ] **Step 2: Run to fail** — `cd fyxel-processor && npx vitest run packages/shared/src/schemas/toolParams.program.test.ts` → FAIL (unknown tools).
- [ ] **Step 3: Implement** — add the 7 ids to `TOOLS`, `PARAMS_ONLY_TOOLS`, the 7 zod schemas + `toolParamSchemas` registry entries. Handler files: each exports a `ToolHandler` that (a) loads its target row, (b) if row already terminal → return success (idempotency), (c) Phase-0 skeleton behavior = mark the linked record `processing`→`done` writing a placeholder R2 text object `program/phase0/<id>.txt` via the existing storage helper (proves enqueue→process→R2→signed-URL round-trip); real rendering lands in Phases 1–4 and REPLACES the body, not the contract. Register all 7 in `registry.ts` HANDLERS (compiler enforces exhaustiveness).
- [ ] **Step 4: Test + typecheck** — vitest PASS (7); `npx tsc -b` clean.
- [ ] **Step 5: Commit** — `git commit -m "feat(jobs): 7 program job types in existing lane (skeleton handlers, strict params)"`

---

### Task 5: Zod document schemas + domain normalizer (portal + backend mirror)

**Files:**
- Create: `fyxel-portal/src/lib/schemas/program/docs.ts`, `fyxel-portal/src/lib/schemas/program/domain.ts`
- Create: `fyxel-backend/src/services/valuation/normalize.ts` (byte-identical logic to `domain.ts`'s normalizer — same function, Node `node:url` import)
- Test: `fyxel-portal/src/lib/schemas/program/__tests__/domain.test.ts`, `docs.test.ts`

**Interfaces:**
- Produces: `TemplateDocSchema`, `DeckDocSchema`, `CardDocSchema` (all `.strict()`, `version: z.literal(1)`, element discriminated union on `type: 'text'|'image'|'shape'|'chart'|'group'` with per-type payloads + shared `{ id, x, y, w, h, angle?, opacity?, locked? }`; DeckDoc adds `slides[{id, elements, notes, bg}]` + `meta{title, theme, palette, fonts}`; CardDoc adds `pages[]` + `preset` from the §4.2 table encoded as `CARD_PRESETS` const with px dims incl. bleed). `normalizeDomain(raw: string): { ascii: string; unicode: string } | { error: 'empty'|'invalid_syntax'|'no_tld'|'too_long'|'not_a_domain' }` — trim → lowercase → strip scheme/path/port/query via URL parse fallback → `domainToASCII` → RFC checks (≤253 total, labels 1–63, ≥2 labels, TLD alpha ≥2) → reject emails (`@`).
- Test matrix must include: `"HTTPS://ExAmple.COM/path?q=1"→example.com`, `"münchen.de"→xn--mnchen-3ya.de` (+unicode form back), `"a@b.com"→not_a_domain`, `"localhost"→no_tld`, 254-char→too_long, `"sub.domain.co.in"` valid, `" startup.NET "`→startup.net.

Steps follow the standard TDD cycle (failing tests with the exact matrix above → implement → pass → typecheck both repos → commit `feat(schemas): program doc schemas + domain normalizer`).

---

### Task 6: Replicate valuation client (backend)

**Files:**
- Create: `fyxel-backend/src/services/valuation/replicate.ts`
- Test: `fyxel-backend/src/services/valuation/replicate.test.ts` (mocked fetch)

**Interfaces:**
- Consumes: `normalizeDomain` (Task 5), env `REPLICATE_API_TOKEN`, `VALUATION_SOURCE`.
- Produces: `valueDomains(domains: string[], env): Promise<Array<{ domain: string; auction: number; marketplace: number; brokerage: number } | { domain: string; error: string }>>` — POSTs `https://api.replicate.com/v1/predictions` with `{ version: 'a925db842c707850e4ca7b7e86b217692b0353a9ca05eb028802c4a85db93843', input: { domains: list.join(', ') } }`, header `Authorization: Bearer ${token}`, `Prefer: wait` (sync ≤60 s — model runs <2 s); on 429/5xx exponential backoff + jitter (250 ms base, ×2, max 3 attempts) then per-chunk error; caps input at 2,560; maps the model's output array back to inputs by order. Also `VALUATION_COST_USD_PER_DOMAIN = 0.0001` exported for the cost row the caller writes to `tool_runs`.
- Tests: happy path parses 3 channels; 429→retry→success (fake timers); 3×500→chunk error (no throw); >2,560 input throws before any fetch; token absent → clean error code `NOT_IMPLEMENTED`-style (no fetch).

Standard TDD steps → commit `feat(valuation): pinned Replicate client with backoff + cost constant`.

---

### Task 7: GPU inference service (FastAPI, Modal + RunPod-ready)

**Files:**
- Create under `fyxel-processor/services/inference/`: `app.py`, `hmac_auth.py`, `tasks/bg_removal.py`, `modal_app.py`, `Dockerfile`, `requirements.txt`, `README.md`
- Test: `services/inference/test_hmac.py` (pytest, pure-python — no GPU needed)

**Interfaces:**
- Produces: `POST /v1/infer/bg_removal` `{ r2_key_in: str, r2_key_out: str }` → downloads from R2 (scoped creds via env `R2_ENDPOINT/R2_ACCESS_KEY_ID/R2_SECRET_ACCESS_KEY/R2_BUCKET`), runs `rembg.remove`, uploads result; `POST /v1/infer/upscale` + `/v1/infer/domain_valuation` → `501 {"error":"not_implemented"}`; `GET /healthz` → `{status:"ok"}`. All `/v1/*` behind HMAC (contract in Global Constraints; `hmac.compare_digest`; 401 on bad sig, 408-style 401 on stale timestamp). `modal_app.py`: `@app.function(image=…)` + `@modal.asgi_app()` wrapping the FastAPI instance (mirror the existing HIP service's modal pattern — read `services/hip-humanizer/modal_app.py` first and copy its image/deploy conventions). `Dockerfile`: python:3.11-slim, `pip install -r requirements.txt`, `CMD uvicorn app:app --host 0.0.0.0 --port 8000` (RunPod-ready). `requirements.txt`: `fastapi`, `uvicorn`, `rembg[cpu]`, `boto3`, `pillow`.
- `test_hmac.py`: valid sig passes; wrong secret fails; timestamp 301 s old fails; constant-time compare used (assert `compare_digest` referenced).

Steps: write test → fail → implement → `python -m pytest services/inference/test_hmac.py` PASS → commit `feat(inference): FastAPI GPU service (bg_removal + HMAC contract, Modal/RunPod-ready)`. Deploy to Modal is a MANUAL step documented in README (user runs `modal deploy` — do not deploy from the plan).

---

### Task 8: Typed program event union (portal — IN-HOUSE telemetry, NOT PostHog)

> **User decision 2026-07-27:** PostHog is dropped program-wide — Fyxel uses its own event tracking + rrweb session replay (built in other pipelines). This task wraps the EXISTING in-house telemetry client (`src/lib/telemetry.ts`) with the typed event names below. No PostHog SDK, no ingest proxy, no new vendor. The §14 event NAMES/props stay as the canonical taxonomy.

**Files:**
- Create: `fyxel-portal/src/lib/analytics/program-events.ts`
- Test: `fyxel-portal/src/lib/analytics/__tests__/program-events.test.ts`

**Interfaces:**
- Produces: `type ProgramEvent =` discriminated union over the §14 dictionary (exact names): `template_viewed, template_selected, editor_opened, element_added, project_created, ai_generation_started, ai_generation_completed, ai_generation_failed, bg_removal_completed, export_started, export_completed, export_failed, domain_valued, bulk_valuation_started, bulk_valuation_completed, bulk_valuation_failed, portfolio_created, portfolio_domain_added, revaluation_completed, alert_triggered, report_shared, paywall_viewed, upgrade_clicked, subscription_purchased, subscription_cancelled` with their typed prop objects (e.g. `domain_valued: { tld: string; cached: boolean; source: 'replicate'|'self_hosted' }`), plus `captureProgramEvent(name, props)` wrapping the EXISTING portal PostHog/telemetry client (read `src/lib/telemetry.ts` first; wrap, don't duplicate).
- Test: type-level (expectTypeOf) — wrong props for a name fail to compile; runtime: capture calls the underlying client once with snake_case name.

Steps: TDD → commit `feat(analytics): typed program event taxonomy`.

---

### Task 9 (DoD verification — no new code)

- [ ] Enqueue one `template_thumbnail` skeleton job via the processor's existing test/enqueue path → verify row transitions queued→done and the placeholder object exists in R2 with a working signed GET.
- [ ] Make one OpenRouter call through the existing AI path → confirm a `tool_runs` row with `ai_cost_usd` populated (existing plumbing; verification only).
- [ ] `curl $INFERENCE_BASE_URL/healthz` (after user's `modal deploy`) → `{"status":"ok"}`.
- [ ] Confirm the existing Razorpay webhook still flips entitlements (re-run the session's earlier verification query — read-only).
- [ ] Report Phase 0 complete per master-spec DoD; hand off to Phase 1 plan.

## Self-Review
- **Spec coverage:** every Phase-0 bullet of the design doc maps to Tasks 1–8; DoD to Task 9. GPU `upscale`/`domain_valuation` deliberately 501 (spec: stubs). PostHog reverse-proxy deferred to Phase 1 wiring (existing telemetry already proxies — verify then).
- **Placeholders:** Tasks 2/5/6 reference reading neighboring files for repo idioms — that is an instruction to match conventions, with the full contract specified here; no TBDs.
- **Type consistency:** `ProgramLimits` keys match seed + resolver; tool ids identical across constants/schemas/registry/tests; `export_record_id` naming consistent.
