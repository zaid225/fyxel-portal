// Unit tests for consentStore (T-402 — PRD-19 §4.1 + §9).
//
// Pins the privacy-default-deny contract, the accept/reject/granular paths,
// the policy-version re-consent buster, and the imperative gate helpers that
// telemetry + pixel loaders consult.

import { describe, it, expect, beforeEach } from 'vitest';
import {
  useConsentStore,
  CONSENT_POLICY_VERSION,
  getConsentState,
  hasDecidedConsent,
  isConsentGranted,
} from '@/stores/consentStore';

beforeEach(() => {
  localStorage.clear();
  useConsentStore.getState().reset();
});

describe('consentStore — privacy-default-deny', () => {
  it('denies every non-essential category before any choice', () => {
    const { categories, decisionVersion } = useConsentStore.getState();
    expect(categories).toEqual({
      analytics: false,
      marketing: false,
      ai_training: false,
      sharing: false,
    });
    expect(decisionVersion).toBeNull();
  });

  it('essential is always granted via the gate helper', () => {
    expect(isConsentGranted('essential')).toBe(true);
  });

  it('analytics gate is false until consent is recorded', () => {
    expect(isConsentGranted('analytics')).toBe(false);
    expect(hasDecidedConsent()).toBe(false);
  });
});

describe('consentStore — accept / reject', () => {
  it('acceptAll grants every non-essential category + stamps the decision', () => {
    useConsentStore.getState().acceptAll();
    const s = useConsentStore.getState();
    expect(s.categories).toEqual({
      analytics: true,
      marketing: true,
      ai_training: true,
      sharing: true,
    });
    expect(s.decisionVersion).toBe(CONSENT_POLICY_VERSION);
    expect(typeof s.decidedAt).toBe('number');
    expect(isConsentGranted('analytics')).toBe(true);
    expect(hasDecidedConsent()).toBe(true);
  });

  it('rejectAll denies every non-essential category but still records a decision', () => {
    useConsentStore.getState().acceptAll();
    useConsentStore.getState().rejectAll();
    const s = useConsentStore.getState();
    expect(s.categories.analytics).toBe(false);
    expect(s.categories.marketing).toBe(false);
    // A rejection IS a recorded choice — banner must not re-fire.
    expect(hasDecidedConsent()).toBe(true);
  });

  it('getConsentState always reports essential: true', () => {
    useConsentStore.getState().rejectAll();
    expect(getConsentState()).toEqual({
      essential: true,
      analytics: false,
      marketing: false,
      ai_training: false,
      sharing: false,
    });
  });
});

describe('consentStore — granular setChoice', () => {
  it('applies a granular choice and records the decision', () => {
    useConsentStore.getState().setChoice({
      analytics: true,
      marketing: false,
      ai_training: false,
      sharing: true,
    });
    const s = useConsentStore.getState();
    expect(isConsentGranted('analytics')).toBe(true);
    expect(isConsentGranted('marketing')).toBe(false);
    expect(isConsentGranted('sharing')).toBe(true);
    expect(hasDecidedConsent()).toBe(true);
  });
});

describe('consentStore — hydrateFromServer (signed-in reconciliation)', () => {
  it('reflects server truth without re-firing the banner', () => {
    useConsentStore.getState().hydrateFromServer({ analytics: true, marketing: false });
    const s = useConsentStore.getState();
    expect(s.categories.analytics).toBe(true);
    expect(s.categories.marketing).toBe(false);
    // Server-reflected consent counts as decided under the current policy.
    expect(hasDecidedConsent()).toBe(true);
  });

  it('ignores non-boolean server values (deny stays)', () => {
    useConsentStore
      .getState()
      // @ts-expect-error — deliberately malformed payload
      .hydrateFromServer({ analytics: 'yes', marketing: null });
    expect(isConsentGranted('analytics')).toBe(false);
    expect(isConsentGranted('marketing')).toBe(false);
  });
});

describe('consentStore — preferences dialog open state', () => {
  it('opens and closes the preferences dialog', () => {
    expect(useConsentStore.getState().preferencesOpen).toBe(false);
    useConsentStore.getState().openPreferences();
    expect(useConsentStore.getState().preferencesOpen).toBe(true);
    useConsentStore.getState().closePreferences();
    expect(useConsentStore.getState().preferencesOpen).toBe(false);
  });
});

describe('consentStore — persisted policy-version re-consent buster', () => {
  it('re-shows the banner when the persisted decision is from an older policy', () => {
    // Simulate a persisted blob from an older policy version.
    localStorage.setItem(
      'nexvert.consent',
      JSON.stringify({
        state: {
          categories: { analytics: true, marketing: true, ai_training: false, sharing: true },
          decisionVersion: CONSENT_POLICY_VERSION - 1,
          decidedAt: Date.now(),
        },
        version: CONSENT_POLICY_VERSION,
      }),
    );
    // Force a rehydrate from storage.
    useConsentStore.persist.rehydrate();
    // Stale decision → null → banner re-fires; categories reset to deny.
    expect(useConsentStore.getState().decisionVersion).toBeNull();
    expect(isConsentGranted('analytics')).toBe(false);
  });
});
