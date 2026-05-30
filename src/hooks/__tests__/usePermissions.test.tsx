// Unit tests for `usePermissions` — the RBAC hook every `<PermissionGuard>`
// in the portal reads through (T-416 portal-slice extension; T-33 hook;
// PRD-33 §4 + §9.1).
//
// Why this file matters
// ---------------------
// `usePermissions` sits in front of every gated surface in the portal:
//   - `<PermissionGuard permission="…">` consults it via hasPermission()
//   - `<AdminGuard>` consults it via isSuperAdmin / hasSystemRole
//   - The header, sidebar, and account menu all read isSuperAdmin to show
//     the admin-only entry points
//   - Every signed-in surface depends on the side-effect that mirrors
//     `/api/me`'s user object back into `authStore` so the rest of the
//     SPA can read identity synchronously from the store rather than
//     re-fetching.
//
// A regression in any of:
//   1. the enabled-gate (anonymous network fire),
//   2. the staleTime / retry policy (loop-on-401),
//   3. the super_admin bypass (privilege-escalation OR privilege-loss),
//   4. the store-mirror side-effect (stale identity outliving sign-in),
// would land as either a silent privacy/security incident OR a stuck-spinner
// UX bug — neither of which a TypeScript or backend integration test would
// catch. Pinning the resolution + retry contracts at the unit-test level is
// the cheapest defence.
//
// Pattern reused from useFlag.test.tsx
// ------------------------------------
// Same canonical TanStack-Query-hook test scaffold introduced in iteration
// #39 (2026-05-28 13:43): module-boundary `vi.mock('@/hooks/useAuth')`,
// `vi.spyOn(api, 'get')`, fresh QueryClient per renderHook with
// `retry: false` + `retryDelay: 0` + `gcTime: 0` + `staleTime: 0` (the
// hook's OWN retry callback is what we verify; the client default is
// overridden but the delay still collapses).
//
// Where this file diverges from useFlag.test.tsx
// ----------------------------------------------
// `usePermissions` ALSO carries a side-effect that mirrors the server-side
// user into `authStore` (via `setUser`/`setSyncAttempted`). useFlag has no
// such cross-cutting effect. Rather than mock the store at the module
// boundary (which would obscure the contract from readers), we use the
// REAL store and reset it to factory defaults in `beforeEach`. Assertions
// then read `useAuthStore.getState()` directly after the effect runs — same
// pattern as authStore.test.ts but consumed from the hook side instead of
// driving the store actions directly. This keeps the side-effect
// observable to the reader without leaking test plumbing into the SUT.
//
// What is intentionally NOT tested here
// -------------------------------------
//   - The 5-min `staleTime` window. The hook's call-count contract (one
//     /api/me per provider tree) is asserted via TanStack Query's de-dup
//     behaviour, not via wall-clock advances.
//   - `gcTime` of 10 min. Pure cache-eviction policy; consumers never
//     observe it.
//   - The 401 `session.expired` emit. That belongs to `api.ts` and is
//     already covered by api.test.ts + clerk-errors.test.ts. The HOOK
//     contract here is "ApiError surfaces and hasSyncAttempted flips".
//   - Concurrent `<PermissionGuard>` reads racing with sign-out — the
//     queryClient.clear() in useAuth.logout() handles the cache eviction
//     and is verified by useAuth coverage (not yet shipped) + the
//     authStore.test.ts logout-idempotency spec.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

// IMPORTANT: vi.mock hoists above imports. The mock for `@/hooks/useAuth`
// must be declared BEFORE the `usePermissions` import so that the hoisted
// factory is resolved before usePermissions' `import { useAuth } from
// '@/hooks/useAuth'` is bound.
vi.mock('@/hooks/useAuth', () => ({
  useAuth: vi.fn(),
}));

import { usePermissions, ME_QUERY_KEY } from '@/hooks/usePermissions';
import type { MeResponse } from '@/hooks/usePermissions';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { useAuthStore } from '@/stores/authStore';
import { PERMISSIONS } from '@/lib/permissions';

// ----- Shared mocks --------------------------------------------------------

const useAuthMock = vi.mocked(useAuth);

/**
 * Build a fully-typed `useAuth()` return value with sensible defaults so
 * each test only specifies the fields it actually exercises.
 */
function authStub(overrides: Partial<ReturnType<typeof useAuth>> = {}): ReturnType<typeof useAuth> {
  return {
    user: null,
    isAuthenticated: false,
    isLoading: false,
    hasSyncAttempted: false,
    clerkUser: null,
    clerkLoaded: true,
    getAuthToken: vi.fn(async () => null),
    logout: vi.fn(async () => undefined),
    ...overrides,
  } as ReturnType<typeof useAuth>;
}

/**
 * Build a fresh `QueryClient` per test. Same shape as the useFlag.test.tsx
 * pattern: client-level retry/retryDelay collapsed so the hook's OWN retry
 * callback is what we verify, not the client default.
 */
function makeClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        retryDelay: 0,
        gcTime: 0,
        staleTime: 0,
      },
    },
  });
}

function makeWrapper(client: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

// ----- api.get spy ---------------------------------------------------------

let apiGetSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  apiGetSpy = vi.spyOn(api, 'get');
  // Reset the authStore to factory defaults so the mirror-side-effect from
  // a previous test never leaks into the next. The store is a singleton
  // across the test worker, so explicit reset is the safest pattern.
  useAuthStore.setState({
    user: null,
    isAuthenticated: false,
    isLoading: true,
    hasSyncAttempted: false,
  });
  // Clear any persisted blob written by the previous test's mirror effect.
  localStorage.clear();
});

afterEach(() => {
  apiGetSpy.mockRestore();
  useAuthMock.mockReset();
});

// ----- ME_QUERY_KEY pinning -----------------------------------------------

describe('ME_QUERY_KEY', () => {
  it('is the tuple ["me"]', () => {
    // The cache-key SHAPE is part of the hook's public contract — anything
    // that calls `queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY })`
    // (e.g. on /api/me/profile updates) must agree on this exact array
    // shape. Pin it explicitly.
    expect(ME_QUERY_KEY).toEqual(['me']);
  });
});

// ----- disabled-query branches --------------------------------------------

describe('usePermissions() — disabled-query branches (no network call)', () => {
  it('does not call api.get when clerkLoaded is false', () => {
    useAuthMock.mockReturnValue(authStub({ clerkLoaded: false, isAuthenticated: true }));

    const wrapper = makeWrapper(makeClient());
    const { result } = renderHook(() => usePermissions(), { wrapper });

    // `enabled: clerkLoaded && isAuthenticated` short-circuits — query
    // never fires. Consumers must see safe defaults so PermissionGuard
    // closes its gate by default during Clerk init.
    expect(apiGetSpy).not.toHaveBeenCalled();
    expect(result.current.permissions).toEqual([]);
    expect(result.current.roles).toEqual([]);
    expect(result.current.isSuperAdmin).toBe(false);
    expect(result.current.hasSystemRole).toBe(false);
    expect(result.current.isError).toBe(false);
    // Effect must NOT have fired either — hasSyncAttempted stays false so
    // App-shell skeleton can keep waiting for the real /api/me.
    expect(useAuthStore.getState().hasSyncAttempted).toBe(false);
  });

  it('does not call api.get when isAuthenticated is false (anonymous user)', () => {
    useAuthMock.mockReturnValue(authStub({ clerkLoaded: true, isAuthenticated: false }));

    const wrapper = makeWrapper(makeClient());
    const { result } = renderHook(() => usePermissions(), { wrapper });

    // Anonymous users skip /api/me entirely — anonymous tools (PERMISSIONS
    // bypass in the runner gate) don't need it, and signed-out chrome
    // (header sign-in CTA) renders from the public defaults branch.
    expect(apiGetSpy).not.toHaveBeenCalled();
    expect(result.current.permissions).toEqual([]);
    expect(result.current.roles).toEqual([]);
    expect(result.current.isSuperAdmin).toBe(false);
    // Effect must NOT have fired — hasSyncAttempted stays false.
    expect(useAuthStore.getState().hasSyncAttempted).toBe(false);
    expect(useAuthStore.getState().user).toBeNull();
  });
});

// ----- authenticated success path -----------------------------------------

describe('usePermissions() — authenticated success path', () => {
  function buildOkResponse(overrides: Partial<MeResponse> = {}): MeResponse {
    return {
      success: true,
      user: { id: 'u_123', email: 'a@b.test', firstName: 'Ada', lastName: 'Lovelace' },
      roles: [],
      permissions: [],
      isSuperAdmin: false,
      ...overrides,
    };
  }

  it('issues GET /api/me with the bearer token and exposes the contract fields', async () => {
    const getToken = vi.fn(async () => 'tok_abc');
    useAuthMock.mockReturnValue(
      authStub({ clerkLoaded: true, isAuthenticated: true, getAuthToken: getToken }),
    );

    apiGetSpy.mockResolvedValueOnce(
      buildOkResponse({
        permissions: [PERMISSIONS.TOOLS_RUN, PERMISSIONS.USERS_VIEW],
        roles: ['admin'],
        isSuperAdmin: false,
      }),
    );

    const wrapper = makeWrapper(makeClient());
    const { result } = renderHook(() => usePermissions(), { wrapper });

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(apiGetSpy).toHaveBeenCalledTimes(1);
    // Path + token surface — the T-21 /api/me FE contract.
    expect(apiGetSpy).toHaveBeenCalledWith('/api/me', { token: 'tok_abc' });
    expect(result.current.permissions).toEqual([PERMISSIONS.TOOLS_RUN, PERMISSIONS.USERS_VIEW]);
    expect(result.current.roles).toEqual(['admin']);
    expect(result.current.isSuperAdmin).toBe(false);
    expect(result.current.isError).toBe(false);
  });

  it('mirrors the server-side user back into authStore via the useEffect side-channel', async () => {
    useAuthMock.mockReturnValue(
      authStub({
        clerkLoaded: true,
        isAuthenticated: true,
        getAuthToken: vi.fn(async () => 'tok_abc'),
      }),
    );

    apiGetSpy.mockResolvedValueOnce(
      buildOkResponse({
        user: { id: 'u_777', email: 'grace@hopper.test', firstName: 'Grace', lastName: 'Hopper' },
      }),
    );

    const wrapper = makeWrapper(makeClient());
    const { result } = renderHook(() => usePermissions(), { wrapper });

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    // The cross-cutting effect — without this the rest of the SPA cannot
    // synchronously read identity from `useAuthStore` and would race
    // against /api/me on every render.
    const stored = useAuthStore.getState();
    expect(stored.user).toEqual({
      id: 'u_777',
      email: 'grace@hopper.test',
      firstName: 'Grace',
      lastName: 'Hopper',
    });
    expect(stored.isAuthenticated).toBe(true);
    expect(stored.hasSyncAttempted).toBe(true);
  });

  it('mirrors a user without firstName/lastName (Clerk webhook minimal-payload case)', async () => {
    useAuthMock.mockReturnValue(
      authStub({
        clerkLoaded: true,
        isAuthenticated: true,
        getAuthToken: vi.fn(async () => 'tok_abc'),
      }),
    );

    // /api/me may return only id + email when Clerk webhook just provisioned
    // and the user hasn't filled out their profile. The mirror must NOT
    // synthesize defaults — undefined name fields must surface as undefined.
    apiGetSpy.mockResolvedValueOnce(
      buildOkResponse({
        user: { id: 'u_minimal', email: 'noname@test' },
      }),
    );

    const wrapper = makeWrapper(makeClient());
    const { result } = renderHook(() => usePermissions(), { wrapper });

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    const stored = useAuthStore.getState().user;
    expect(stored).toEqual({
      id: 'u_minimal',
      email: 'noname@test',
      firstName: undefined,
      lastName: undefined,
    });
  });
});

// ----- null-token branch (queryFn throws) ---------------------------------

describe('usePermissions() — null token branch', () => {
  it('throws ApiError(401) inside queryFn when getAuthToken returns null (does NOT retry)', async () => {
    // Diverges from useFlag's null-token path (which catches and returns
    // empty). usePermissions THROWS so the App-shell's "please reload"
    // CTA can surface — the user is signed-in per Clerk but the token
    // grab failed, which usually means a Clerk session refresh is in
    // flight; surfacing the error prevents PermissionGuard from showing
    // gated UI on a non-authoritative empty-permissions response.
    const getToken = vi.fn(async () => null);
    useAuthMock.mockReturnValue(
      authStub({ clerkLoaded: true, isAuthenticated: true, getAuthToken: getToken }),
    );

    const wrapper = makeWrapper(makeClient());
    const { result } = renderHook(() => usePermissions(), { wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(getToken).toHaveBeenCalled();
    // api.get must NOT have been called — the throw is synchronous on
    // null token. Pin so a future "retry-on-null-token" refactor that
    // would loop the Clerk session refresh fails here.
    expect(apiGetSpy).not.toHaveBeenCalled();
    // The thrown ApiError carries status 401, so the no-retry policy
    // means the queryFn was invoked exactly once (the initial call) and
    // no retry was attempted.
    expect(result.current.error?.status).toBe(401);
    expect(result.current.error?.code).toBe('UNAUTHORIZED');
    // Effect must STILL mark sync as attempted so the App-shell stops
    // showing the indefinite skeleton.
    expect(useAuthStore.getState().hasSyncAttempted).toBe(true);
  });
});

// ----- error and degraded paths -------------------------------------------

describe('usePermissions() — error and degraded paths', () => {
  it('does NOT retry on 401 (auth issue — surface immediately, do not loop)', async () => {
    useAuthMock.mockReturnValue(
      authStub({
        clerkLoaded: true,
        isAuthenticated: true,
        getAuthToken: vi.fn(async () => 'tok_abc'),
      }),
    );
    apiGetSpy.mockRejectedValue(new ApiError(401, 'UNAUTHORIZED', 'Token rejected'));

    const wrapper = makeWrapper(makeClient());
    const { result } = renderHook(() => usePermissions(), { wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));

    // 401 means the Clerk webhook hasn't provisioned yet OR the session
    // is stale. Retrying loops the same failure. Pin EXACTLY ONE call.
    expect(apiGetSpy).toHaveBeenCalledTimes(1);
    // Defaults still surface so PermissionGuard can safely close every gate.
    expect(result.current.permissions).toEqual([]);
    expect(result.current.roles).toEqual([]);
    expect(result.current.isSuperAdmin).toBe(false);
  });

  it('does NOT retry on 403 (forbidden — same posture as 401)', async () => {
    useAuthMock.mockReturnValue(
      authStub({
        clerkLoaded: true,
        isAuthenticated: true,
        getAuthToken: vi.fn(async () => 'tok_abc'),
      }),
    );
    apiGetSpy.mockRejectedValue(new ApiError(403, 'FORBIDDEN', 'Disallowed'));

    const wrapper = makeWrapper(makeClient());
    const { result } = renderHook(() => usePermissions(), { wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(apiGetSpy).toHaveBeenCalledTimes(1);
  });

  it('retries exactly once on 500 (failureCount<1 → one retry, two total calls)', async () => {
    useAuthMock.mockReturnValue(
      authStub({
        clerkLoaded: true,
        isAuthenticated: true,
        getAuthToken: vi.fn(async () => 'tok_abc'),
      }),
    );
    apiGetSpy.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'oops'));

    const wrapper = makeWrapper(makeClient());
    const { result } = renderHook(() => usePermissions(), { wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));

    // `failureCount < 1` allows ONE retry: initial call (failureCount=0)
    // + retry (failureCount=1, callback returns false). Total: 2.
    // This is the canonical default for non-auth errors per the comment
    // in api.ts AUDIT block (per-hook opt-outs).
    expect(apiGetSpy).toHaveBeenCalledTimes(2);
  });

  it('retries exactly once on 404 (not a 401/403, so retry rule applies)', async () => {
    // Unlike useFlag, usePermissions does NOT treat 404 as "empty envelope" —
    // /api/me 404 is a real server-side bug (route missing), not a
    // "no flags published" case. The hook treats it like any other
    // non-auth failure: retry once, then surface the error so the
    // operator can see the broken backend.
    useAuthMock.mockReturnValue(
      authStub({
        clerkLoaded: true,
        isAuthenticated: true,
        getAuthToken: vi.fn(async () => 'tok_abc'),
      }),
    );
    apiGetSpy.mockRejectedValue(new ApiError(404, 'NOT_FOUND', 'route missing'));

    const wrapper = makeWrapper(makeClient());
    const { result } = renderHook(() => usePermissions(), { wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(apiGetSpy).toHaveBeenCalledTimes(2);
  });

  it('flips hasSyncAttempted=true on terminal error so the App-shell unfreezes', async () => {
    useAuthMock.mockReturnValue(
      authStub({
        clerkLoaded: true,
        isAuthenticated: true,
        getAuthToken: vi.fn(async () => 'tok_abc'),
      }),
    );
    apiGetSpy.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'oops'));

    const wrapper = makeWrapper(makeClient());
    const { result } = renderHook(() => usePermissions(), { wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));

    // The effect's error branch fires AFTER the query enters error state.
    // Without this flag the App-shell's skeleton never resolves to the
    // "we tried, here's an error CTA" surface.
    expect(useAuthStore.getState().hasSyncAttempted).toBe(true);
    // CRITICAL: setUser must NOT have been called on the error path. A
    // regression that mirrors null or an empty object into the store
    // would clobber a previously-good user — defensive.
    expect(useAuthStore.getState().user).toBeNull();
  });
});

// ----- shape during loading ------------------------------------------------

describe('usePermissions() — shape during initial loading', () => {
  it('returns safe defaults while the query is in flight', () => {
    useAuthMock.mockReturnValue(
      authStub({
        clerkLoaded: true,
        isAuthenticated: true,
        getAuthToken: vi.fn(async () => 'tok_abc'),
      }),
    );
    // Pending forever — never resolves.
    apiGetSpy.mockImplementation(() => new Promise(() => {}));

    const wrapper = makeWrapper(makeClient());
    const { result } = renderHook(() => usePermissions(), { wrapper });

    // Mid-fetch: query.data is undefined, so all derived fields fall back
    // to the closed-gate defaults. This is what lets PermissionGuard
    // render its skeleton fallback safely without flashing gated UI.
    expect(result.current.isLoading).toBe(true);
    expect(result.current.permissions).toEqual([]);
    expect(result.current.roles).toEqual([]);
    expect(result.current.isSuperAdmin).toBe(false);
    expect(result.current.hasSystemRole).toBe(false);
    // hasPermission must return false during loading (closed-by-default).
    expect(result.current.hasPermission(PERMISSIONS.TOOLS_RUN)).toBe(false);
  });
});

// ----- super_admin bypass --------------------------------------------------

describe('usePermissions() — isSuperAdmin bypass', () => {
  function renderAsSuperAdmin(roles: string[] = ['super_admin']) {
    useAuthMock.mockReturnValue(
      authStub({
        clerkLoaded: true,
        isAuthenticated: true,
        getAuthToken: vi.fn(async () => 'tok_abc'),
      }),
    );
    apiGetSpy.mockResolvedValueOnce({
      success: true,
      user: { id: 'u_root', email: 'root@nexvert.test' },
      roles,
      permissions: [],
      isSuperAdmin: true,
    } satisfies MeResponse);
    const wrapper = makeWrapper(makeClient());
    return renderHook(() => usePermissions(), { wrapper });
  }

  it('hasPermission returns true for ANY key when isSuperAdmin is true (even keys NOT in the response permissions[])', async () => {
    const { result } = renderAsSuperAdmin();
    await waitFor(() => expect(result.current.isSuperAdmin).toBe(true));

    // The response permissions[] is empty — pure super-admin bypass.
    // Every key (real or invented) must resolve to true.
    expect(result.current.hasPermission(PERMISSIONS.TOOLS_MANAGE)).toBe(true);
    expect(result.current.hasPermission(PERMISSIONS.USERS_IMPERSONATE)).toBe(true);
    // Even a key that isn't in the catalog at all.
    expect(result.current.hasPermission('made.up.key')).toBe(true);
  });

  it('hasAnyPermission returns true on an EMPTY array when isSuperAdmin is true (vacuous bypass)', async () => {
    const { result } = renderAsSuperAdmin();
    await waitFor(() => expect(result.current.isSuperAdmin).toBe(true));

    // For a regular user, hasAnyPermission([]) is `[].some(...)` → false.
    // For super_admin the bypass returns true BEFORE the .some call,
    // which is the intended behaviour — a guard with zero required
    // permissions is "any user can pass", and super-admin trivially
    // satisfies any guard. Pin so a refactor doesn't accidentally
    // tighten this.
    expect(result.current.hasAnyPermission([])).toBe(true);
    expect(result.current.hasAnyPermission([PERMISSIONS.TOOLS_MANAGE])).toBe(true);
  });

  it('hasAllPermissions returns true even when no keys are in permissions[] (super-admin bypass)', async () => {
    const { result } = renderAsSuperAdmin();
    await waitFor(() => expect(result.current.isSuperAdmin).toBe(true));

    // permissions[] is empty in the mock; for a non-super-admin this
    // would be true only on hasAllPermissions([]) (JS quirk: [].every →
    // true). With super-admin every input passes — pin the bypass.
    expect(
      result.current.hasAllPermissions([PERMISSIONS.TOOLS_MANAGE, PERMISSIONS.USERS_MANAGE]),
    ).toBe(true);
  });

  it('hasRole returns true for ANY role when isSuperAdmin is true (even roles NOT in roles[])', async () => {
    const { result } = renderAsSuperAdmin(['super_admin']);
    await waitFor(() => expect(result.current.isSuperAdmin).toBe(true));

    expect(result.current.hasRole('moderator')).toBe(true);
    expect(result.current.hasRole('made-up-role')).toBe(true);
  });
});

// ----- non-super-admin permission resolution ------------------------------

describe('usePermissions() — non-super-admin permission resolution', () => {
  async function renderWithGrants(permissions: string[], roles: string[] = []) {
    useAuthMock.mockReturnValue(
      authStub({
        clerkLoaded: true,
        isAuthenticated: true,
        getAuthToken: vi.fn(async () => 'tok_abc'),
      }),
    );
    apiGetSpy.mockResolvedValueOnce({
      success: true,
      user: { id: 'u_member', email: 'member@nexvert.test' },
      roles,
      permissions,
      isSuperAdmin: false,
    } satisfies MeResponse);
    const wrapper = makeWrapper(makeClient());
    const handle = renderHook(() => usePermissions(), { wrapper });
    await waitFor(() => expect(handle.result.current.isLoading).toBe(false));
    return handle.result;
  }

  it('hasPermission returns true for granted key, false for non-granted key', async () => {
    const result = await renderWithGrants([PERMISSIONS.TOOLS_RUN]);
    expect(result.current.hasPermission(PERMISSIONS.TOOLS_RUN)).toBe(true);
    expect(result.current.hasPermission(PERMISSIONS.TOOLS_MANAGE)).toBe(false);
  });

  it('hasAnyPermission returns true when at least one key matches, false otherwise', async () => {
    const result = await renderWithGrants([PERMISSIONS.TOOLS_RUN]);
    expect(
      result.current.hasAnyPermission([PERMISSIONS.TOOLS_RUN, PERMISSIONS.TOOLS_MANAGE]),
    ).toBe(true);
    expect(
      result.current.hasAnyPermission([PERMISSIONS.TOOLS_MANAGE, PERMISSIONS.USERS_MANAGE]),
    ).toBe(false);
  });

  it('hasAnyPermission([]) returns false for a non-super-admin (Array.some on empty)', async () => {
    // Documenting the asymmetry with super-admin: for a regular user, an
    // empty array is a malformed call (no required permissions) — JS
    // `[].some(…)` returns false, so the gate effectively closes.
    // Pinned so a refactor that special-cases the empty-array branch
    // surfaces here.
    const result = await renderWithGrants([PERMISSIONS.TOOLS_RUN]);
    expect(result.current.hasAnyPermission([])).toBe(false);
  });

  it('hasAllPermissions returns true only when every key is granted', async () => {
    const result = await renderWithGrants([PERMISSIONS.TOOLS_RUN, PERMISSIONS.USERS_VIEW]);
    expect(
      result.current.hasAllPermissions([PERMISSIONS.TOOLS_RUN, PERMISSIONS.USERS_VIEW]),
    ).toBe(true);
    expect(
      result.current.hasAllPermissions([PERMISSIONS.TOOLS_RUN, PERMISSIONS.TOOLS_MANAGE]),
    ).toBe(false);
  });

  it('hasAllPermissions([]) returns true for a non-super-admin (Array.every on empty — JS quirk)', async () => {
    // Documented JS quirk: `[].every(…)` returns true vacuously. This is
    // intentional — a guard requiring "all of zero permissions" is open
    // by definition. Pin so refactors that "fix" the quirk surface here.
    const result = await renderWithGrants([PERMISSIONS.TOOLS_RUN]);
    expect(result.current.hasAllPermissions([])).toBe(true);
  });

  it('hasRole returns true for granted role, false otherwise', async () => {
    const result = await renderWithGrants([], ['support']);
    expect(result.current.hasRole('support')).toBe(true);
    expect(result.current.hasRole('admin')).toBe(false);
  });
});

// ----- hasSystemRole derivation -------------------------------------------

describe('usePermissions() — hasSystemRole derivation', () => {
  async function renderWithRoles(roles: string[], isSuperAdmin: boolean) {
    useAuthMock.mockReturnValue(
      authStub({
        clerkLoaded: true,
        isAuthenticated: true,
        getAuthToken: vi.fn(async () => 'tok_abc'),
      }),
    );
    apiGetSpy.mockResolvedValueOnce({
      success: true,
      user: { id: 'u_role', email: 'role@nexvert.test' },
      roles,
      permissions: [],
      isSuperAdmin,
    } satisfies MeResponse);
    const wrapper = makeWrapper(makeClient());
    const handle = renderHook(() => usePermissions(), { wrapper });
    await waitFor(() => expect(handle.result.current.isLoading).toBe(false));
    return handle.result;
  }

  it('returns false when roles[] is empty (regardless of isSuperAdmin)', async () => {
    // Edge case pinned: the derivation is
    //   roles.length > 0 && (isSuperAdmin || roles.some(...))
    // The length-guard short-circuits before the isSuperAdmin check, so
    // an "isSuperAdmin: true with empty roles[]" payload (malformed but
    // structurally possible) DOES NOT register as a system role.
    // Document this quirk so a future "fix" surfaces consciously.
    const a = await renderWithRoles([], false);
    expect(a.current.hasSystemRole).toBe(false);

    const b = await renderWithRoles([], true);
    expect(b.current.hasSystemRole).toBe(false);
  });

  it('returns false for non-system roles when isSuperAdmin is false', async () => {
    const result = await renderWithRoles(['support'], false);
    expect(result.current.hasSystemRole).toBe(false);
  });

  it('returns true for roles[] containing "admin"', async () => {
    const result = await renderWithRoles(['admin'], false);
    expect(result.current.hasSystemRole).toBe(true);
  });

  it('returns true for roles[] containing "super_admin"', async () => {
    const result = await renderWithRoles(['super_admin'], false);
    expect(result.current.hasSystemRole).toBe(true);
  });

  it('returns true when isSuperAdmin=true AND roles[] is non-empty (even if no system-role string is present)', async () => {
    // Edge case: a super_admin whose roles[] reads ['support'] (e.g. a
    // bug in the seed or an unusual provisioning). The non-empty roles
    // length-guard passes, and isSuperAdmin satisfies the inner OR.
    const result = await renderWithRoles(['support'], true);
    expect(result.current.hasSystemRole).toBe(true);
  });
});

// ----- bulk-query dedup ----------------------------------------------------

describe('usePermissions() — bulk-query dedup', () => {
  it('issues at most one /api/me request when multiple usePermissions callers mount in the same tree', async () => {
    useAuthMock.mockReturnValue(
      authStub({
        clerkLoaded: true,
        isAuthenticated: true,
        getAuthToken: vi.fn(async () => 'tok_abc'),
      }),
    );
    apiGetSpy.mockResolvedValueOnce({
      success: true,
      user: { id: 'u_dedup', email: 'dedup@nexvert.test' },
      roles: [],
      permissions: [PERMISSIONS.TOOLS_RUN],
      isSuperAdmin: false,
    } satisfies MeResponse);

    const wrapper = makeWrapper(makeClient());

    // Three consumers share the ME_QUERY_KEY cache entry — TanStack
    // Query dedupes by key. This is the property that lets every
    // <PermissionGuard> in a page (header + sidebar + body + 5 buttons)
    // resolve from ONE /api/me, not N.
    const { result } = renderHook(
      () => {
        const a = usePermissions();
        const b = usePermissions();
        const c = usePermissions();
        return { a, b, c };
      },
      { wrapper },
    );

    await waitFor(() => expect(result.current.a.isLoading).toBe(false));

    expect(apiGetSpy).toHaveBeenCalledTimes(1);
    expect(result.current.a.permissions).toEqual([PERMISSIONS.TOOLS_RUN]);
    expect(result.current.b.permissions).toEqual([PERMISSIONS.TOOLS_RUN]);
    expect(result.current.c.permissions).toEqual([PERMISSIONS.TOOLS_RUN]);
  });
});
