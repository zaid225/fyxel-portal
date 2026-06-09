// Telemetry consent-gate tests (T-402 — PRD-19 §4.1 + §5.2).
//
// Pins the privacy-default-deny behaviour of `capture()`: product analytics
// events MUST NOT reach `window.posthog.capture` until the user grants the
// `analytics` cookie category, regardless of whether a PostHog client is
// present. This is the additive gate layered on top of the existing
// feature-detect (telemetry.test.ts pins the no-op-when-absent behaviour).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import { telemetry } from '@/lib/telemetry';
import { useConsentStore } from '@/stores/consentStore';

interface PosthogShim {
  capture?: unknown;
}

function installPosthog(): Mock {
  const fn = vi.fn();
  (window as unknown as { posthog: PosthogShim }).posthog = { capture: fn };
  return fn;
}

function clearPosthog(): void {
  delete (window as unknown as { posthog?: unknown }).posthog;
}

beforeEach(() => {
  clearPosthog();
  useConsentStore.getState().reset();
});

afterEach(() => {
  clearPosthog();
  useConsentStore.getState().reset();
});

describe('telemetry — analytics consent gate', () => {
  it('does NOT emit when analytics consent is absent (privacy default)', () => {
    const captureFn = installPosthog();
    // No consent recorded → store default is deny.
    telemetry.bellOpened({ notif_count: 0 });
    expect(captureFn).not.toHaveBeenCalled();
  });

  it('does NOT emit after an explicit reject-all', () => {
    const captureFn = installPosthog();
    useConsentStore.getState().rejectAll();
    telemetry.profileMenuOpened({ viewport: 'desktop' });
    expect(captureFn).not.toHaveBeenCalled();
  });

  it('emits once analytics consent is granted', () => {
    const captureFn = installPosthog();
    useConsentStore.getState().acceptAll();
    telemetry.bellOpened({ notif_count: 2 });
    expect(captureFn).toHaveBeenCalledExactlyOnceWith('header.bell.opened', { notif_count: 2 });
  });

  it('stops emitting again if analytics is later denied', () => {
    const captureFn = installPosthog();
    useConsentStore.getState().acceptAll();
    telemetry.bellOpened({ notif_count: 1 });
    expect(captureFn).toHaveBeenCalledTimes(1);

    useConsentStore.getState().setChoice({
      analytics: false,
      marketing: false,
      ai_training: false,
      sharing: false,
    });
    telemetry.bellOpened({ notif_count: 1 });
    // No new emission after withdrawal.
    expect(captureFn).toHaveBeenCalledTimes(1);
  });

  it('still no-ops safely when consent granted but posthog absent', () => {
    useConsentStore.getState().acceptAll();
    expect(() => telemetry.profileMenuOpened({ viewport: 'mobile' })).not.toThrow();
  });
});
