// Source of truth for all Fyxel feature flag keys (FE-side registry).
//
// CRITICAL: This file must stay **byte-identical** with:
//   - app/src/lib/feature-flags.ts
//   - admin/src/lib/feature-flags.ts
//
// The mirroring pattern matches `permissions.ts` (literal copies, no shared
// workspace package). When backend grows its own copy under PRD-30, the same
// `pnpm lint:flags` script (PRD-30 §8) will diff all FOUR sources.
//
// --------------------------------------------------------------------------
// Naming convention
// --------------------------------------------------------------------------
// PRD-30 §7 establishes the general rule: `<area>_<feature>` snake_case
// (e.g. `pricing_v2`, `share_link_embed`).
//
// For pillar-wide gates that fence an ENTIRE product surface, we use the
// dotted `nx.<pillar>.enabled` shape per PRD-16 §17 #8. The `nx.` namespace
// prefix is reserved for cross-cutting product pillars (orgs, billing,
// realtime) — never for individual experiments or rollouts. Per-feature
// flags continue to follow the snake_case convention.
//
// --------------------------------------------------------------------------
// Default-values map
// --------------------------------------------------------------------------
// `FLAG_DEFAULTS` is the FE's static fallback layer. As of T-413 the FE
// SDK (`hooks/useFlag.ts`) issues a bulk TanStack Query against
// `GET /api/me/flags` and OVERLAYS the runtime evaluator answers on top of
// this map. Resolution order per call site:
//
//   1. Runtime evaluator answer if the bulk query returned it.
//   2. `FLAG_DEFAULTS[key]` (this map).
//   3. Caller-supplied `defaultValue` argument (defaults to `false`).
//
// While the PRD-30 backend evaluator + admin CRUD UI are still in flight
// (the FE bulk query 404s gracefully and falls through to this map), this
// map remains the SOLE answer for every flag in the registry. Once the
// backend lands, individual keys can be flipped via the admin UI without
// changing this file — admin writes WIN over these defaults.
//
// Anonymous users (signed-out visitors) NEVER hit the network — the bulk
// query is gated on `isAuthenticated`. Their flag values are answered
// exclusively from this map. Note: PRD-30 §6 *reserves* a per-key
// `/api/flags/:key` endpoint for anonymous-targeted rules (`country` +
// `percentage`), but that endpoint is NOT built — no such route exists in
// the backend today (glob + grep = 0), and the FE SDK does not consume it.
// Anonymous flag-gating therefore resolves from this static map alone. The
// `region_gated_tools` flag below follows this exact model: region gating
// is decided FE-side from the catalog `geo` stamp, not by any backend
// country-targeting evaluator.

export const FEATURE_FLAGS = {
  // --- product pillars (cross-cutting gates) ----------------------------
  /**
   * Master gate for the Organizations + Workspaces pillar (PRD-16).
   *
   * Default: `false` until Phase 4 of PRD-16. When `true`, the following
   * surfaces become reachable:
   *   - `<WorkspaceSwitcher>` shows org list + "Create organization" CTA
   *     (currently no-op shown only for the personal workspace)
   *   - `<CreateOrgDialog>` is wired into the post-hoc creation flow
   *     (T-ORG-20)
   *   - `/orgs/create`, `/orgs/:slug`, and `/orgs/:slug/{dashboard,members,
   *     settings,billing}` Placeholder pages swap to their real
   *     implementations (T-ORG-21..24)
   *   - `/invites/:token` acceptance flow (T-ORG-22) becomes reachable
   *     from invitation emails
   *
   * NOT gated by this flag:
   *   - The 7 ORG_* permission keys in `permissions.ts` (always present)
   *   - The route reservations in `App.tsx` (always render Placeholders)
   *   - The 7 `fyxel.workspace.*` telemetry events (no-op until wired)
   *
   * The split is intentional: permissions + routes + telemetry are
   * **structural** (need to exist for the lint/typecheck/test
   * scaffolding to compile against future code). Feature UI is
   * **behavioural** (only matters at runtime, gated by this flag).
   */
  NX_ORGS_ENABLED: 'nx.orgs.enabled',
  /**
   * Master gate for the Teams-plan org-management surfaces — bulk
   * invite + member CRUD + tool-scope (Phase A landed 2026-06-03;
   * planning/2026-06-03-PLAN-teams-plan-org-management.md).
   *
   * Default: `false` until Phase B / C / D ship. When `true`:
   *   - `<BulkInviteMembersDialog>` becomes available from the
   *     /orgs/:slug/members page (Phase B).
   *   - The real `/orgs/:slug/members` page (Active / Pending /
   *     Deactivated tabs) takes over from the Placeholder (Phase C).
   *   - Lifecycle endpoints (deactivate / reactivate / remove /
   *     permanently-delete) become reachable (Phase D).
   *
   * Independent from `NX_ORGS_ENABLED` — orgs can be on without
   * teams-plan management being on.
   *
   * NOT gated by this flag (always present):
   *   - The 5 new ORG_* permission keys in `permissions.ts`.
   *   - The backend schema columns (always there, just never written
   *     until consuming routes ship).
   *   - The `requireTeamsPlan` middleware — composable into any
   *     route that needs it independent of this flag.
   *
   * Why a separate flag from NX_ORGS_ENABLED: orgs pillar
   * (workspaces + switcher) is intentionally always-on post-
   * 2026-06-03; teams-plan management is a heavier surface that
   * operators want to canary-roll independently.
   */
  NX_TEAMS_MANAGEMENT_ENABLED: 'nx.teams_management.enabled',

  // --- per-feature rollouts ---------------------------------------------
  /**
   * Region-gated tool visibility (localization blueprint §4.5).
   *
   * Default: `false` → zero visual change; every visitor sees all
   * categories including `india.*`. When `true`, the sidebar (`ToolsNav`),
   * the public catalog page (`/tools`), and the header global-search index
   * hide the `india` category for visitors whose resolved region is KNOWN
   * and ≠ `IN`. Fail-open: an unknown region hides nothing.
   *
   * Region comes from the `/api/tools` catalog `geo` stamp (read via
   * `hooks/useRegion.ts`), NOT from the PRD-30 country-targeting evaluator
   * (unbuilt). This is a plain on/off gate read from `FLAG_DEFAULTS` — it is
   * deliberately not wired through the `useFlag` SDK, because the gated
   * surfaces render for signed-out visitors (where `useFlag` never consults
   * the network) and in provider-less unit tests.
   *
   * NOT gated by this flag (always present, so direct access is preserved):
   *   - The 18 `india.*` entries in `SHIPPED_TOOL_PAGES` — direct URLs like
   *     `/tools/india/pan-validator` always resolve (escape hatch).
   *
   * Product gate before a prod flip: hiding the `india` category preempts an
   * open Product decision (ui-architecture-prd §28.1) — see blueprint §4.5
   * rollout step 7.
   */
  REGION_GATED_TOOLS: 'region_gated_tools',
} as const;

export type FeatureFlagKey = (typeof FEATURE_FLAGS)[keyof typeof FEATURE_FLAGS];

export const ALL_FEATURE_FLAG_KEYS: readonly FeatureFlagKey[] = Object.values(FEATURE_FLAGS);

/**
 * Static default values for the FE registry.
 *
 * These are the "what the user sees before the runtime evaluator answers"
 * values. PRD-30's `evaluateFlag()` (backend) overlays cached evaluations
 * on top of this map once the flag infrastructure lands. The FE SDK
 * (`useFlag()` / `useFlags()` in `hooks/useFlag.ts`) is already wired to
 * `/api/me/flags` and falls back to this map when the endpoint is missing
 * (current state) or absent of the requested key (steady state).
 *
 * Rules:
 *   - Every key in `FEATURE_FLAGS` MUST appear here (the const-assertion
 *     `satisfies Record<FeatureFlagKey, boolean>` enforces it at compile
 *     time).
 *   - Phase-4-and-later flags default `false`.
 *   - Flags reserved for kill-switches default `true` (the feature ships
 *     ON, the killswitch flips to `false` only in emergencies — PRD-30 §3).
 */
export const FLAG_DEFAULTS = {
  [FEATURE_FLAGS.NX_ORGS_ENABLED]: false,
  [FEATURE_FLAGS.NX_TEAMS_MANAGEMENT_ENABLED]: false,
  // OFF by default → region gating is inert; the UI is identical to today
  // until this is flipped (blueprint §4.5 rollout step 6).
  [FEATURE_FLAGS.REGION_GATED_TOOLS]: false,
} as const satisfies Record<FeatureFlagKey, boolean>;
