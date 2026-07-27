// telemetry — lightweight PostHog client wrapper. PRD-14 §12 + T-HDR-13.
//
// Why this lives in a shared module
// ---------------------------------
// PRD-14 §12 lists 7 product-analytics events that the Header surface emits
// (profile_menu opened / item_clicked, workspace_switcher opened, workspace
// switched, signin/signup CTA clicks, bell opened). T-HDR-07 inline-shimmed
// the bell event by feature-detecting `window.posthog`; this module
// generalises that pattern so all 7 events share one place.
//
// Transport contract
// ------------------
// PostHog is NOT yet integrated (PRD-09 is the analytics provider PRD;
// expected after Batch 02). To stay decoupled from the SDK shape and the
// init order, this module reads `window.posthog` at call time and feature-
// detects `.capture`. When the real client lands and calls
// `posthog.init(...)`, every existing call site starts emitting events with
// ZERO code changes here. If the client is not present (any current build,
// SSR-style code paths, tests without a window) we silently no-op.
//
// `user_id` handling
// ------------------
// PRD-14 §12 lists `user_id` in the props column for most events. PostHog
// auto-stamps the identified user on every event after `posthog.identify()`
// runs (PRD-09's responsibility), so call sites here pass ONLY the event-
// specific props — never the user_id. This matches the HeaderBell precedent
// shipped in T-HDR-07 and avoids a class of bugs where the FE passes a
// stale Clerk user id while PostHog has a different distinct_id stored.
//
// Why a thin object, not a class or a hook
// ----------------------------------------
// Call sites are spread across DropdownMenu items, Sheet items, button
// onClicks, and useEffects — a hook would force every one of those into a
// component body. The `telemetry.*` namespace works inside event handlers
// AND at module top-level (e.g., the WorkspaceSwitcher follow-up in PRD-16)
// without ceremony. Each method is a tiny wrapper around the shared
// `capture()` that swallows errors so a broken PostHog never breaks UI.
//
// Consent gate (T-402 — PRD-19 §4.1 + §5.2)
// -----------------------------------------
// Every event here is product analytics — it must NOT fire until the user
// has granted the `analytics` cookie category. `capture()` consults the
// consent store (privacy-default-deny: off until consented) and no-ops when
// analytics consent is absent. This is additive: existing call sites are
// unchanged and stay safe — they simply do not emit until consent lands,
// matching the opt-in contract. When the real PostHog client is wired
// (PRD-09), its `posthog.init(...)` should ALSO be gated on
// `isConsentGranted('analytics')` so the SDK never sets a cookie pre-consent.

import { isConsentGranted } from '@/stores/consentStore';
// LOG-01 — first-party operational activity log (our own DB, not PostHog). Mirrors the un-gated
// `page.view` in ActivityTracker; carries only the tool slug + event name (no user input).
import { logActivity } from './activity';

export type HeaderViewport = 'desktop' | 'mobile';

/**
 * Canonical set of header menu item identifiers used by
 * `header.profile_menu.item_clicked`. Kept as a string-literal union so the
 * downstream analytics dashboards can rely on a stable, typo-free enum.
 *
 * Add new items here when PRDs ship new rows (e.g., 'help' will activate
 * when PRD-21 lands; 'whats_new' / 'notifications' with PRD-19).
 */
export type HeaderMenuItemId =
  | 'verify_email'
  | 'profile'
  | 'preferences'
  | 'settings'
  | 'my_reports'
  | 'billing'
  | 'sessions_security'
  | 'notifications'
  | 'workspace'
  | 'theme'
  | 'mode'
  | 'admin'
  | 'help'
  | 'whats_new'
  | 'signout';

type CaptureFn = (eventName: string, props: Record<string, unknown>) => void;

interface PosthogWindow {
  posthog?: {
    capture?: CaptureFn;
  };
}

function getCapture(): CaptureFn | null {
  if (typeof window === 'undefined') return null;
  const ph = (window as unknown as PosthogWindow).posthog;
  if (!ph || typeof ph.capture !== 'function') return null;
  return ph.capture.bind(ph);
}

/**
 * Exported for `lib/analytics/program-events.ts` (Phase 0 Task 8 — the
 * typed program event taxonomy). PostHog is dropped platform-wide (user
 * decision 2026-07-27); Fyxel's own in-house tracking still routes through
 * this exact function — same consent gate, same feature-detect, same
 * error-swallow — so the 4-tools program surfaces share one transport with
 * every other `telemetry.*` call site instead of standing up a second one.
 */
export function capture(eventName: string, props: Record<string, unknown>): void {
  // Consent gate (PRD-19 §4.1 / §5.2): every event in this module is the
  // `analytics` category. Privacy-default-deny — bail before touching the
  // PostHog global if analytics consent is not granted. Imported lazily-by-
  // reference (module-level import is fine; the store is side-effect-free at
  // import time) so the check reads LIVE consent state on every call.
  if (!isConsentGranted('analytics')) return;
  const fn = getCapture();
  if (!fn) return;
  try {
    fn(eventName, props);
  } catch (err) {
    // Telemetry must never throw into product UI. Log + swallow.
    // eslint-disable-next-line no-console
    console.warn(`[telemetry] capture failed for ${eventName}`, err);
  }
}

/**
 * Header-surface telemetry namespace. One method per PRD-14 §12 event.
 *
 * Usage:
 *   telemetry.profileMenuOpened({ viewport: 'desktop' });
 *   telemetry.profileMenuItemClicked({ item_id: 'profile', viewport: 'desktop' });
 *
 * All methods are safe to call regardless of whether PostHog is initialised
 * — when it is not, they no-op silently. Never wrap a call in try/catch at
 * the call site; this module handles errors centrally.
 */
export const telemetry = {
  /** Profile dropdown / mobile sheet opens. PRD-14 §12 row 1. */
  profileMenuOpened(props: { viewport: HeaderViewport }) {
    capture('header.profile_menu.opened', props);
  },

  /**
   * Any item inside the profile menu activates. PRD-14 §12 row 2. The
   * `viewport` prop is added on top of §12's spec so dashboards can split
   * desktop vs. mobile engagement without joining tables — same `item_id`
   * enum is shared between both surfaces.
   */
  profileMenuItemClicked(props: {
    item_id: HeaderMenuItemId;
    viewport: HeaderViewport;
  }) {
    capture('header.profile_menu.item_clicked', props);
  },

  /**
   * Workspace submenu opens. PRD-14 §12 row 3. At MVP the workspace section
   * is a non-interactive placeholder (single "Personal" row), so this event
   * cannot fire yet. PRD-16 (orgs / multi-workspace submenu) will fire it
   * from the new <DropdownMenuSubTrigger> onOpenChange. `org_count` is the
   * number of organisations a user belongs to (excluding the Personal
   * pseudo-workspace) — at MVP this would be 0 if it fired.
   */
  workspaceSwitcherOpened(props: { org_count: number }) {
    capture('header.workspace_switcher.opened', props);
  },

  /**
   * User picks a workspace from the submenu. PRD-14 §12 row 4. Same MVP
   * caveat as `workspaceSwitcherOpened` — PRD-16 wires the actual call.
   * The two workspace ids are Clerk Organization ids (or the literal string
   * `"personal"` for the Personal pseudo-workspace).
   */
  workspaceSwitched(props: {
    from_workspace_id: string;
    to_workspace_id: string;
  }) {
    capture('header.workspace.switched', props);
  },

  /**
   * Signed-out user clicks "Sign in" CTA in the header. PRD-14 §12 row 5.
   * `route` is the current pathname (e.g., `/tools/json-formatter`) so the
   * funnel can be sliced by acquisition surface.
   */
  signinCtaClicked(props: { route: string }) {
    capture('header.signin_cta.clicked', props);
  },

  /** Signed-out user clicks "Sign up" CTA in the header. PRD-14 §12 row 6. */
  signupCtaClicked(props: { route: string }) {
    capture('header.signup_cta.clicked', props);
  },

  /**
   * Notification bell click. PRD-14 §12 row 7. `notif_count` is 0 at MVP
   * (PRD-19 hydrates real counts). Replaces the inline shim shipped by
   * T-HDR-07 / HeaderBell.tsx so all 7 events route through one module.
   */
  bellOpened(props: { notif_count: number }) {
    capture('header.bell.opened', props);
  },

  // ──────────────────────────────────────────────────────────────────────
  // Universal sharing primitive (SHARING-01 portal slice).
  //
  // Two FE-emittable events from the `<SharingActions>` component per
  // PRD-09 §142-144 union + ui-architecture-prd.md §34.5 onCopy/
  // onChannelClick callbacks. The other three share.* events
  // (`share.created`, `share.viewed`, `share.revoked`) are backend-
  // emitted in `prd-NN-shareable-runs.md` once that PRD lands — the FE
  // never fires them directly.
  //
  // `userId` is omitted from `share.copied` (PRD-09 §143 has it as
  // required, but PostHog auto-stamps the identified user via
  // `posthog.identify()` so passing it again would duplicate). Backend
  // join on distinct_id rebuilds the (userId, shortCode) pair when the
  // analytics warehouse rolls events up.
  // ──────────────────────────────────────────────────────────────────────

  /**
   * User copied the canonical share URL to clipboard via the
   * `<SharingActions>` copy-link button. PRD-09 §143 + ui-arch §34.5.
   */
  shareCopied(props: { shortCode: string; toolId: string }) {
    capture('share.copied', props);
  },

  /**
   * User opened a social-channel share intent (twitter / linkedin /
   * whatsapp / facebook / reddit / email / embed_iframe) from
   * `<SharingActions>`. PRD-09 §144 + ui-arch §34.5.
   *
   * The `copy_link` channel routes through `shareCopied()` instead so
   * dashboards can split clipboard activity from outbound social
   * intent traffic.
   */
  shareOpenedOnChannel(props: {
    shortCode: string;
    channel: 'twitter' | 'linkedin' | 'whatsapp' | 'facebook' | 'reddit' | 'email' | 'embed_iframe';
  }) {
    capture('share.opened_on_channel', props);
  },

  // ──────────────────────────────────────────────────────────────────────
  // Tool runner lifecycle (RUNNER-* phase-5 tasks).
  //
  // PRD-09 §6 defines the canonical event union for every tool run that
  // executes against a runner_key (client-side or server-side). Three
  // states map to three emit methods; the runner module fires them around
  // its handler call so a buggy handler can never bypass observability.
  //
  // For client-side runners (text-runner, json_data-runner, etc.) the
  // payload is fully derivable in the browser: `runId` is a synthesized
  // ULID-like local id, `userId` comes from the Clerk session (null for
  // anonymous), `inputByteSize`/`outputByteSize` come from JSON.stringify
  // of the runner's input/output. `outputStorageStrategy` is always
  // `'inline'` for client-side runners — server-side runners use `'r2'`
  // or `'ephemeral'` per PRD-08. `runnerKey` is the inventory's
  // `runner_key` (e.g., `'text-runner'`) — the dispatcher knows it and
  // passes it through verbatim.
  //
  // userId nullable contract: anonymous runs DO emit telemetry — quota
  // enforcement (PRD-05) needs the IP-bucket counter regardless of auth
  // state. PostHog's `posthog.identify()` (called by Clerk integration)
  // auto-stamps the distinct_id, so we don't pass userId twice; we still
  // include it in the payload because PRD-09's union requires it for the
  // warehouse join when auth is later restored to a previously
  // anonymous session.
  // ──────────────────────────────────────────────────────────────────────

  /**
   * Tool runner has accepted the inputs and is about to execute the
   * handler. PRD-09 §6 `tool.run.started`. Always paired with a later
   * `toolRunCompleted` OR `toolRunFailed` — emit-without-pair indicates
   * a thrown exception that escaped the runner's try/catch (bug).
   */
  toolRunStarted(props: {
    runId: string;
    toolId: string;
    toolSlug: string;
    userId: string | null;
    isAnonymous: boolean;
    inputByteSize: number;
    runnerKey: string;
  }) {
    capture('tool.run.started', props);
    logActivity('tool.run.started', { tool_slug: props.toolSlug });
  },

  /**
   * Tool runner finished successfully. PRD-09 §6 `tool.run.completed`.
   * `outputStorageStrategy` is `'inline'` for client-side runners and
   * `'r2'`/`'ephemeral'` for server-side (set by the backend dispatcher,
   * not here). `outputByteSize` may be `null` if the runner produced
   * no measurable output (rare — currently only the `text.text_diff`
   * empty-diff case).
   */
  toolRunCompleted(props: {
    runId: string;
    toolId: string;
    toolSlug: string;
    userId: string | null;
    isAnonymous: boolean;
    durationMs: number;
    outputByteSize: number | null;
    outputStorageStrategy: 'inline' | 'r2' | 'ephemeral';
  }) {
    capture('tool.run.completed', props);
  },

  /**
   * Tool runner failed — either input validation rejected, handler
   * threw, or a known error condition (e.g., NOT_IMPLEMENTED for
   * library-gated tools). PRD-09 §6 `tool.run.failed`. `errorCode` is
   * a SCREAMING_SNAKE_CASE machine code (e.g., `VALIDATION_FAILED`,
   * `UNKNOWN_TOOL`, `NOT_IMPLEMENTED`, `HANDLER_THREW`); `errorMessage`
   * is human-readable but DO NOT include user input verbatim (PII).
   */
  toolRunFailed(props: {
    runId: string;
    toolId: string;
    toolSlug: string;
    userId: string | null;
    isAnonymous: boolean;
    durationMs: number;
    errorCode: string;
    errorMessage: string;
  }) {
    capture('tool.run.failed', props);
    logActivity('tool.run.failed', { tool_slug: props.toolSlug, metadata: { code: props.errorCode } });
  },

  // ──────────────────────────────────────────────────────────────────────
  // Suites discovery (SUITES-01 — ui-architecture-prd.md §33).
  //
  // §33 acceptance lists `suite.viewed` (suite card / landing seen) and
  // `suite.tool_clicked` (a featured tool inside a suite clicked). The
  // SUITES-01 nav slice emits `suite.viewed` when a user clicks through a
  // suite card on the catalog strip; `suite.tool_clicked` belongs to the
  // future `/suites/<id>` landing page (featured-tool grid), so it is not
  // wired here. `surface` distinguishes where the suite was engaged
  // (catalog strip vs. future sidebar / mega-menu / hero) so dashboards can
  // attribute discovery without a separate event per surface.
  // ──────────────────────────────────────────────────────────────────────

  /** A suite card was clicked / a suite landing was viewed. §33 acceptance. */
  suiteViewed(props: {
    suite_id: string;
    surface: 'catalog' | 'sidebar' | 'mega_menu' | 'hero' | 'landing';
  }) {
    capture('suite.viewed', props);
  },

  // ──────────────────────────────────────────────────────────────────────
  // Onboarding wizard (T-407 — signup → first value).
  //
  // Funnel: shown → step_advanced (per step) → (completed | skipped). The
  // `step` is the zero-based step index the event refers to; `use_case` is
  // the picker selection (null until step 2 is committed). These power the
  // activation funnel so we can see drop-off per step and which use-cases
  // convert best to a first tool run.
  // ──────────────────────────────────────────────────────────────────────

  /** The onboarding wizard was shown to a user whose onboarding is incomplete. */
  onboardingShown(props: { step: number }) {
    capture('onboarding.shown', props);
  },

  /** The user advanced from one step to the next (Continue / first-tool CTA). */
  onboardingStepAdvanced(props: { from_step: number; to_step: number; use_case: string | null }) {
    capture('onboarding.step_advanced', props);
  },

  /** The user finished the wizard (reached the end and confirmed). */
  onboardingCompleted(props: { use_case: string | null }) {
    capture('onboarding.completed', props);
  },

  /** The user dismissed the wizard via Skip / ESC / overlay (still marks completed). */
  onboardingSkipped(props: { step: number; use_case: string | null }) {
    capture('onboarding.skipped', props);
  },
};
