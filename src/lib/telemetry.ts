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

function capture(eventName: string, props: Record<string, unknown>): void {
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
};
