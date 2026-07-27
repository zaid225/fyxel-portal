// Unit tests for `lib/analytics/program-events.ts` (Phase 0 Task 8 — typed
// program event taxonomy).
//
// Two concerns pinned here:
//   (a) runtime — `captureProgramEvent` routes through the EXISTING
//       `telemetry.ts` transport (same consent gate, same window.posthog
//       feature-detect) with the exact snake_case name + props verbatim,
//       exactly once, no duplicate/second transport stood up.
//   (b) type-level — the `ProgramEvent` discriminated union rejects wrong
//       prop shapes for a given name at compile time. Each case below is a
//       real call wrapped in `@ts-expect-error`; if the union's typing
//       ever loosens (e.g., `props` widened to `Record<string, unknown>`,
//       or a prop made optional that must be required), `tsc -b --noEmit`
//       starts failing on these lines because the suppressed error no
//       longer occurs — that failure is the point of the test.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Mock } from 'vitest';
import { vi } from 'vitest';
import { captureProgramEvent } from '@/lib/analytics/program-events';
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
  // `capture()` in telemetry.ts is consent-gated (analytics category);
  // grant it so these specs exercise emission, not the consent gate
  // itself (that's telemetry.consent.test.ts's job — this module reuses
  // the same gate, it doesn't reimplement it).
  useConsentStore.getState().acceptAll();
});

afterEach(() => {
  clearPosthog();
  useConsentStore.getState().reset();
});

// ---------------------------------------------------------------------------
// (a) Runtime — routes through the existing telemetry transport
// ---------------------------------------------------------------------------

describe('captureProgramEvent — routes through the existing telemetry transport', () => {
  it('calls the underlying capture once with the exact snake_case name + props', () => {
    const captureFn = installPosthog();
    captureProgramEvent('domain_valued', {
      tld: '.com',
      cached: true,
      source: 'self_hosted',
    });
    expect(captureFn).toHaveBeenCalledExactlyOnceWith('domain_valued', {
      tld: '.com',
      cached: true,
      source: 'self_hosted',
    });
  });

  it('forwards an empty-props event ({}) verbatim', () => {
    const captureFn = installPosthog();
    captureProgramEvent('bg_removal_completed', {});
    expect(captureFn).toHaveBeenCalledExactlyOnceWith('bg_removal_completed', {});
  });

  it('forwards template_viewed with tool + template_id', () => {
    const captureFn = installPosthog();
    captureProgramEvent('template_viewed', { tool: 'ppt', template_id: 'tmpl_42' });
    expect(captureFn).toHaveBeenCalledExactlyOnceWith('template_viewed', {
      tool: 'ppt',
      template_id: 'tmpl_42',
    });
  });

  it('forwards export_failed with the full ExportProps shape', () => {
    const captureFn = installPosthog();
    captureProgramEvent('export_failed', {
      tool: 'card',
      format: 'png',
      watermark: true,
      source: 'processor',
    });
    expect(captureFn).toHaveBeenCalledExactlyOnceWith('export_failed', {
      tool: 'card',
      format: 'png',
      watermark: true,
      source: 'processor',
    });
  });

  it('forwards ai_generation_started with optional props omitted', () => {
    const captureFn = installPosthog();
    captureProgramEvent('ai_generation_started', { feature: 'deck_outline' });
    expect(captureFn).toHaveBeenCalledExactlyOnceWith('ai_generation_started', {
      feature: 'deck_outline',
    });
  });

  it('forwards ai_generation_completed with all optional props present', () => {
    const captureFn = installPosthog();
    captureProgramEvent('ai_generation_completed', {
      feature: 'deck_outline',
      model: 'gpt-4o-mini',
      tokens: 1200,
      cost_usd: 0.004,
    });
    expect(captureFn).toHaveBeenCalledExactlyOnceWith('ai_generation_completed', {
      feature: 'deck_outline',
      model: 'gpt-4o-mini',
      tokens: 1200,
      cost_usd: 0.004,
    });
  });

  it('does not emit when analytics consent is absent (reuses the shared consent gate)', () => {
    useConsentStore.getState().reset();
    const captureFn = installPosthog();
    captureProgramEvent('upgrade_clicked', { gate: 'ppt_pro_template' });
    expect(captureFn).not.toHaveBeenCalled();
  });

  it('does not throw when window.posthog is absent (no second transport, same no-op safety)', () => {
    expect(() =>
      captureProgramEvent('paywall_viewed', { gate: 'domain_bulk_valuation' }),
    ).not.toThrow();
  });

  it('back-to-back emits stay independent (no shared payload buffer)', () => {
    const captureFn = installPosthog();
    captureProgramEvent('bulk_valuation_started', { row_count: 10 });
    captureProgramEvent('bulk_valuation_completed', { row_count: 10, duration_ms: 850 });
    expect(captureFn).toHaveBeenCalledTimes(2);
    expect(captureFn.mock.calls[0]).toEqual(['bulk_valuation_started', { row_count: 10 }]);
    expect(captureFn.mock.calls[1]).toEqual([
      'bulk_valuation_completed',
      { row_count: 10, duration_ms: 850 },
    ]);
  });
});

// ---------------------------------------------------------------------------
// (b) Type-level — wrong props for a given name fail to compile
// ---------------------------------------------------------------------------

describe('ProgramEvent — compile-time prop-shape checking', () => {
  it('rejects domain_valued missing the required `cached` field', () => {
    const captureFn = installPosthog();
    captureProgramEvent('domain_valued', {
      tld: '.io',
      // @ts-expect-error — `cached` is required by domain_valued's props
      source: 'replicate',
    });
    expect(captureFn).toHaveBeenCalledTimes(1);
  });

  it('rejects domain_valued with an out-of-union `source` value', () => {
    const captureFn = installPosthog();
    captureProgramEvent('domain_valued', {
      tld: '.io',
      cached: false,
      // @ts-expect-error — 'openai' is not in the 'replicate' | 'self_hosted' union
      source: 'openai',
    });
    expect(captureFn).toHaveBeenCalledTimes(1);
  });

  it('rejects template_viewed with an unknown `tool` literal', () => {
    const captureFn = installPosthog();
    captureProgramEvent('template_viewed', {
      // @ts-expect-error — 'doc' is not in the 'ppt' | 'card' union
      tool: 'doc',
      template_id: 't1',
    });
    expect(captureFn).toHaveBeenCalledTimes(1);
  });

  it('rejects export_started with an extra unknown prop', () => {
    const captureFn = installPosthog();
    captureProgramEvent('export_started', {
      tool: 'ppt',
      format: 'pdf',
      watermark: false,
      source: 'client',
      // @ts-expect-error — `retries` is not part of ExportProps
      retries: 2,
    });
    expect(captureFn).toHaveBeenCalledTimes(1);
  });

  it('rejects bg_removal_completed given a non-empty props object', () => {
    const captureFn = installPosthog();
    // @ts-expect-error — bg_removal_completed's props type is `Record<string, never>`
    captureProgramEvent('bg_removal_completed', { anything: true });
    expect(captureFn).toHaveBeenCalledTimes(1);
  });

  it('rejects an unknown event name entirely', () => {
    const captureFn = installPosthog();
    // @ts-expect-error — 'not_a_real_event' is not a member of ProgramEvent['name']
    captureProgramEvent('not_a_real_event', {});
    expect(captureFn).toHaveBeenCalledTimes(1);
  });

  it('rejects props from a different event name (cross-variant mismatch)', () => {
    const captureFn = installPosthog();
    captureProgramEvent(
      'portfolio_created',
      // @ts-expect-error — { portfolio_id } belongs to revaluation_completed, not portfolio_created
      { portfolio_id: 'p1' },
    );
    expect(captureFn).toHaveBeenCalledTimes(1);
  });
});
