// Unit tests for `authStore` (T-35 store; T-416 portal-slice).
//
// Why these specs exist
// ────────────────────────────────────────────────────────────────────────
// `stores/authStore.ts` is the persisted Zustand slice that backs the
// portal's authenticated-user shell — Header chrome reads it for the
// "Hi $firstName" greeting + status pill; `useIsSuspended` /
// `useIsUserActive` are the future RBAC gating selectors documented in
// `docs/auth/clerk-vs-db-read-order.md` (every gated surface eventually
// passes through one of them once T-122 invites and T-181 billing ship).
// Crucially, the store is the bridge between Clerk (transient) and
// `/api/me` (authoritative) per `nexvert-portal/CLAUDE.md` § "Auth read
// order"; a regression in `setUser` / `updateUser` / `logout` would let
// a stale identity outlive sign-out, and a regression in `partialize`
// would persist permissions/firstName/lastName to localStorage —
// directly contradicting the comment block at the top of `authStore.ts`
// ("This store does NOT persist the full user or permissions").
//
// Specs pin these contracts:
//
//   - Factory default: user=null, isAuthenticated=false, isLoading=true,
//     hasSyncAttempted=false. `isLoading: true` is deliberate — it lets
//     the App shell render the skeleton until `/api/me` resolves.
//   - `setUser(user)` flips `isAuthenticated` to truthy(user); passing
//     `null` flips it back to false (the canonical "sign out" path used
//     by `useAuth.logout()` before Clerk's `signOut` resolves).
//   - `setUser` REPLACES the user object — it is not a merge. Callers
//     who want partial mutation use `updateUser`.
//   - `updateUser(partial)` no-ops when `user` is null (the post-logout
//     window where a delayed `/api/me` response would otherwise revive
//     a ghost user).
//   - `logout()` snaps EVERYTHING back to factory defaults INCLUDING
//     flipping `isLoading: false` (not `true`) — after logout we are
//     "done loading: no user". This is the contract App.tsx + ProtectedRoute
//     rely on to decide whether to render the sign-in redirect vs the
//     loading skeleton.
//   - Persist contract: the localStorage key `nexvert-auth` carries
//     ONLY `{ user: { id, email, status } }` plus the `version: 1` envelope.
//     `firstName`, `lastName`, `isAuthenticated`, `isLoading`,
//     `hasSyncAttempted`, and the action functions MUST NOT leak into
//     the persisted JSON. (reuse-map risk #7 — persisting permissions
//     across reloads would let revoked access linger by one request.)
//   - Hydration: after a page reload, `isAuthenticated` is NOT
//     re-derived from a persisted `user` — it stays `false` until
//     `setUser` is called by the next `/api/me` round-trip. This
//     prevents the persisted-user-but-no-server-confirmation gap
//     where the UI would briefly think it's signed in.
//   - `useIsSuspended` returns true only for status === 'suspended' or
//     'banned'; everything else (including `null` user) is false.
//   - `useIsUserActive` returns true only for status === 'active';
//     everything else (including `null` user) is false.
//
// Why the localStorage rehydrate dance
// ────────────────────────────────────────────────────────────────────────
// Zustand's `persist` middleware reads `localStorage` exactly once at
// store-construction time. To exercise the hydration codepath we have
// to seed `localStorage['nexvert-auth']` BEFORE the module loads
// (vi.resetModules + dynamic import), mirroring the harness already
// used by `sidebarStore.test.ts` and `themeStore.test.ts`.
//
// `vitest.config.ts` sets `clearMocks: true` + `restoreMocks: true`
// per-test, so we don't have to undo `vi.mock` calls — just resetModules
// between dynamic imports.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook } from '@testing-library/react';

const STORAGE_KEY = 'nexvert-auth';

beforeEach(() => {
  window.localStorage.clear();
  // Reset modules so each `await import(...)` rebuilds the store with a
  // fresh hydration cycle against whatever we seeded into localStorage.
  vi.resetModules();
});

afterEach(() => {
  window.localStorage.clear();
});

// ---------------------------------------------------------------------------
// 1. Factory defaults
// ---------------------------------------------------------------------------

describe('authStore — factory defaults', () => {
  it('starts with no user and isAuthenticated=false', async () => {
    const { useAuthStore } = await import('@/stores/authStore');
    const s = useAuthStore.getState();
    expect(s.user).toBeNull();
    expect(s.isAuthenticated).toBe(false);
  });

  it('starts with isLoading=true so the shell renders a skeleton until /api/me resolves', async () => {
    const { useAuthStore } = await import('@/stores/authStore');
    expect(useAuthStore.getState().isLoading).toBe(true);
  });

  it('starts with hasSyncAttempted=false so we know /api/me has not been called yet', async () => {
    const { useAuthStore } = await import('@/stores/authStore');
    expect(useAuthStore.getState().hasSyncAttempted).toBe(false);
  });

  it('exposes the documented action surface', async () => {
    const { useAuthStore } = await import('@/stores/authStore');
    const s = useAuthStore.getState();
    expect(typeof s.setUser).toBe('function');
    expect(typeof s.setLoading).toBe('function');
    expect(typeof s.setSyncAttempted).toBe('function');
    expect(typeof s.updateUser).toBe('function');
    expect(typeof s.logout).toBe('function');
  });
});

// ---------------------------------------------------------------------------
// 2. setUser
// ---------------------------------------------------------------------------

describe('authStore — setUser', () => {
  it('sets a user object and flips isAuthenticated to true', async () => {
    const { useAuthStore } = await import('@/stores/authStore');
    useAuthStore.getState().setUser({
      id: 'u-1',
      email: 'a@example.com',
      firstName: 'Ada',
      lastName: 'Lovelace',
      status: 'active',
    });
    const s = useAuthStore.getState();
    expect(s.user).toEqual({
      id: 'u-1',
      email: 'a@example.com',
      firstName: 'Ada',
      lastName: 'Lovelace',
      status: 'active',
    });
    expect(s.isAuthenticated).toBe(true);
  });

  it('passing null clears the user and flips isAuthenticated to false', async () => {
    const { useAuthStore } = await import('@/stores/authStore');
    useAuthStore.getState().setUser({ id: 'u-1', email: 'a@example.com', status: 'active' });
    expect(useAuthStore.getState().isAuthenticated).toBe(true);

    useAuthStore.getState().setUser(null);
    const s = useAuthStore.getState();
    expect(s.user).toBeNull();
    expect(s.isAuthenticated).toBe(false);
  });

  it('replaces the user object wholesale (not a merge — that is what updateUser is for)', async () => {
    const { useAuthStore } = await import('@/stores/authStore');
    useAuthStore.getState().setUser({
      id: 'u-1',
      email: 'first@example.com',
      firstName: 'First',
      lastName: 'Name',
      status: 'active',
    });
    // Second setUser omits firstName + lastName — must be dropped, not retained.
    useAuthStore.getState().setUser({
      id: 'u-2',
      email: 'second@example.com',
      status: 'pending',
    });
    const u = useAuthStore.getState().user;
    expect(u).toEqual({
      id: 'u-2',
      email: 'second@example.com',
      status: 'pending',
    });
    expect((u as { firstName?: string }).firstName).toBeUndefined();
    expect((u as { lastName?: string }).lastName).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// 3. setLoading
// ---------------------------------------------------------------------------

describe('authStore — setLoading', () => {
  it('toggles isLoading without touching unrelated state', async () => {
    const { useAuthStore } = await import('@/stores/authStore');
    useAuthStore.getState().setUser({ id: 'u-1', email: 'a@example.com', status: 'active' });
    useAuthStore.getState().setLoading(false);

    const s = useAuthStore.getState();
    expect(s.isLoading).toBe(false);
    expect(s.user?.id).toBe('u-1');
    expect(s.isAuthenticated).toBe(true);
  });

  it('can flip back to true (re-fetch in flight)', async () => {
    const { useAuthStore } = await import('@/stores/authStore');
    useAuthStore.getState().setLoading(false);
    expect(useAuthStore.getState().isLoading).toBe(false);
    useAuthStore.getState().setLoading(true);
    expect(useAuthStore.getState().isLoading).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 4. setSyncAttempted
// ---------------------------------------------------------------------------

describe('authStore — setSyncAttempted', () => {
  it('flips hasSyncAttempted to true after /api/me resolves (success or failure)', async () => {
    const { useAuthStore } = await import('@/stores/authStore');
    expect(useAuthStore.getState().hasSyncAttempted).toBe(false);
    useAuthStore.getState().setSyncAttempted(true);
    expect(useAuthStore.getState().hasSyncAttempted).toBe(true);
  });

  it('can be reset to false (manual re-sync trigger)', async () => {
    const { useAuthStore } = await import('@/stores/authStore');
    useAuthStore.getState().setSyncAttempted(true);
    useAuthStore.getState().setSyncAttempted(false);
    expect(useAuthStore.getState().hasSyncAttempted).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// 5. updateUser
// ---------------------------------------------------------------------------

describe('authStore — updateUser', () => {
  it('merges partial updates into the existing user', async () => {
    const { useAuthStore } = await import('@/stores/authStore');
    useAuthStore.getState().setUser({
      id: 'u-1',
      email: 'a@example.com',
      firstName: 'Ada',
      lastName: 'Lovelace',
      status: 'active',
    });
    useAuthStore.getState().updateUser({ firstName: 'Augusta', status: 'pending' });
    expect(useAuthStore.getState().user).toEqual({
      id: 'u-1',
      email: 'a@example.com',
      firstName: 'Augusta',
      lastName: 'Lovelace',
      status: 'pending',
    });
  });

  it('preserves unrelated fields when only one is updated', async () => {
    const { useAuthStore } = await import('@/stores/authStore');
    useAuthStore.getState().setUser({
      id: 'u-1',
      email: 'a@example.com',
      firstName: 'Ada',
      status: 'active',
    });
    useAuthStore.getState().updateUser({ lastName: 'King' });
    expect(useAuthStore.getState().user).toEqual({
      id: 'u-1',
      email: 'a@example.com',
      firstName: 'Ada',
      lastName: 'King',
      status: 'active',
    });
  });

  it('is a no-op when user is null (no ghost-user revival after logout)', async () => {
    const { useAuthStore } = await import('@/stores/authStore');
    // Pre-condition: no user.
    expect(useAuthStore.getState().user).toBeNull();
    useAuthStore.getState().updateUser({ firstName: 'Ghost' });
    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// 6. logout
// ---------------------------------------------------------------------------

describe('authStore — logout', () => {
  it('clears the user, flips isAuthenticated false, and snaps isLoading to false', async () => {
    const { useAuthStore } = await import('@/stores/authStore');
    useAuthStore.getState().setUser({ id: 'u-1', email: 'a@example.com', status: 'active' });
    useAuthStore.getState().setLoading(true);
    useAuthStore.getState().setSyncAttempted(true);

    useAuthStore.getState().logout();

    const s = useAuthStore.getState();
    expect(s.user).toBeNull();
    expect(s.isAuthenticated).toBe(false);
    // The contract is `isLoading: false` after logout — not the factory `true`.
    // App.tsx + ProtectedRoute use this to decide "redirect to sign-in" vs
    // "render skeleton". A `true` here would loop the user back into the
    // skeleton state after they explicitly logged out.
    expect(s.isLoading).toBe(false);
    expect(s.hasSyncAttempted).toBe(false);
  });

  it('is safe to call twice in a row (idempotent)', async () => {
    const { useAuthStore } = await import('@/stores/authStore');
    useAuthStore.getState().setUser({ id: 'u-1', email: 'a@example.com', status: 'active' });
    useAuthStore.getState().logout();
    expect(() => useAuthStore.getState().logout()).not.toThrow();
    const s = useAuthStore.getState();
    expect(s.user).toBeNull();
    expect(s.isAuthenticated).toBe(false);
    expect(s.isLoading).toBe(false);
    expect(s.hasSyncAttempted).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// 7. Persistence write — partialize narrows the payload
// ---------------------------------------------------------------------------

describe('authStore — persistence write', () => {
  it('persists only { id, email, status } from the user object', async () => {
    const { useAuthStore } = await import('@/stores/authStore');
    useAuthStore.getState().setUser({
      id: 'u-1',
      email: 'a@example.com',
      firstName: 'Ada',
      lastName: 'Lovelace',
      status: 'active',
    });

    const raw = window.localStorage.getItem(STORAGE_KEY);
    expect(raw).not.toBeNull();
    const parsed = JSON.parse(raw!);
    expect(parsed.state.user).toEqual({
      id: 'u-1',
      email: 'a@example.com',
      status: 'active',
    });
    // firstName / lastName MUST NOT leak — they came from Clerk, not the DB.
    expect(parsed.state.user.firstName).toBeUndefined();
    expect(parsed.state.user.lastName).toBeUndefined();
  });

  it('carries the version envelope so future schema bumps can migrate cleanly', async () => {
    const { useAuthStore } = await import('@/stores/authStore');
    useAuthStore.getState().setUser({ id: 'u-1', email: 'a@example.com', status: 'active' });
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY)!);
    expect(parsed.version).toBe(1);
  });

  it('does NOT persist the action functions, isAuthenticated, isLoading, or hasSyncAttempted', async () => {
    const { useAuthStore } = await import('@/stores/authStore');
    useAuthStore.getState().setUser({ id: 'u-1', email: 'a@example.com', status: 'active' });
    useAuthStore.getState().setLoading(false);
    useAuthStore.getState().setSyncAttempted(true);

    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY)!);
    const persistedKeys = Object.keys(parsed.state);
    // The partialize contract: only `user` is written.
    expect(persistedKeys).toEqual(['user']);
    expect(parsed.state.setUser).toBeUndefined();
    expect(parsed.state.logout).toBeUndefined();
    expect(parsed.state.isAuthenticated).toBeUndefined();
    expect(parsed.state.isLoading).toBeUndefined();
    expect(parsed.state.hasSyncAttempted).toBeUndefined();
  });

  it('writes user: null when logout fires', async () => {
    const { useAuthStore } = await import('@/stores/authStore');
    useAuthStore.getState().setUser({ id: 'u-1', email: 'a@example.com', status: 'active' });
    useAuthStore.getState().logout();
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY)!);
    expect(parsed.state.user).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// 8. Persistence hydrate — what survives a reload
// ---------------------------------------------------------------------------

describe('authStore — persistence hydrate', () => {
  it('rehydrates the user object from a valid persisted payload', async () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        state: { user: { id: 'u-persisted', email: 'persisted@example.com', status: 'active' } },
        version: 1,
      }),
    );
    vi.resetModules();
    const { useAuthStore } = await import('@/stores/authStore');
    expect(useAuthStore.getState().user).toEqual({
      id: 'u-persisted',
      email: 'persisted@example.com',
      status: 'active',
    });
  });

  it('does NOT re-derive isAuthenticated from the persisted user (server confirmation required)', async () => {
    // The persisted payload carries a user, but the in-memory factory
    // default for `isAuthenticated` is `false`. The contract is: the UI
    // does not consider the session "authenticated" until /api/me confirms
    // — otherwise a revoked session could keep the user signed in for one
    // request after a server-side ban (reuse-map risk #7).
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        state: { user: { id: 'u-persisted', email: 'a@example.com', status: 'active' } },
        version: 1,
      }),
    );
    vi.resetModules();
    const { useAuthStore } = await import('@/stores/authStore');
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });

  it('keeps isLoading=true after hydration so the shell still waits for /api/me', async () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        state: { user: { id: 'u-persisted', email: 'a@example.com', status: 'active' } },
        version: 1,
      }),
    );
    vi.resetModules();
    const { useAuthStore } = await import('@/stores/authStore');
    expect(useAuthStore.getState().isLoading).toBe(true);
  });

  it('hydrates with user=null when no persisted payload exists', async () => {
    // localStorage was cleared in beforeEach; no seeding here.
    const { useAuthStore } = await import('@/stores/authStore');
    expect(useAuthStore.getState().user).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// 9. useIsSuspended selector hook
// ---------------------------------------------------------------------------

describe('authStore — useIsSuspended', () => {
  it('returns false when there is no user (anonymous shell)', async () => {
    const { useIsSuspended } = await import('@/stores/authStore');
    const { result } = renderHook(() => useIsSuspended());
    expect(result.current).toBe(false);
  });

  it('returns true when the user status is "suspended"', async () => {
    const { useAuthStore, useIsSuspended } = await import('@/stores/authStore');
    useAuthStore.getState().setUser({ id: 'u-1', email: 'a@example.com', status: 'suspended' });
    const { result } = renderHook(() => useIsSuspended());
    expect(result.current).toBe(true);
  });

  it('returns true when the user status is "banned"', async () => {
    const { useAuthStore, useIsSuspended } = await import('@/stores/authStore');
    useAuthStore.getState().setUser({ id: 'u-1', email: 'a@example.com', status: 'banned' });
    const { result } = renderHook(() => useIsSuspended());
    expect(result.current).toBe(true);
  });

  it('returns false for the active / pending / inactive statuses', async () => {
    const { useAuthStore, useIsSuspended } = await import('@/stores/authStore');
    for (const status of ['active', 'pending', 'inactive'] as const) {
      useAuthStore.getState().setUser({ id: 'u-1', email: 'a@example.com', status });
      const { result, unmount } = renderHook(() => useIsSuspended());
      expect(result.current).toBe(false);
      unmount();
    }
  });

  it('returns false when user exists but status is undefined (graceful fallthrough)', async () => {
    const { useAuthStore, useIsSuspended } = await import('@/stores/authStore');
    // `status` is optional in the User type; the helper must not throw.
    useAuthStore.getState().setUser({ id: 'u-1', email: 'a@example.com' });
    const { result } = renderHook(() => useIsSuspended());
    expect(result.current).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// 10. useIsUserActive selector hook
// ---------------------------------------------------------------------------

describe('authStore — useIsUserActive', () => {
  it('returns false when there is no user (anonymous shell)', async () => {
    const { useIsUserActive } = await import('@/stores/authStore');
    const { result } = renderHook(() => useIsUserActive());
    expect(result.current).toBe(false);
  });

  it('returns true only when status is exactly "active"', async () => {
    const { useAuthStore, useIsUserActive } = await import('@/stores/authStore');
    useAuthStore.getState().setUser({ id: 'u-1', email: 'a@example.com', status: 'active' });
    const { result } = renderHook(() => useIsUserActive());
    expect(result.current).toBe(true);
  });

  it('returns false for every non-active status', async () => {
    const { useAuthStore, useIsUserActive } = await import('@/stores/authStore');
    for (const status of ['inactive', 'pending', 'suspended', 'banned'] as const) {
      useAuthStore.getState().setUser({ id: 'u-1', email: 'a@example.com', status });
      const { result, unmount } = renderHook(() => useIsUserActive());
      expect(result.current).toBe(false);
      unmount();
    }
  });

  it('returns false when user exists but status is undefined', async () => {
    const { useAuthStore, useIsUserActive } = await import('@/stores/authStore');
    useAuthStore.getState().setUser({ id: 'u-1', email: 'a@example.com' });
    const { result } = renderHook(() => useIsUserActive());
    expect(result.current).toBe(false);
  });
});
