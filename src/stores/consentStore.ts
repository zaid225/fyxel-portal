// Cookie-consent store (T-402 — PRD-19 §4 + §9 banner FSM).
//
// What this owns
// --------------
// The browser-side source of truth for cookie / tracking consent. The
// backend (`/api/me/consent`) is authoritative for SIGNED-IN users, but
// consent must work for ANONYMOUS visitors too (the banner fires on first
// page-load, before any signup form renders — PRD-19 §5.1 + §12). So:
//
//   - Anonymous visitor → this persisted localStorage record is the source
//     of truth. The banner shows until a choice is stored here.
//   - Signed-in visitor → `useConsentSync` (see hooks/useConsentSync.ts)
//     reconciles this store with `GET /api/me/consent` (authoritative read)
//     and pushes withdrawals via `POST /api/me/consent/withdraw`.
//
// Why a versioned record (PRD-19 §9 `unmounted`→`evaluating` transition)
// ----------------------------------------------------------------------
// `decisionVersion` is the consent-policy version. When we materially
// change cookie categories or copy, bumping `CONSENT_POLICY_VERSION` makes
// the banner re-fire (the stored `decisionVersion` no longer matches), so
// users re-consent under the new policy. This mirrors the `version`/buster
// convention every other store here uses (see preferencesStore, themeStore).
//
// Privacy-default-deny (PRD-19 §4.2 EU-strict / §5.2 fail-CLOSED)
// --------------------------------------------------------------
// Until a choice is recorded, every NON-essential category is `false`.
// `essential` is hard-coded `true` and can never be toggled off. This is the
// GDPR/DPDPA opt-in default — telemetry must not fire pre-consent.

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

// ---------------------------------------------------------------------------
// Categories — PRD-19 §4.1 + §5.1 body schema.
// ---------------------------------------------------------------------------

/**
 * Non-essential consent categories. `essential` is intentionally absent —
 * it is always granted and never stored as a toggle (PRD-19 §4.1).
 *
 * `sharing` defaults to `true` server-side (PRD-19 §5.1 Zod
 * `sharing: z.boolean().default(true)`); here it is still gated behind a
 * recorded choice so the anonymous default is privacy-deny across the board.
 */
export type ConsentCategory = 'analytics' | 'marketing' | 'ai_training' | 'sharing';

export const CONSENT_CATEGORIES: readonly ConsentCategory[] = [
  'analytics',
  'marketing',
  'ai_training',
  'sharing',
] as const;

/** Full per-category grant map, including the always-on `essential` flag. */
export interface ConsentState {
  essential: true;
  analytics: boolean;
  marketing: boolean;
  ai_training: boolean;
  sharing: boolean;
}

/** A patch the user can apply via the preferences dialog (essential excluded). */
export type ConsentChoice = Record<ConsentCategory, boolean>;

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export const CONSENT_STORAGE_KEY = 'nexvert.consent';

/**
 * Persist-middleware schema version (localStorage migration buster) AND the
 * consent-policy version. Bumping this:
 *   1. invalidates the old persisted shape (zustand `migrate` resets), and
 *   2. forces the banner to re-fire because `decisionVersion` won't match.
 * Bump whenever cookie categories or banner copy materially change.
 */
export const CONSENT_POLICY_VERSION = 1;

const NON_ESSENTIAL_DEFAULT: ConsentChoice = {
  analytics: false,
  marketing: false,
  ai_training: false,
  sharing: false,
};

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

interface ConsentStore {
  /** Per-category grants. Privacy-deny until a choice is recorded. */
  categories: ConsentChoice;
  /**
   * `null` until the user makes a banner/preferences choice. When set, it
   * carries the policy version the choice was made under — a mismatch with
   * `CONSENT_POLICY_VERSION` re-shows the banner (re-consent).
   */
  decisionVersion: number | null;
  /** ms epoch the most recent choice was recorded (audit / telemetry only). */
  decidedAt: number | null;
  /**
   * Transient (NOT persisted) flag driving the preferences dialog. Lifted
   * into the store so the footer "Cookie preferences" link (or any surface)
   * can re-open the dialog after the banner has been dismissed, without
   * prop-drilling through the ConsentManager. Reset on reload.
   */
  preferencesOpen: boolean;
  /** Open the preferences dialog from anywhere (footer link, settings). */
  openPreferences: () => void;
  /** Close the preferences dialog. */
  closePreferences: () => void;

  /** Grant every non-essential category (banner "Accept all"). */
  acceptAll: () => void;
  /** Reject every non-essential category (banner "Reject non-essential"). */
  rejectAll: () => void;
  /** Apply a granular choice from the preferences dialog. */
  setChoice: (choice: ConsentChoice) => void;
  /**
   * Reconcile from the authoritative backend read (`GET /api/me/consent`)
   * WITHOUT marking a fresh decision — used by `useConsentSync` to reflect
   * server state for signed-in users. Does not touch `decidedAt`.
   */
  hydrateFromServer: (server: Partial<ConsentChoice>) => void;
  /** Clear consent (sign-out / "forget my choice"). Re-shows the banner. */
  reset: () => void;
}

function isBool(v: unknown): v is boolean {
  return typeof v === 'boolean';
}

/** Validate a persisted/server category map; unknown/malformed → deny. */
function sanitizeChoice(input: unknown): ConsentChoice {
  const out: ConsentChoice = { ...NON_ESSENTIAL_DEFAULT };
  if (!input || typeof input !== 'object') return out;
  const raw = input as Record<string, unknown>;
  for (const cat of CONSENT_CATEGORIES) {
    if (isBool(raw[cat])) out[cat] = raw[cat] as boolean;
  }
  return out;
}

export const useConsentStore = create<ConsentStore>()(
  persist(
    (set, get) => ({
      categories: { ...NON_ESSENTIAL_DEFAULT },
      decisionVersion: null,
      decidedAt: null,
      preferencesOpen: false,

      openPreferences: () => set({ preferencesOpen: true }),
      closePreferences: () => set({ preferencesOpen: false }),

      acceptAll: () =>
        set({
          categories: { analytics: true, marketing: true, ai_training: true, sharing: true },
          decisionVersion: CONSENT_POLICY_VERSION,
          decidedAt: Date.now(),
        }),

      rejectAll: () =>
        set({
          categories: { ...NON_ESSENTIAL_DEFAULT },
          decisionVersion: CONSENT_POLICY_VERSION,
          decidedAt: Date.now(),
        }),

      setChoice: (choice) =>
        set({
          categories: sanitizeChoice(choice),
          decisionVersion: CONSENT_POLICY_VERSION,
          decidedAt: Date.now(),
        }),

      hydrateFromServer: (server) => {
        // Merge server truth over the current local map; preserve any local
        // categories the server omitted. Do NOT stamp a new decision — this
        // is a read reflection, not a user choice.
        const merged: ConsentChoice = { ...get().categories };
        for (const cat of CONSENT_CATEGORIES) {
          const v = server[cat];
          if (isBool(v)) merged[cat] = v;
        }
        set({
          categories: merged,
          // A signed-in user with server consent counts as having decided
          // under the current policy, so the banner does not re-fire.
          decisionVersion: get().decisionVersion ?? CONSENT_POLICY_VERSION,
        });
      },

      reset: () =>
        set({
          categories: { ...NON_ESSENTIAL_DEFAULT },
          decisionVersion: null,
          decidedAt: null,
        }),
    }),
    {
      name: CONSENT_STORAGE_KEY,
      version: CONSENT_POLICY_VERSION,
      partialize: (s) => ({
        categories: s.categories,
        decisionVersion: s.decisionVersion,
        decidedAt: s.decidedAt,
      }),
      // Defensive hydrate: validate the persisted blob; if the policy version
      // moved, drop the old decision so the banner re-fires (re-consent).
      merge: (persisted, current) => {
        if (!persisted || typeof persisted !== 'object') return current;
        const p = persisted as {
          categories?: unknown;
          decisionVersion?: unknown;
          decidedAt?: unknown;
        };
        const decisionVersion =
          typeof p.decisionVersion === 'number' ? p.decisionVersion : null;
        const stale = decisionVersion !== CONSENT_POLICY_VERSION;
        // On a stale decision (older policy), discard the persisted grants and
        // fall back to privacy-deny so the banner re-fires under the new
        // policy and nothing non-essential is granted in the meantime.
        return {
          ...current,
          categories: stale ? { ...NON_ESSENTIAL_DEFAULT } : sanitizeChoice(p.categories),
          decisionVersion: stale ? null : decisionVersion,
          decidedAt:
            !stale && typeof p.decidedAt === 'number' ? p.decidedAt : null,
        };
      },
    },
  ),
);

// ---------------------------------------------------------------------------
// Imperative selectors (usable outside React — telemetry gate, FSM checks).
// ---------------------------------------------------------------------------

/** Full grant map including `essential: true`. */
export function getConsentState(): ConsentState {
  const { categories } = useConsentStore.getState();
  return { essential: true, ...categories };
}

/** True once the user has recorded a choice under the CURRENT policy. */
export function hasDecidedConsent(): boolean {
  const { decisionVersion } = useConsentStore.getState();
  return decisionVersion === CONSENT_POLICY_VERSION;
}

/**
 * True when a given non-essential category is currently granted. `essential`
 * is always granted. This is the single gate every telemetry / pixel loader
 * must consult before firing (PRD-19 §4.1 + §5.2 fail-CLOSED).
 */
export function isConsentGranted(category: ConsentCategory | 'essential'): boolean {
  if (category === 'essential') return true;
  return useConsentStore.getState().categories[category] === true;
}
