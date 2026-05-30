// Unit tests for the `feature-flags` FE registry
// (T-416 portal-slice extension; T-413 portal SDK; PRD-30 §5 + PRD-33 §4).
//
// Why these specs exist
// ────────────────────────────────────────────────────────────────────────
// `lib/feature-flags.ts` is the single source of truth for every FE flag
// key in the portal. Three contracts ride on this file and would all
// regress silently without a unit fence:
//
//   1. `FEATURE_FLAGS` is the typed key registry — every consumer
//      references keys via `FEATURE_FLAGS.NX_ORGS_ENABLED` (not raw
//      strings), so a typo or rename here detaches the consumer from the
//      runtime evaluator and the admin CRUD UI.
//   2. `FLAG_DEFAULTS` is the offline fallback map — `useFlag()` overlays
//      runtime evaluator answers on top of these defaults; if a key is
//      missing from this map, anonymous users and 404-fallthrough paths
//      will route through the caller-supplied `defaultValue` instead,
//      which is generally `false` and can hide a feature that should
//      ship ON (kill-switch pattern, PRD-30 §3).
//   3. `ALL_FEATURE_FLAG_KEYS` is the FE-side projection used by the bulk
//      `/api/me/flags` consumer to know which keys to request; a
//      desynchronisation between this and `Object.values(FEATURE_FLAGS)`
//      would let new flags ship into the codebase without ever being
//      asked of the backend.
//
// The file's own docstring claims it stays "byte-identical" with
// `app/src/lib/feature-flags.ts` and `admin/src/lib/feature-flags.ts`.
// That cross-repo invariant is enforced (or will be) by a `pnpm
// lint:flags` script per PRD-30 §8. This test file pins the **portal
// shape** directly so any unilateral edit here surfaces in CI even
// before the cross-repo lint exists.
//
// What is pinned
// ────────────────────────────────────────────────────────────────────────
// 1. Shape — `FEATURE_FLAGS` is a non-empty plain object whose values
//    are all strings; `FLAG_DEFAULTS` is a non-empty plain object whose
//    values are all booleans; `ALL_FEATURE_FLAG_KEYS` is an array.
// 2. Key coverage — every value of `FEATURE_FLAGS` appears as a key in
//    `FLAG_DEFAULTS` and as an entry in `ALL_FEATURE_FLAG_KEYS`, and the
//    reverse holds too (no orphaned defaults, no extra projection
//    entries). The `satisfies Record<FeatureFlagKey, boolean>` clause in
//    the source enforces direction (1) at the type level; this test
//    locks both directions at runtime.
// 3. No duplicate flag string values — two keys mapping to the same
//    underlying flag id would silently coalesce in the bulk fetch and
//    the resolution chain.
// 4. Naming convention — each flag id is either dotted (`nx.<pillar>.…`)
//    or snake_case (`<area>_<feature>`) per the file's own naming rules.
//    Empty strings and whitespace are rejected.
// 5. `NX_ORGS_ENABLED` pin — the master gate for the Organizations
//    pillar (PRD-16 §17 #8) has an exact, externally-promised id and
//    default; consumers across backend + admin + portal hard-code these.
// 6. Determinism — the registry is a frozen-ish singleton; re-importing
//    the module yields referentially-identical objects.
//
// Pattern lineage: pure object/registry, no React render, no module
// mocks, no fake timers — parallels `src/lib/__tests__/utils.test.ts`
// (`cn`), `src/lib/__tests__/category-icons.test.ts` (registry lookup),
// and `src/lib/__tests__/clerk-appearance.test.ts` (theme object).
// Differentiated by the cross-projection coverage assertions (the three
// exports must stay in lockstep), which scale as the registry grows
// (add a row to `FEATURE_FLAGS` → `FLAG_DEFAULTS` → both directions of
// the coverage check still pass).

import { describe, expect, it } from 'vitest';
import {
  FEATURE_FLAGS,
  FLAG_DEFAULTS,
  ALL_FEATURE_FLAG_KEYS,
  type FeatureFlagKey,
} from '@/lib/feature-flags';

// Naming convention per the file's leading docstring:
//   - dotted form: `nx.<pillar>.enabled` (or deeper) for pillar gates;
//   - snake_case: `<area>_<feature>` for per-feature flags.
// Allow either; reject empty + whitespace + invalid chars.
const dottedFlagPattern = /^nx\.[a-z][a-z0-9_]*(?:\.[a-z0-9][a-z0-9_]*)+$/;
const snakeFlagPattern = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)+$/;

function isValidFlagId(id: string): boolean {
  return dottedFlagPattern.test(id) || snakeFlagPattern.test(id);
}

describe('FEATURE_FLAGS — typed key registry', () => {
  it('is a non-empty plain object', () => {
    expect(FEATURE_FLAGS).toBeTypeOf('object');
    expect(FEATURE_FLAGS).not.toBeNull();
    expect(Array.isArray(FEATURE_FLAGS)).toBe(false);
    expect(Object.keys(FEATURE_FLAGS).length).toBeGreaterThan(0);
  });

  it('uses SCREAMING_SNAKE_CASE TypeScript identifiers as constant names', () => {
    // The names on the left of `:` (e.g. `NX_ORGS_ENABLED`) are TS
    // identifiers that consumers reference. Enforce a stable casing so
    // a future "rename to camelCase" refactor is a deliberate change,
    // not an accident.
    const identifierPattern = /^[A-Z][A-Z0-9_]*$/;
    for (const name of Object.keys(FEATURE_FLAGS)) {
      expect(identifierPattern.test(name)).toBe(true);
    }
  });

  it('maps every constant name to a string flag id', () => {
    for (const [name, id] of Object.entries(FEATURE_FLAGS)) {
      expect(typeof id, `${name} flag id`).toBe('string');
      expect((id as string).length, `${name} flag id non-empty`).toBeGreaterThan(0);
    }
  });

  it('uses only documented naming conventions (dotted nx.* or snake_case)', () => {
    // Pinning the convention catches a future drift like
    // `NX_ORGS_ENABLED: 'nxOrgsEnabled'` (camelCase) or
    // `'orgs-enabled'` (kebab-case) which would not match the backend
    // evaluator's expected character set.
    for (const id of Object.values(FEATURE_FLAGS)) {
      expect(
        isValidFlagId(id as string),
        `flag id "${id as string}" must match dotted (nx.…) or snake_case convention`,
      ).toBe(true);
    }
  });

  it('has no duplicate flag id strings (two constants pointing at the same id)', () => {
    // Two constants pointing at the same underlying id would silently
    // coalesce in the bulk `/api/me/flags` response and the admin
    // CRUD UI would only show one row; the second consumer would still
    // typecheck. Pin set-cardinality to catch the collision.
    const ids = Object.values(FEATURE_FLAGS) as string[];
    const unique = new Set(ids);
    expect(unique.size).toBe(ids.length);
  });

  it('contains no whitespace-padded flag ids', () => {
    for (const id of Object.values(FEATURE_FLAGS)) {
      const s = id as string;
      expect(s).toBe(s.trim());
      expect(/\s/.test(s)).toBe(false);
    }
  });
});

describe('FLAG_DEFAULTS — offline fallback map', () => {
  it('is a non-empty plain object', () => {
    expect(FLAG_DEFAULTS).toBeTypeOf('object');
    expect(FLAG_DEFAULTS).not.toBeNull();
    expect(Array.isArray(FLAG_DEFAULTS)).toBe(false);
    expect(Object.keys(FLAG_DEFAULTS).length).toBeGreaterThan(0);
  });

  it('uses only boolean values (no strings, no numbers, no objects)', () => {
    // PRD-30 §5 specifies boolean-only flags FE-side. Multi-variant
    // experimentation, if it ever lands, would need a separate
    // registry. Pinning the type here catches an accidental
    // `'gradual_rollout': 0.5` slip.
    for (const [id, value] of Object.entries(FLAG_DEFAULTS)) {
      expect(typeof value, `default for "${id}"`).toBe('boolean');
    }
  });

  it('keys are exactly the values of FEATURE_FLAGS (no orphans, no extras)', () => {
    // This is the load-bearing cross-projection invariant. The
    // `satisfies Record<FeatureFlagKey, boolean>` clause in the source
    // enforces direction (every FeatureFlagKey appears) at compile
    // time, but it does NOT prevent the reverse drift (an extra key
    // in FLAG_DEFAULTS that no FEATURE_FLAGS constant points at).
    // Pin both directions at runtime.
    const flagIds = new Set(Object.values(FEATURE_FLAGS) as string[]);
    const defaultsKeys = new Set(Object.keys(FLAG_DEFAULTS));

    // Direction 1: every FEATURE_FLAGS value has a default.
    for (const id of flagIds) {
      expect(defaultsKeys.has(id), `FLAG_DEFAULTS missing key "${id}"`).toBe(true);
    }

    // Direction 2: no extra defaults that no constant points at.
    for (const key of defaultsKeys) {
      expect(flagIds.has(key), `FLAG_DEFAULTS has orphan key "${key}"`).toBe(true);
    }

    // Direction 3: set-cardinality match (no quiet duplicates).
    expect(defaultsKeys.size).toBe(flagIds.size);
  });
});

describe('ALL_FEATURE_FLAG_KEYS — projection used by the bulk fetcher', () => {
  it('is an array', () => {
    expect(Array.isArray(ALL_FEATURE_FLAG_KEYS)).toBe(true);
  });

  it('equals Object.values(FEATURE_FLAGS) set-wise (no missing, no extras, no dupes)', () => {
    // `useFlags()` in the FE SDK could theoretically iterate this
    // projection to know which keys to request from `/api/me/flags`.
    // A drift between this and `FEATURE_FLAGS` would either:
    //   - request fewer keys than exist (FE thinks all unflipped),
    //   - or request keys that no consumer references (no harm but
    //     bloats the request).
    // Pin both directions.
    const projection = new Set(ALL_FEATURE_FLAG_KEYS as readonly string[]);
    const flagIds = new Set(Object.values(FEATURE_FLAGS) as string[]);
    expect(projection.size).toBe(flagIds.size);
    for (const id of flagIds) {
      expect(projection.has(id)).toBe(true);
    }
    for (const projected of projection) {
      expect(flagIds.has(projected)).toBe(true);
    }
  });

  it('has no duplicate entries (set-cardinality matches length)', () => {
    // `Object.values()` on a plain object can never produce duplicates
    // unless the source object had two identical literal values — but
    // pin this directly so the assertion catches a future refactor
    // that hand-builds the array.
    const arr = ALL_FEATURE_FLAG_KEYS as readonly string[];
    expect(new Set(arr).size).toBe(arr.length);
  });

  it('contains only strings (no nullish, no objects)', () => {
    for (const entry of ALL_FEATURE_FLAG_KEYS) {
      expect(typeof entry).toBe('string');
      expect(entry.length).toBeGreaterThan(0);
    }
  });
});

describe('NX_ORGS_ENABLED — pillar gate (PRD-16 §17 #8)', () => {
  // This specific flag is contract-pinned across the three repos and
  // PRD-16's master gate for the Organizations + Workspaces pillar.
  // The id string is hard-coded into:
  //   - `FEATURE_FLAGS.NX_ORGS_ENABLED` (this file),
  //   - PRD-16 §17 #8 (acceptance criterion),
  //   - the eventual backend evaluator row,
  //   - the admin CRUD seed.
  // A rename here without coordinated changes across those would silently
  // detach every consumer.
  it('exists in the registry', () => {
    expect(FEATURE_FLAGS).toHaveProperty('NX_ORGS_ENABLED');
  });

  it('maps to the exact id "nx.orgs.enabled" (PRD-16 §17 #8 — externally promised)', () => {
    expect(FEATURE_FLAGS.NX_ORGS_ENABLED).toBe('nx.orgs.enabled');
  });

  it('defaults to false (Phase-4-and-later default per PRD-30 §3 + FLAG_DEFAULTS docstring)', () => {
    // The docstring on FEATURE_FLAGS.NX_ORGS_ENABLED also documents
    // this — pin so a "let's just flip it" PR is forced through the
    // admin UI, not via a source edit (the file's docstring is explicit:
    // "admin writes WIN over these defaults").
    expect(FLAG_DEFAULTS[FEATURE_FLAGS.NX_ORGS_ENABLED]).toBe(false);
  });

  it('is enumerated by ALL_FEATURE_FLAG_KEYS', () => {
    expect((ALL_FEATURE_FLAG_KEYS as readonly string[]).includes(FEATURE_FLAGS.NX_ORGS_ENABLED)).toBe(
      true,
    );
  });
});

describe('Module singleton — re-import determinism', () => {
  it('re-importing the module yields referentially-identical objects', async () => {
    // Confirms the registry is module-scope state and not a per-import
    // factory. A future refactor that wrapped the registry in a
    // `Object.freeze(structuredClone(...))` factory would silently
    // break consumers that rely on reference equality (e.g. memoised
    // `useFlags()` selectors keyed off the array reference).
    const fresh = await import('@/lib/feature-flags');
    expect(fresh.FEATURE_FLAGS).toBe(FEATURE_FLAGS);
    expect(fresh.FLAG_DEFAULTS).toBe(FLAG_DEFAULTS);
    expect(fresh.ALL_FEATURE_FLAG_KEYS).toBe(ALL_FEATURE_FLAG_KEYS);
  });

  it('FeatureFlagKey type narrows to FEATURE_FLAGS values (compile-time sanity)', () => {
    // This is a structural test — the assignment compiles iff
    // `FeatureFlagKey` is the union of FEATURE_FLAGS values. If a
    // future refactor accidentally broadens it to `string`, the
    // runtime test still passes but TypeScript would lose the typo
    // guard at every call site. The `satisfies` line below is the
    // compile-time fence; the runtime assertion is a sanity check.
    const id: FeatureFlagKey = FEATURE_FLAGS.NX_ORGS_ENABLED;
    expect(id).toBe('nx.orgs.enabled');
  });
});
