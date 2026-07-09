// Shared tool-runner contract types (RUNNER-* phase-5 tasks).
//
// Why this file exists
// ────────────────────────────────────────────────────────────────────────
// Every category runner (`text-runner`, `json_data-runner`, `code-runner`,
// `css-runner`, etc.) — both the client-side ones in `fyxel-portal` and
// the server-side ones in `fyxel-backend` — exposes the SAME `run()`
// shape so the dispatch layer in PRD-04 (`tools.runner_key` → module) can
// stay one polymorphic call site. Pinning the contract in a shared types
// module forces every runner to honor it; a divergent runner signature
// would only surface when the registry dispatch crashes at runtime.
//
// Why this shape (not a class, not a hook)
// ────────────────────────────────────────────────────────────────────────
// Runners are pure async functions per per-tool — no React lifecycle, no
// component state, no DOM access on the client side beyond what
// `Intl.Segmenter` etc. exposes. A function shape lets the same module be
// reused by the server-side dispatcher (Hono Worker, no React) without
// any adapter. The host (UI page or backend endpoint) owns the run id
// generation, auth context, and telemetry stamping — the runner only
// owns the input→output transform.
//
// Inventory-spec contract
// ────────────────────────────────────────────────────────────────────────
// `RunInputs` is intentionally `Record<string, unknown>` rather than a
// strongly typed per-tool interface. The shape is dictated by
// `planning/TOOLS_INVENTORY.json#tools[].inputs[]` — the runner validates
// at the boundary using per-tool guards before narrowing. Compile-time
// per-tool typing would force the inventory + Drizzle schema +
// admin-portal forms + every consumer to stay in lockstep through 443
// generated interfaces — too brittle. The runtime guard pattern matches
// how the backend Hono routes validate via Zod at the edge.
//
// `RunResult` is a tagged union (`ok: true | false`) rather than throwing
// because:
//   1. Telemetry needs `errorCode` + `errorMessage` AND `durationMs`
//      regardless of success path — capturing those uniformly is easier
//      when both branches return rather than one throwing.
//   2. The UI host can switch on `result.ok` without try/catch noise.
//   3. The server-side dispatcher already returns `{ ok, data, error }`
//      envelopes (see `lib/api.ts`) — staying consistent keeps the
//      cognitive load down for engineers crossing client↔server.

/**
 * Per-tool input map. Shape is determined by the tool's inventory entry:
 * `planning/TOOLS_INVENTORY.json#tools[?id==toolId].inputs[]`. Runner
 * implementations narrow this via per-tool type guards at the handler
 * boundary; passing the wrong shape returns `ok: false` with
 * `errorCode: 'VALIDATION_FAILED'` — never throws.
 */
export type RunInputs = Record<string, unknown>;

/**
 * Per-tool output map. Same boundary contract as `RunInputs`. The output
 * keys ride directly into the UI host's render layer — keep them stable
 * once a tool ships, since tool-page components may destructure them.
 */
export type RunOutputs = Record<string, unknown>;

/**
 * Options passed to a runner's `run()` call.
 *
 * Required:
 *   - `toolId`  — the inventory `tool_id` (e.g., `'text.case_converter'`).
 *                 Routes to the per-tool handler inside the runner module.
 *   - `inputs`  — inventory-spec `RunInputs` for the tool.
 *
 * Optional (telemetry stamping — host supplies):
 *   - `runId`        — synthesized at the host (e.g., `crypto.randomUUID()`).
 *                       Generated automatically by the runner if absent so
 *                       smoke tests + ad-hoc invocations still emit a stable
 *                       per-run id.
 *   - `toolSlug`     — inventory slug (e.g., `'/tools/text/case-converter'`).
 *                       Falls back to `''` if the host doesn't have it; the
 *                       analytics warehouse joins by `toolId` so missing
 *                       slugs are recoverable but degrade ad-hoc dashboards.
 *   - `userId`       — Clerk user id; `null` for anonymous runs (the
 *                       quota-enforcement bucket still requires a row, per
 *                       PRD-05).
 *   - `isAnonymous`  — explicit anonymous flag; derived from `userId` if
 *                       omitted. Passed verbatim into telemetry so the
 *                       warehouse can split funnels without joining auth
 *                       state.
 */
export interface RunOptions {
  toolId: string;
  inputs: RunInputs;
  runId?: string;
  toolSlug?: string;
  userId?: string | null;
  isAnonymous?: boolean;
}

/**
 * Successful runner result. `outputs` carries the inventory-spec output
 * payload; `durationMs` is wall-clock from runner entry (NOT handler
 * entry) so input-validation cost is included. `outputByteSize` is the
 * UTF-8 byte length of `JSON.stringify(outputs)` and powers PRD-09's
 * `tool.run.completed` payload + the future per-plan output-size quota.
 */
export interface RunSuccess {
  ok: true;
  outputs: RunOutputs;
  durationMs: number;
  outputByteSize: number;
}

/**
 * Failed runner result. `errorCode` is a stable SCREAMING_SNAKE_CASE
 * machine code suitable for funnel grouping; `errorMessage` is
 * human-readable but MUST NOT leak user input verbatim (PII / quota
 * abuse). `durationMs` is included so failure-path latency can be
 * dashboarded against success-path latency.
 *
 * Canonical error codes (extend as runners grow):
 *   - `UNKNOWN_TOOL`        — `toolId` is not registered with this runner
 *   - `VALIDATION_FAILED`   — inputs failed per-tool guard
 *   - `NOT_IMPLEMENTED`     — handler exists but is library-gated (e.g.,
 *                              markdown→html waits for `marked` to be
 *                              wired in a follow-up iteration)
 *   - `HANDLER_THREW`       — handler raised; `errorMessage` includes
 *                              the thrown name + message (never the input)
 */
export interface RunFailure {
  ok: false;
  errorCode: string;
  errorMessage: string;
  durationMs: number;
  /**
   * Optional structured metadata attached to specific error codes. Absent for
   * ordinary failures — consumers MUST treat every field as optional and narrow
   * before use. Currently carries the content-moderation warning countdown:
   * `INPUT_FLAGGED_PROFANITY` → `{ warningsRemaining: number }` (how many
   * warnings remain before the account is suspended). Kept as an open map rather
   * than a per-code union so new codes can ride without a type churn cascade.
   */
  errorMeta?: Record<string, unknown>;
}

export type RunResult = RunSuccess | RunFailure;

/**
 * A runner module — every entry in the registry conforms.
 *
 * `key` is the inventory `runner_key` string (must match the registry
 * index key); `categories` is the inventory `category_id` set the runner
 * is responsible for (informational — the dispatcher routes by `toolId`,
 * not category). `run()` is the dispatch entrypoint.
 */
export interface RunnerModule {
  readonly key: string;
  readonly categories: readonly string[];
  run(opts: RunOptions): Promise<RunResult>;
}
