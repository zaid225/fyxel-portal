# 4-Tools Program — Consolidated Design (Phases 0–5)

**Date:** 2026-07-27 · **Status:** Approved via brainstorming · **Master spec:** user-provided §0–§16 (2026-07-27 conversation; task map mirrored in agent memory `project_4tools_program_spec_2026-07-27`). This doc records the **decisions and repo mapping** that bind the build — it does not restate every master-spec detail; where silent, the master spec governs.

## Products
**A** PPT/Presentation Creator (Fabric.js v6 editor, AI deck generation, PPTX/PDF/PNG export) · **B** All-in-one Card & Invitation Designer (Indian wedding conventions first-class, print bleed/crop-marks, bg-removal) · **C** Domain Valuation (HumbleWorth via Replicate) · **D** Admin Template Studio & Ops.

## Locked reconciliation (approved 2026-07-27)
1. **Build inside existing repos** — no new workspace. fyxel-portal = all UI (tools + `/admin` studio); fyxel-backend = all API + schema; fyxel-processor = heavy jobs + GPU service dir; fyxel-admin untouched for now.
2. **No pg-boss.** New job types extend the processor's existing DB-poll lane (`Tool` enum + `jobs/registry.ts` handlers; claim/heartbeat/stale-recovery/retries already proven). Crons follow the existing cron patterns.
3. **No parallel billing.** Extend `subscription_plans` limits + existing `usage_counters`/`user_credits`/webhook/entitlements. `tool_runs` (with generated `ai_cost_usd`/`gpu_cost_usd`) **is** the spec's `ai_usage` — Replicate/Modal rows extend it.
4. **Template Studio lives in the portal** at `/admin` (Clerk `publicMetadata.role==='admin'` guard in SPA + `adminOnly` Hono middleware + audit rows), sharing the Fabric editor with Tools A/B.

## Brainstormed decisions (approved 2026-07-27)
5. **Domain tool = hub page** `/tools/domains` with tabs (Lookup · Bulk · Portfolios · Alerts · History) + one SEO-category catalog entry deep-linking to it.
6. **Currency:** USD primary (canonical, stored), "≈ ₹X" secondary at display time from a weekly-refreshed rate.
7. **Metering:** dedicated counters — `domain_lookups_day` (free 10 / pro 500; cache hits free), `bulk_rows_cap` (free 50 paste-only / pro 2,000 CSV). No AI-credit spend on lookups.
8. **Full Phase 0 per spec:** ALL program tables in migration `0075`, all 7 job-type skeletons, GPU FastAPI scaffold deployed on Modal now (bg_removal live, upscale/domain_valuation stubbed) — even where the consumer arrives in a later phase.

## Repo mapping (what lands where)
| Concern | Location |
|---|---|
| Migration 0075 (templates, projects+doc_version, assets, export_records, domains, domain_valuations, portfolios, portfolio_domains, domain_alerts, shared_reports; reuse existing audit/usage/credits tables) | `fyxel-backend/src/db/` (hand-written SQL — drizzle-kit generate is broken) |
| Zod: TemplateDoc/DeckDoc/CardDoc (.strict, versioned, discriminated unions), DTOs, domain-normalize transform, card canvas presets (§4.2 table) | `fyxel-portal/src/lib/schemas/program/` mirrored to backend validation (byte-identical files, same pattern as permissions.ts) |
| Routes: `/api/templates`, `/api/projects` (+autosave 409), `/api/assets/sign|commit`, `/api/exports`, `/api/ai/deck|slide|card|image`, `/api/ai/bg-removal`, `/api/domains/*`, `/api/portfolios/*`, `/api/alerts/*`, `/api/reports/*`, `/api/admin/templates*` + ops | `fyxel-backend/src/routes/` following existing middleware order (CORS→clerkAuth→rate-limit→zod→handler) |
| Editor package: `useFabricCanvas` (StrictMode-safe), command stack (cap 100), snap guides, serializers, unit-mapping module (single source for canvas + exporters + processor renderer) | `fyxel-portal/src/lib/editor/` shared by /tools/ppt, /tools/cards, /admin studio |
| Job handlers: export_pptx, export_pdf_print, export_png_print, template_thumbnail, valuation_bulk (checkpoint-resume), portfolio_revalue, report_pdf | `fyxel-processor/apps/processor/src/jobs/` under existing memory rules (1 browser/1 page Puppeteer, sharp.concurrency(1), RSS>1.4GB restart, R2 keys never blobs) |
| Replicate client (pinned `humbleworth/price-predict-v1@a925db84…93843`, backoff+jitter max 3, `VALUATION_SOURCE` config) | backend service (single fast path) + processor (bulk) |
| GPU FastAPI (`/v1/infer/{task}`, HMAC X-Nexvert-Timestamp/Signature ±300s, `/healthz`, Modal ASGI + RunPod Dockerfile) | `fyxel-processor/services/inference/` beside the HIP service |
| PostHog §14 taxonomy (typed union), paywall via existing QuotaUpsellActions | portal `src/lib/analytics` + existing wiring |

## Phase order & DoD (per master spec §15)
0 Shared infra → 1 Domains → 2 Admin Studio + seed ≈450 templates (40% free/60% pro; AI batch + curation) → 3 Cards → 4 PPT → 5 Ops polish. Each phase ships its master-spec DoD + tests green before the next.

## Cross-cutting invariants (bind every phase)
Copy-on-use (published template edits never mutate projects) · `doc_version` optimistic autosave (409 → soft reload) · ONE unit-mapping module for fidelity (snapshot tests client-vs-processor) · watermark + caps server-enforced only · every billable call → `tool_runs` (+Langfuse for LLM) · i18n via `t()` per PRD-19 (3 locales) · admin mutations audited · pending→committed asset lifecycle + nightly orphan cron · all §11 bug guards with marked tests.

## Differentiation & retention (user directive 2026-07-27: "more advanced than Canva — repeat customer base")
Honest strategy: we cannot out-feature Canva's decade of surface; we win where Canva is weak for OUR audience, and we engineer repeat visits. Buildable differentiators (folded into phases, not extra phases):
1. **India-first depth Canva treats as an afterthought** (P2/P3): first-class Hindu/Muslim/Sikh/Punjabi/South-Indian wedding suites with sub-event sets (Mehndi/Sangeet/Haldi/Jaggo/Reception), correct motifs + Indic typography that renders right in PRINT, festival calendar (Diwali/Holi/Eid/Rakhi) with **seasonal template drops** — a reason to come back every festival.
2. **Prompt-to-finished, not prompt-to-draft** (P4): topic → editable outline → full themed deck with speaker notes in one flow; per-slide AI rewrite/expand; occasion-aware card wording (e.g. proper Hindu wedding invitation phrasing) — Canva's AI is generic English-first.
3. **One-click event SUITE** (P3, killer feature): enter couple names/date/venue once → generates the ENTIRE matched set (invite + Mehndi + Sangeet + Haldi + reception + thank-you + WhatsApp story versions) from one template family with shared tokens. Nobody does this well.
4. **Print-truth** (P3): visible bleed/trim/safe guides, 300-DPI + crop-marks exports, pre-print safety checklist — trust for the local-printer workflow Canva's export UX fumbles.
5. **Repeat-visit loops**: portfolio weekly revaluation emails + alerts (domains pull users back on schedule); festival-drop notifications; brand kit (set once, every design defaults to it → switching cost); usage meters that refill monthly (habit anchor); shareable public reports/designs carrying attribution (acquisition loop).
6. **Speed as a feature**: sub-2s domain lookups, instant template open, autosave-always — measured in CI, not aspirational.
These land INSIDE the phase plan above (suite-generator is a P3 deliverable; seasonal drops are an Admin Studio workflow, P2). Anything beyond this list is a post-P5 roadmap item — do not let "crazy features" derail phase DoDs.

## Prerequisites (user)
- Create **Replicate account + `REPLICATE_API_TOKEN`** (wrangler secret + processor env) before Phase 1 smoke.
- Google Fonts Indic subsets (Devanagari/Tamil/Gujarati/Bengali/Gurmukhi) are fetched at build/runtime — no action, listed for awareness.
- Modal account already exists (HIP) — reused for the inference app.

## Out of scope (this program)
Org/team model, chat, the 4 previously-stubbed converter backends, RunPod cutover (config-swap ready only), self-hosted valuation model (blocked on license verification).
