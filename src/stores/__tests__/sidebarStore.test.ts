// Unit tests for `sidebarStore` (T-68 store; T-416 portal-slice).
//
// Why these specs exist
// ────────────────────────────────────────────────────────────────────────
// `stores/sidebarStore.ts` is the persisted Zustand slice that backs the
// registry-driven Sidebar's category-accordion expand state (per
// `planning/sidebar-navigation-prd.md` v2 §6.5 + §8). Every page in the
// portal renders the Sidebar, so a regression in toggle / expand /
// collapse / setExpanded would surface to the user immediately —
// vanishing accordions, sticky-stuck expansions, lost working sets
// across reloads. These specs pin the contract:
//
//   - Factory default is an empty array (no category expanded).
//   - `toggleCategory` adds-or-removes against the current Set.
//   - `expandCategory` is idempotent (re-adding an expanded slug is a
//     no-op, no duplicate slugs in the persisted array).
//   - `collapseCategory` is idempotent on an absent slug.
//   - `setExpanded` accepts an arbitrary array and Set-dedupes it.
//   - The persisted payload under `nexvert-sidebar` carries
//     `expandedCategorySlugs` only (NOT the action functions).
//   - `merge` defensively drops malformed payloads:
//       • payload missing `expandedCategorySlugs` → keep current state
//       • `expandedCategorySlugs` not an array → keep current state
//       • `expandedCategorySlugs` array with non-string entries → filter
//         non-strings out, keep the rest
//
// The defensive `merge` matches reuse-map risk #7 (persist hydration
// must never crash on a malformed payload — manual tampering, schema
// rev mid-deploy, or a partial sibling-tab write).
//
// Why the localStorage rehydrate dance
// ────────────────────────────────────────────────────────────────────────
// Zustand's `persist` middleware reads `localStorage` exactly once at
// store-construction time and writes it back every time the store
// mutates. To exercise the `merge` codepath we have to:
//   1. Seed `localStorage['nexvert-sidebar']` BEFORE the store loads
//      (vi.resetModules + dynamic import).
//   2. Re-import the module to trigger a fresh hydration.
//
// `vitest.config.ts` sets `clearMocks: true` + `restoreMocks: true`
// per-test, so we don't have to undo `vi.mock` calls — just resetModules
// between dynamic imports.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const STORAGE_KEY = 'nexvert-sidebar-v5';
const PERSIST_VERSION = 5;
// Previous version's storage key — used when seeding v4 payloads to
// exercise the v4→v5 migration (PRD-17-NAV §7 `migrate` callback).
const STORAGE_KEY_V4 = 'nexvert-sidebar-v4';

beforeEach(() => {
  window.localStorage.clear();
  // Reset modules so each `await import(...)` rebuilds the store with a
  // fresh persist hydration against whatever localStorage state we seeded.
  vi.resetModules();
});

afterEach(() => {
  window.localStorage.clear();
});

// ---------------------------------------------------------------------------
// Factory + setters
// ---------------------------------------------------------------------------

describe('sidebarStore — factory default', () => {
  it('starts with an empty expandedCategorySlugs array', async () => {
    const { useSidebarStore } = await import('@/stores/sidebarStore');
    expect(useSidebarStore.getState().expandedCategorySlugs).toEqual([]);
  });

  it('exposes the four category-expand mutator functions', async () => {
    const { useSidebarStore } = await import('@/stores/sidebarStore');
    const state = useSidebarStore.getState();
    expect(typeof state.toggleCategory).toBe('function');
    expect(typeof state.expandCategory).toBe('function');
    expect(typeof state.collapseCategory).toBe('function');
    expect(typeof state.setExpanded).toBe('function');
  });

  it('starts with desktopCollapsed === false (visible sidebar default)', async () => {
    const { useSidebarStore } = await import('@/stores/sidebarStore');
    expect(useSidebarStore.getState().desktopCollapsed).toBe(false);
  });

  it('exposes the two desktop-collapse mutator functions', async () => {
    const { useSidebarStore } = await import('@/stores/sidebarStore');
    const state = useSidebarStore.getState();
    expect(typeof state.toggleDesktopCollapsed).toBe('function');
    expect(typeof state.setDesktopCollapsed).toBe('function');
  });
});

// ---------------------------------------------------------------------------
// desktopCollapsed mutators (T-NAV-03)
// ---------------------------------------------------------------------------

describe('sidebarStore — toggleDesktopCollapsed', () => {
  it('flips false → true on first call', async () => {
    const { useSidebarStore } = await import('@/stores/sidebarStore');
    useSidebarStore.getState().toggleDesktopCollapsed();
    expect(useSidebarStore.getState().desktopCollapsed).toBe(true);
  });

  it('flips true → false on second call', async () => {
    const { useSidebarStore } = await import('@/stores/sidebarStore');
    useSidebarStore.getState().toggleDesktopCollapsed();
    useSidebarStore.getState().toggleDesktopCollapsed();
    expect(useSidebarStore.getState().desktopCollapsed).toBe(false);
  });

  it('does not touch expandedCategorySlugs when toggling', async () => {
    const { useSidebarStore } = await import('@/stores/sidebarStore');
    useSidebarStore.getState().expandCategory('text');
    useSidebarStore.getState().toggleDesktopCollapsed();
    expect(useSidebarStore.getState().expandedCategorySlugs).toEqual(['text']);
    expect(useSidebarStore.getState().desktopCollapsed).toBe(true);
  });
});

describe('sidebarStore — setDesktopCollapsed', () => {
  it('sets desktopCollapsed to the explicit value', async () => {
    const { useSidebarStore } = await import('@/stores/sidebarStore');
    useSidebarStore.getState().setDesktopCollapsed(true);
    expect(useSidebarStore.getState().desktopCollapsed).toBe(true);
    useSidebarStore.getState().setDesktopCollapsed(false);
    expect(useSidebarStore.getState().desktopCollapsed).toBe(false);
  });

  it('is idempotent when given the current value', async () => {
    const { useSidebarStore } = await import('@/stores/sidebarStore');
    useSidebarStore.getState().setDesktopCollapsed(false);
    expect(useSidebarStore.getState().desktopCollapsed).toBe(false);
  });
});

describe('sidebarStore — toggleCategory', () => {
  it('adds a slug when absent', async () => {
    const { useSidebarStore } = await import('@/stores/sidebarStore');
    useSidebarStore.getState().toggleCategory('text');
    expect(useSidebarStore.getState().expandedCategorySlugs).toEqual(['text']);
  });

  it('removes a slug when present', async () => {
    const { useSidebarStore } = await import('@/stores/sidebarStore');
    useSidebarStore.getState().toggleCategory('text');
    useSidebarStore.getState().toggleCategory('text');
    expect(useSidebarStore.getState().expandedCategorySlugs).toEqual([]);
  });

  it('preserves siblings when toggling one slug', async () => {
    const { useSidebarStore } = await import('@/stores/sidebarStore');
    useSidebarStore.getState().toggleCategory('text');
    useSidebarStore.getState().toggleCategory('json');
    useSidebarStore.getState().toggleCategory('code');
    useSidebarStore.getState().toggleCategory('json');
    // 'json' removed; 'text' + 'code' remain in insertion order.
    expect(useSidebarStore.getState().expandedCategorySlugs).toEqual(['text', 'code']);
  });

  it('preserves insertion order on add', async () => {
    const { useSidebarStore } = await import('@/stores/sidebarStore');
    useSidebarStore.getState().toggleCategory('a');
    useSidebarStore.getState().toggleCategory('b');
    useSidebarStore.getState().toggleCategory('c');
    expect(useSidebarStore.getState().expandedCategorySlugs).toEqual(['a', 'b', 'c']);
  });
});

describe('sidebarStore — expandCategory (idempotent)', () => {
  it('adds a slug when absent', async () => {
    const { useSidebarStore } = await import('@/stores/sidebarStore');
    useSidebarStore.getState().expandCategory('text');
    expect(useSidebarStore.getState().expandedCategorySlugs).toEqual(['text']);
  });

  it('is a no-op when the slug is already expanded (no duplicates)', async () => {
    const { useSidebarStore } = await import('@/stores/sidebarStore');
    useSidebarStore.getState().expandCategory('text');
    useSidebarStore.getState().expandCategory('text');
    useSidebarStore.getState().expandCategory('text');
    expect(useSidebarStore.getState().expandedCategorySlugs).toEqual(['text']);
  });

  it('returns the SAME state reference on a no-op re-expand', async () => {
    // The implementation returns `s` directly (not a new object) when the
    // slug is already present. This is a Zustand-friendly perf invariant
    // — selectors that compare by reference should NOT re-render when
    // expand() is called with an already-expanded slug.
    const { useSidebarStore } = await import('@/stores/sidebarStore');
    useSidebarStore.getState().expandCategory('text');
    const before = useSidebarStore.getState().expandedCategorySlugs;
    useSidebarStore.getState().expandCategory('text');
    const after = useSidebarStore.getState().expandedCategorySlugs;
    expect(after).toBe(before);
  });
});

describe('sidebarStore — collapseCategory', () => {
  it('removes a slug when present', async () => {
    const { useSidebarStore } = await import('@/stores/sidebarStore');
    useSidebarStore.getState().expandCategory('text');
    useSidebarStore.getState().expandCategory('json');
    useSidebarStore.getState().collapseCategory('text');
    expect(useSidebarStore.getState().expandedCategorySlugs).toEqual(['json']);
  });

  it('is a no-op (no throw, empty array) when the slug is absent', async () => {
    const { useSidebarStore } = await import('@/stores/sidebarStore');
    expect(() => useSidebarStore.getState().collapseCategory('missing')).not.toThrow();
    expect(useSidebarStore.getState().expandedCategorySlugs).toEqual([]);
  });

  it('removes only the named slug, leaves siblings intact', async () => {
    const { useSidebarStore } = await import('@/stores/sidebarStore');
    useSidebarStore.getState().expandCategory('a');
    useSidebarStore.getState().expandCategory('b');
    useSidebarStore.getState().expandCategory('c');
    useSidebarStore.getState().collapseCategory('b');
    expect(useSidebarStore.getState().expandedCategorySlugs).toEqual(['a', 'c']);
  });
});

describe('sidebarStore — setExpanded (bulk replace)', () => {
  it('replaces the entire expanded set', async () => {
    const { useSidebarStore } = await import('@/stores/sidebarStore');
    useSidebarStore.getState().expandCategory('a');
    useSidebarStore.getState().expandCategory('b');
    useSidebarStore.getState().setExpanded(['c', 'd']);
    expect(useSidebarStore.getState().expandedCategorySlugs).toEqual(['c', 'd']);
  });

  it('Set-dedupes the input array', async () => {
    const { useSidebarStore } = await import('@/stores/sidebarStore');
    useSidebarStore.getState().setExpanded(['a', 'b', 'a', 'c', 'b', 'a']);
    // Set iteration is insertion-ordered; the first occurrence of each
    // slug wins.
    expect(useSidebarStore.getState().expandedCategorySlugs).toEqual(['a', 'b', 'c']);
  });

  it('accepts an empty array (collapse-all)', async () => {
    const { useSidebarStore } = await import('@/stores/sidebarStore');
    useSidebarStore.getState().expandCategory('a');
    useSidebarStore.getState().expandCategory('b');
    useSidebarStore.getState().setExpanded([]);
    expect(useSidebarStore.getState().expandedCategorySlugs).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Persistence — write side
// ---------------------------------------------------------------------------

describe('sidebarStore — persistence (write)', () => {
  it('writes the expandedCategorySlugs under `nexvert-sidebar` on mutate', async () => {
    const { useSidebarStore } = await import('@/stores/sidebarStore');
    useSidebarStore.getState().expandCategory('text');
    useSidebarStore.getState().expandCategory('json');

    const raw = window.localStorage.getItem(STORAGE_KEY);
    expect(raw).not.toBeNull();
    const parsed = JSON.parse(raw as string);
    expect(parsed.state.expandedCategorySlugs).toEqual(['text', 'json']);
    expect(parsed.version).toBe(PERSIST_VERSION);
  });

  it('partialize: persists ONLY the data slice (expandedCategorySlugs + desktopCollapsed), not the mutator functions', async () => {
    const { useSidebarStore } = await import('@/stores/sidebarStore');
    useSidebarStore.getState().expandCategory('text');

    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = JSON.parse(raw as string);
    // The Zustand `partialize` config narrows the persisted payload to
    // the slice keys — function fields must never appear in the JSON.
    expect(Object.keys(parsed.state).sort()).toEqual([
      'desktopCollapsed',
      'expandedCategorySlugs',
    ]);
  });

  it('writes desktopCollapsed under `nexvert-sidebar-v5` on toggle', async () => {
    const { useSidebarStore } = await import('@/stores/sidebarStore');
    useSidebarStore.getState().toggleDesktopCollapsed();

    const raw = window.localStorage.getItem(STORAGE_KEY);
    expect(raw).not.toBeNull();
    const parsed = JSON.parse(raw as string);
    expect(parsed.state.desktopCollapsed).toBe(true);
    expect(parsed.version).toBe(PERSIST_VERSION);
  });
});

// ---------------------------------------------------------------------------
// Persistence — read / merge side (the defensive codepath)
// ---------------------------------------------------------------------------

describe('sidebarStore — persistence (hydrate / merge)', () => {
  function seed(payload: unknown): void {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  }

  it('hydrates expandedCategorySlugs from a valid persisted payload', async () => {
    seed({ state: { expandedCategorySlugs: ['text', 'json', 'code'] }, version: 1 });
    const { useSidebarStore } = await import('@/stores/sidebarStore');
    expect(useSidebarStore.getState().expandedCategorySlugs).toEqual(['text', 'json', 'code']);
  });

  it('keeps the factory default when the payload OMITS expandedCategorySlugs', async () => {
    seed({ state: {}, version: 1 });
    const { useSidebarStore } = await import('@/stores/sidebarStore');
    expect(useSidebarStore.getState().expandedCategorySlugs).toEqual([]);
  });

  it('keeps the factory default when expandedCategorySlugs is NOT an array', async () => {
    // Manual tampering scenario: a sibling tab (or hostile extension)
    // writes a non-array value. Our merge() must drop the whole slot
    // rather than try to coerce.
    seed({ state: { expandedCategorySlugs: 'text,json' }, version: 1 });
    const { useSidebarStore } = await import('@/stores/sidebarStore');
    expect(useSidebarStore.getState().expandedCategorySlugs).toEqual([]);
  });

  it('filters non-string entries out of a mixed array', async () => {
    seed({
      state: {
        expandedCategorySlugs: ['text', 42, 'json', null, 'code', undefined, { hostile: true }],
      },
      version: 1,
    });
    const { useSidebarStore } = await import('@/stores/sidebarStore');
    // Only the string-typed entries survive; the rest are dropped.
    expect(useSidebarStore.getState().expandedCategorySlugs).toEqual(['text', 'json', 'code']);
  });

  it('survives an entirely malformed payload (string instead of object)', async () => {
    // Zustand's persist middleware itself catches JSON.parse failures and
    // skips hydration — verify the store still boots to factory defaults
    // rather than crashing the module-load.
    window.localStorage.setItem(STORAGE_KEY, 'not-json-at-all{{');
    const { useSidebarStore } = await import('@/stores/sidebarStore');
    expect(useSidebarStore.getState().expandedCategorySlugs).toEqual([]);
  });

  it('keeps mutator functions available after hydration', async () => {
    // The persisted payload only carries `expandedCategorySlugs`; the
    // merge() must preserve `current` (which carries the action
    // functions from the store factory) so the store remains usable.
    seed({ state: { expandedCategorySlugs: ['text'] }, version: 1 });
    const { useSidebarStore } = await import('@/stores/sidebarStore');
    expect(typeof useSidebarStore.getState().toggleCategory).toBe('function');
    expect(typeof useSidebarStore.getState().expandCategory).toBe('function');
    expect(typeof useSidebarStore.getState().collapseCategory).toBe('function');
    expect(typeof useSidebarStore.getState().setExpanded).toBe('function');
    // ...and the hydrated slugs survived.
    expect(useSidebarStore.getState().expandedCategorySlugs).toEqual(['text']);
  });

  it('hydrates desktopCollapsed when present in a v5 payload', async () => {
    seed({
      state: { expandedCategorySlugs: [], desktopCollapsed: true },
      version: PERSIST_VERSION,
    });
    const { useSidebarStore } = await import('@/stores/sidebarStore');
    expect(useSidebarStore.getState().desktopCollapsed).toBe(true);
  });

  it('defaults desktopCollapsed to false when v5 payload omits the field', async () => {
    seed({ state: { expandedCategorySlugs: ['text'] }, version: PERSIST_VERSION });
    const { useSidebarStore } = await import('@/stores/sidebarStore');
    expect(useSidebarStore.getState().desktopCollapsed).toBe(false);
    expect(useSidebarStore.getState().expandedCategorySlugs).toEqual(['text']);
  });

  it('coerces a non-boolean desktopCollapsed back to false (defensive)', async () => {
    seed({
      state: { expandedCategorySlugs: ['text'], desktopCollapsed: 'yes-please' },
      version: PERSIST_VERSION,
    });
    const { useSidebarStore } = await import('@/stores/sidebarStore');
    expect(useSidebarStore.getState().desktopCollapsed).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Persistence — v4 → v5 migration (PRD-17-NAV §7)
// ---------------------------------------------------------------------------

describe('sidebarStore — v4 → v5 migration', () => {
  function seedV4(payload: unknown): void {
    // Migration is keyed by the persist `name`, not by the previous key.
    // Zustand reads `STORAGE_KEY` (v5) at boot and the `migrate` callback
    // runs when the parsed payload's `version` is below PERSIST_VERSION.
    // We seed under STORAGE_KEY but with `version: 4` to exercise the
    // migrator code path.
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  }

  it('preserves expandedCategorySlugs from a v4 payload', async () => {
    seedV4({ state: { expandedCategorySlugs: ['text', 'json'] }, version: 4 });
    const { useSidebarStore } = await import('@/stores/sidebarStore');
    expect(useSidebarStore.getState().expandedCategorySlugs).toEqual(['text', 'json']);
  });

  it('initialises desktopCollapsed to false when migrating from v4 (pre-v5 had no such field)', async () => {
    seedV4({ state: { expandedCategorySlugs: ['text'] }, version: 4 });
    const { useSidebarStore } = await import('@/stores/sidebarStore');
    expect(useSidebarStore.getState().desktopCollapsed).toBe(false);
  });

  it('preserves expandedCategorySlugs from a v1 payload (full back-compat)', async () => {
    seedV4({ state: { expandedCategorySlugs: ['code'] }, version: 1 });
    const { useSidebarStore } = await import('@/stores/sidebarStore');
    expect(useSidebarStore.getState().expandedCategorySlugs).toEqual(['code']);
    expect(useSidebarStore.getState().desktopCollapsed).toBe(false);
  });

  it('does not crash on a v4 payload with corrupt expandedCategorySlugs', async () => {
    seedV4({ state: { expandedCategorySlugs: { not: 'an array' } }, version: 4 });
    const { useSidebarStore } = await import('@/stores/sidebarStore');
    expect(useSidebarStore.getState().expandedCategorySlugs).toEqual([]);
    expect(useSidebarStore.getState().desktopCollapsed).toBe(false);
  });

  it('does NOT read from the prior v4 storage key (key changed v4 → v5)', async () => {
    // PRD-17-NAV §7 bumps the storage NAME from `nexvert-sidebar-v4` to
    // `nexvert-sidebar-v5`. That means a real-user upgrade hitting this
    // code will not see their v4 state (different localStorage key). We
    // explicitly verify that here so an accidental future revert to the
    // v4 key is caught by CI.
    window.localStorage.setItem(
      STORAGE_KEY_V4,
      JSON.stringify({ state: { expandedCategorySlugs: ['from-v4'] }, version: 4 }),
    );
    const { useSidebarStore } = await import('@/stores/sidebarStore');
    expect(useSidebarStore.getState().expandedCategorySlugs).toEqual([]);
  });
});
