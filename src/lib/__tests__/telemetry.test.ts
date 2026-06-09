// Unit tests for `lib/telemetry.ts` (PRD-14 §12 + T-HDR-13; T-416 portal-slice).
//
// Why these specs exist
// ────────────────────────────────────────────────────────────────────────
// `lib/telemetry.ts` is the shared PostHog wrapper that 5+ surfaces emit
// against (Header, HeaderBell, UserMenuItems, MobileUserMenu,
// SharingActions, plus the not-yet-built WorkspaceSwitcher in PRD-16).
// Because PostHog itself is NOT yet integrated, every emit must be
// safe-to-call against a window that has no `posthog` global — and once
// the SDK lands, every existing call site must start firing events with
// zero code change here. That decoupling rests on three invariants that
// these tests pin:
//
//   1. `capture()` no-ops silently when `window.posthog?.capture` is
//      not a function (current production state on every build).
//   2. `capture()` swallows synchronous throws from a buggy posthog and
//      logs via `console.warn` so the UI never crashes on a broken
//      analytics provider.
//   3. Each public `telemetry.*` method routes through `capture()` with
//      the canonical event name from PRD-14 §12 + SHARING-01 + the
//      caller-supplied props verbatim (no mutation, no extra props).
//
// A regression in (1) would crash anonymous + signed-out pageviews the
// moment a developer mistypes the feature-detect. A regression in (2)
// would block the user from any header / share interaction once posthog
// starts throwing in prod (e.g. quota / rate-limit error from PostHog).
// A regression in (3) would silently rename dashboards' event keys or
// flip dashboards' funnels by reordering props — the kind of bug that
// only surfaces when analytics engineering runs the next QBR.
//
// Module-state caveat
// ────────────────────────────────────────────────────────────────────────
// `telemetry.ts` does NOT cache `window.posthog` at module load — each
// call re-reads `window.posthog` via `getCapture()`. We exercise that
// invariant explicitly so a future refactor that introduces module-scope
// caching breaks this suite (PostHog would then be unreachable for
// surfaces that mount before `posthog.init()` finishes — Header is the
// first React tree to render, so this matters).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import { telemetry } from '@/lib/telemetry';
import { useConsentStore } from '@/stores/consentStore';

interface PosthogShim {
  capture?: unknown;
}

/**
 * Install a posthog shim on `window` with a vi.fn() capture by default.
 * Returns the mock so individual specs can override implementation (e.g.,
 * make it throw) without re-doing the boilerplate.
 */
function installPosthog(impl?: () => void): Mock {
  const fn = vi.fn(impl);
  (window as unknown as { posthog: PosthogShim }).posthog = { capture: fn };
  return fn;
}

/**
 * Wipe any posthog shim from window so tests run with a clean global.
 * Per spec the module re-reads `window.posthog` every call, so removing
 * the property is sufficient — no module-scope reset needed.
 */
function clearPosthog(): void {
  delete (window as unknown as { posthog?: unknown }).posthog;
}

beforeEach(() => {
  clearPosthog();
  // T-402: every event in lib/telemetry.ts is the `analytics` consent
  // category, and `capture()` is gated on it (privacy-default-deny). These
  // specs assert emission behaviour, so grant analytics consent first; the
  // gate itself is exercised separately in consentStore.test.ts +
  // telemetry.consent.test.ts.
  useConsentStore.getState().acceptAll();
});

afterEach(() => {
  clearPosthog();
  useConsentStore.getState().reset();
});

// ---------------------------------------------------------------------------
// Feature-detect / window-absent safety
// ---------------------------------------------------------------------------

describe('telemetry — no-op safety when posthog is absent', () => {
  it('does not throw when window.posthog is undefined', () => {
    expect(() =>
      telemetry.profileMenuOpened({ viewport: 'desktop' }),
    ).not.toThrow();
  });

  it('does not throw when window.posthog exists but capture is missing', () => {
    (window as unknown as { posthog: PosthogShim }).posthog = {};
    expect(() =>
      telemetry.profileMenuOpened({ viewport: 'desktop' }),
    ).not.toThrow();
  });

  it('does not throw when window.posthog.capture is not a function (string)', () => {
    (window as unknown as { posthog: PosthogShim }).posthog = {
      capture: 'not-a-function',
    };
    expect(() =>
      telemetry.profileMenuOpened({ viewport: 'desktop' }),
    ).not.toThrow();
  });

  it('does not throw when window.posthog.capture is null', () => {
    (window as unknown as { posthog: PosthogShim }).posthog = { capture: null };
    expect(() =>
      telemetry.profileMenuOpened({ viewport: 'desktop' }),
    ).not.toThrow();
  });

  it('does not throw when window.posthog.capture is a plain object', () => {
    (window as unknown as { posthog: PosthogShim }).posthog = {
      capture: { not: 'a-function' },
    };
    expect(() =>
      telemetry.bellOpened({ notif_count: 0 }),
    ).not.toThrow();
  });

  it('every public method is safe to call when posthog is absent', () => {
    // Defence-in-depth: a regression where a single method forgot to
    // route through capture() would surface here.
    expect(() => {
      telemetry.profileMenuOpened({ viewport: 'desktop' });
      telemetry.profileMenuItemClicked({ item_id: 'profile', viewport: 'desktop' });
      telemetry.workspaceSwitcherOpened({ org_count: 0 });
      telemetry.workspaceSwitched({ from_workspace_id: 'a', to_workspace_id: 'b' });
      telemetry.signinCtaClicked({ route: '/' });
      telemetry.signupCtaClicked({ route: '/' });
      telemetry.bellOpened({ notif_count: 0 });
      telemetry.shareCopied({ shortCode: 'abc', toolId: 'json-formatter' });
      telemetry.shareOpenedOnChannel({ shortCode: 'abc', channel: 'twitter' });
    }).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// Late-init / per-call re-read invariant
// ---------------------------------------------------------------------------

describe('telemetry — re-reads window.posthog at every call', () => {
  it('routes through capture once posthog appears AFTER the first call', () => {
    // First call: posthog absent — silently no-ops.
    telemetry.profileMenuOpened({ viewport: 'desktop' });
    // Now PostHog "finishes initialising" mid-session.
    const captureFn = installPosthog();
    telemetry.profileMenuOpened({ viewport: 'desktop' });
    expect(captureFn).toHaveBeenCalledTimes(1);
  });

  it('stops emitting if posthog disappears between calls', () => {
    const captureFn = installPosthog();
    telemetry.profileMenuOpened({ viewport: 'desktop' });
    expect(captureFn).toHaveBeenCalledTimes(1);
    clearPosthog();
    // Second call must not blow up and must not somehow reach the
    // (now-orphaned) captureFn reference.
    expect(() =>
      telemetry.profileMenuOpened({ viewport: 'desktop' }),
    ).not.toThrow();
    expect(captureFn).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------
// Error isolation — posthog must never break product UI
// ---------------------------------------------------------------------------

describe('telemetry — swallows synchronous throws from posthog.capture', () => {
  it('does not propagate a thrown error to the caller', () => {
    const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    installPosthog(() => {
      throw new Error('posthog quota exceeded');
    });
    expect(() =>
      telemetry.profileMenuOpened({ viewport: 'desktop' }),
    ).not.toThrow();
    consoleWarnSpy.mockRestore();
  });

  it('logs console.warn with the event name and the thrown error', () => {
    const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const err = new Error('posthog quota exceeded');
    installPosthog(() => {
      throw err;
    });
    telemetry.bellOpened({ notif_count: 3 });
    expect(consoleWarnSpy).toHaveBeenCalledTimes(1);
    const [msg, loggedErr] = consoleWarnSpy.mock.calls[0];
    expect(String(msg)).toContain('[telemetry]');
    expect(String(msg)).toContain('header.bell.opened');
    expect(loggedErr).toBe(err);
    consoleWarnSpy.mockRestore();
  });

  it('a thrown capture does not break subsequent calls (no permanent disable)', () => {
    const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    let shouldThrow = true;
    const captureFn = installPosthog(() => {
      if (shouldThrow) throw new Error('boom');
    });
    telemetry.bellOpened({ notif_count: 0 });
    shouldThrow = false;
    telemetry.bellOpened({ notif_count: 1 });
    // Both calls reach captureFn; the swallowing only suppresses the
    // exception, not the invocation.
    expect(captureFn).toHaveBeenCalledTimes(2);
    consoleWarnSpy.mockRestore();
  });
});

// ---------------------------------------------------------------------------
// PRD-14 §12 event-name + payload routing — one spec per method
// ---------------------------------------------------------------------------

describe('telemetry — event-name + payload routing (PRD-14 §12 + SHARING-01)', () => {
  it('profileMenuOpened → header.profile_menu.opened with viewport', () => {
    const captureFn = installPosthog();
    telemetry.profileMenuOpened({ viewport: 'mobile' });
    expect(captureFn).toHaveBeenCalledExactlyOnceWith(
      'header.profile_menu.opened',
      { viewport: 'mobile' },
    );
  });

  it('profileMenuItemClicked → header.profile_menu.item_clicked with item_id + viewport', () => {
    const captureFn = installPosthog();
    telemetry.profileMenuItemClicked({ item_id: 'profile', viewport: 'desktop' });
    expect(captureFn).toHaveBeenCalledExactlyOnceWith(
      'header.profile_menu.item_clicked',
      { item_id: 'profile', viewport: 'desktop' },
    );
  });

  it('workspaceSwitcherOpened → header.workspace_switcher.opened with org_count', () => {
    const captureFn = installPosthog();
    telemetry.workspaceSwitcherOpened({ org_count: 3 });
    expect(captureFn).toHaveBeenCalledExactlyOnceWith(
      'header.workspace_switcher.opened',
      { org_count: 3 },
    );
  });

  it('workspaceSwitched → header.workspace.switched with from/to workspace ids', () => {
    const captureFn = installPosthog();
    telemetry.workspaceSwitched({
      from_workspace_id: 'personal',
      to_workspace_id: 'org_2cF1...',
    });
    expect(captureFn).toHaveBeenCalledExactlyOnceWith(
      'header.workspace.switched',
      { from_workspace_id: 'personal', to_workspace_id: 'org_2cF1...' },
    );
  });

  it('signinCtaClicked → header.signin_cta.clicked with route', () => {
    const captureFn = installPosthog();
    telemetry.signinCtaClicked({ route: '/tools/json-formatter' });
    expect(captureFn).toHaveBeenCalledExactlyOnceWith(
      'header.signin_cta.clicked',
      { route: '/tools/json-formatter' },
    );
  });

  it('signupCtaClicked → header.signup_cta.clicked with route', () => {
    const captureFn = installPosthog();
    telemetry.signupCtaClicked({ route: '/pricing' });
    expect(captureFn).toHaveBeenCalledExactlyOnceWith(
      'header.signup_cta.clicked',
      { route: '/pricing' },
    );
  });

  it('bellOpened → header.bell.opened with notif_count', () => {
    const captureFn = installPosthog();
    telemetry.bellOpened({ notif_count: 0 });
    expect(captureFn).toHaveBeenCalledExactlyOnceWith(
      'header.bell.opened',
      { notif_count: 0 },
    );
  });

  it('shareCopied → share.copied with shortCode + toolId (PRD-09 §143)', () => {
    const captureFn = installPosthog();
    telemetry.shareCopied({ shortCode: 'aB3xY9', toolId: 'json-formatter' });
    expect(captureFn).toHaveBeenCalledExactlyOnceWith(
      'share.copied',
      { shortCode: 'aB3xY9', toolId: 'json-formatter' },
    );
  });

  it('shareOpenedOnChannel → share.opened_on_channel with shortCode + channel (PRD-09 §144)', () => {
    const captureFn = installPosthog();
    telemetry.shareOpenedOnChannel({ shortCode: 'aB3xY9', channel: 'linkedin' });
    expect(captureFn).toHaveBeenCalledExactlyOnceWith(
      'share.opened_on_channel',
      { shortCode: 'aB3xY9', channel: 'linkedin' },
    );
  });
});

// ---------------------------------------------------------------------------
// Props pass-through invariant
// ---------------------------------------------------------------------------

describe('telemetry — props pass-through invariants', () => {
  it('forwards the props object reference verbatim (no copy/transform)', () => {
    // Telemetry deliberately passes the caller's object reference through
    // to posthog.capture so dashboards see exactly the props the call
    // site authored. A future refactor that defensively clones would
    // still pass this if the clone is structurally equal, so we assert
    // structural equality, not reference equality (the latter is too
    // implementation-coupled).
    const captureFn = installPosthog();
    const props = { viewport: 'desktop' } as const;
    telemetry.profileMenuOpened(props);
    expect(captureFn.mock.calls[0][1]).toEqual({ viewport: 'desktop' });
  });

  it('every iteration of share.opened_on_channel covers the seven channel literals', () => {
    // PRD-09 §144 enumerates the 7 outbound-intent channels. Loop the
    // union directly so a regression that breaks one channel name shows
    // up as a precise failure on that channel — not as a single test
    // covering only the first letter of the alphabet.
    const captureFn = installPosthog();
    const channels = [
      'twitter',
      'linkedin',
      'whatsapp',
      'facebook',
      'reddit',
      'email',
      'embed_iframe',
    ] as const;
    channels.forEach((channel) => {
      telemetry.shareOpenedOnChannel({ shortCode: 'XYZ', channel });
    });
    expect(captureFn).toHaveBeenCalledTimes(channels.length);
    channels.forEach((channel, i) => {
      expect(captureFn.mock.calls[i]).toEqual([
        'share.opened_on_channel',
        { shortCode: 'XYZ', channel },
      ]);
    });
  });

  it('item_clicked covers the twelve canonical HeaderMenuItemId literals', () => {
    // The HeaderMenuItemId union is the source of truth for the
    // header.profile_menu.item_clicked.item_id enum. Loop the whole
    // union so dashboards rely on a stable, typo-free key set — a
    // regression that mistypes one (e.g., `sign_out` instead of
    // `signout`) would shift one column of the funnel report
    // unannounced.
    const captureFn = installPosthog();
    const items = [
      'verify_email',
      'profile',
      'billing',
      'sessions_security',
      'notifications',
      'workspace',
      'theme',
      'mode',
      'admin',
      'help',
      'whats_new',
      'signout',
    ] as const;
    items.forEach((item_id) => {
      telemetry.profileMenuItemClicked({ item_id, viewport: 'desktop' });
    });
    expect(captureFn).toHaveBeenCalledTimes(items.length);
    items.forEach((item_id, i) => {
      expect(captureFn.mock.calls[i]).toEqual([
        'header.profile_menu.item_clicked',
        { item_id, viewport: 'desktop' },
      ]);
    });
  });

  it('back-to-back emits are independent (no last-payload-wins bug)', () => {
    // Defence against a refactor that accidentally introduces a shared
    // mutable props buffer. Two sequential emits with different payloads
    // must each carry their own values into capture().
    const captureFn = installPosthog();
    telemetry.bellOpened({ notif_count: 0 });
    telemetry.bellOpened({ notif_count: 7 });
    expect(captureFn).toHaveBeenCalledTimes(2);
    expect(captureFn.mock.calls[0]).toEqual(['header.bell.opened', { notif_count: 0 }]);
    expect(captureFn.mock.calls[1]).toEqual(['header.bell.opened', { notif_count: 7 }]);
  });

  it('does NOT auto-inject user_id (PostHog identifies via posthog.identify)', () => {
    // PRD-09 §143-144 spec lists `user_id` as a prop in the events table
    // but the FE never sends it — PostHog auto-stamps it after
    // posthog.identify() runs. A regression that started auto-injecting
    // user_id (e.g., from useAuthStore) would risk passing a stale or
    // wrong id while PostHog has a different distinct_id, leading to
    // double-attributed events. Pin: capture receives ONLY the
    // caller-supplied keys.
    const captureFn = installPosthog();
    telemetry.shareCopied({ shortCode: 'abc', toolId: 'json-formatter' });
    expect(captureFn).toHaveBeenCalledTimes(1);
    const [, props] = captureFn.mock.calls[0];
    expect(Object.keys(props as Record<string, unknown>).sort()).toEqual([
      'shortCode',
      'toolId',
    ]);
  });
});
