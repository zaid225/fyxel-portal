// Unit tests for `useCheckUser` — the freshness probe consumed by the SSO
// callback / post-signup screens to know when the Clerk webhook (T-22)
// has finished provisioning the local DB row for the just-signed-in user
// (T-416 portal-slice extension; T-32 hook; PRD-33 §4 + §9.1).
//
// Why this file matters
// ---------------------
// `useCheckUser` sits on a narrow but security-relevant code path: the
// post-SSO bounce. After Clerk redirects back to the SPA, the post-signup
// screen polls this hook until the Clerk webhook has finished writing the
// user row into the Nexvert DB; only THEN may the user proceed past the
// "creating your account…" splash to the main app shell. A regression in
// any of:
//   1. the enabled-gate (probe never fires → user stuck on splash forever),
//   2. the 401/404 → {exists: false} translation (user marked as
//      "exists" prematurely → races against PermissionGuard with empty
//      permissions[] before /api/me is authoritative),
//   3. the retry policy (loop-on-500 burning network when the backend is
//      degraded mid-onboarding),
//   4. the staleTime/gcTime = 0 freshness invariant (cached "doesn't exist"
//      result outliving the webhook → splash never advances),
// would either trap a freshly-signed-up user on the splash OR leak gated
// UI to a not-yet-provisioned user mid-bounce. Neither is caught by
// TypeScript or by a backend integration test.
//
// Pattern reused from useFlag.test.tsx + usePermissions.test.tsx
// --------------------------------------------------------------
// Same canonical TanStack-Query-hook test scaffold introduced in iteration
// #39 (useFlag) and extended in #40 (usePermissions): module-boundary
// `vi.mock('@/hooks/useAuth')`, `vi.spyOn(api, 'get')`, fresh QueryClient
// per renderHook with `retry: false` + `retryDelay: 0` + `gcTime: 0` +
// `staleTime: 0` (the hook's OWN retry callback is what we verify; the
// client default is overridden but the delay still collapses).
//
// Where this file diverges from usePermissions.test.tsx
// -----------------------------------------------------
// `useCheckUser` has NO authStore mirror side-effect (it's a freshness
// probe, not the authoritative identity source — `usePermissions` owns
// that). It also has a DIFFERENT contract on token-failure: instead of
// throwing an ApiError(401), it returns `{exists: false}` so the caller
// can treat it the same as "user provisioned but not visible yet". And
// it diverges from `usePermissions`'s retry posture: 404 is SOFT-NOT-FOUND
// here (the row doesn't exist YET — keep polling without surfacing an
// error), not a "real route missing" 404. Pinning these divergences is
// the entire point of the file.
//
// What is intentionally NOT tested here
// -------------------------------------
//   - The `eventBus.session.expired` emit on 401 — owned by `api.ts` /
//     `clerk-errors.ts`. `useCheckUser` swallows the 401 to {exists: false}
//     BEFORE the bus would fire from the caller's perspective, but the
//     ApiError construction (and any bus side-effects therein) live in
//     api.ts, not here.
//   - The post-signup splash polling loop itself — that is owned by the
//     consumer page (SSO callback screen, lands later in the Clerk wiring
//     chain). This file pins the probe primitive, not the consumer.
//   - The 5-min `staleTime` window — `useCheckUser` deliberately sets
//     `staleTime: 0` for the opposite reason (freshness, not caching), and
//     the test pins THAT property explicitly via two consecutive renders.
//
// Cross-repo portability
// ----------------------
// `useCheckUser` is portal-only today; admin has no SSO-bounce splash (admins
// log in to an already-provisioned shell via a separate Clerk org). If admin
// ever introduces a similar primitive, this test file would port byte-
// identically (every dependency — `@/hooks/useAuth`, `@/lib/api`,
// `@/hooks/usePermissions` for the MeResponse type — has a mirrored
// counterpart in admin).

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

// IMPORTANT: vi.mock hoists above imports. The mock for `@/hooks/useAuth`
// must be declared BEFORE the `useCheckUser` import so that the hoisted
// factory is resolved before useCheckUser's `import { useAuth } from
// '@/hooks/useAuth'` is bound.
vi.mock('@/hooks/useAuth', () => ({
  useAuth: vi.fn(),
}));

import { useCheckUser } from '@/hooks/useCheckUser';
import type { MeResponse } from '@/hooks/usePermissions';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';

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
 * Build a fresh `QueryClient` per test. Same pattern as useFlag.test.tsx /
 * usePermissions.test.tsx: client-level retry/retryDelay collapsed so the
 * hook's OWN retry callback is what we verify, not the client default.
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
});

afterEach(() => {
  apiGetSpy.mockRestore();
  useAuthMock.mockReset();
});

// ----- disabled-query branches --------------------------------------------

describe('useCheckUser() — disabled-query branches (no network call)', () => {
  it('does not call api.get when clerkUserId is undefined', () => {
    // The hook's `enabled: !!clerkUserId` short-circuits when the consumer
    // has not yet received a Clerk user id (the SSO-bounce splash mounts
    // BEFORE Clerk has the user loaded). The probe must NOT fire — firing
    // with a stale/empty auth context would lock the cache key to a wrong
    // (undefined-suffixed) entry that the second render couldn't displace.
    useAuthMock.mockReturnValue(
      authStub({ clerkLoaded: true, getAuthToken: vi.fn(async () => 'tok_abc') }),
    );

    const wrapper = makeWrapper(makeClient());
    const { result } = renderHook(() => useCheckUser(undefined), { wrapper });

    expect(apiGetSpy).not.toHaveBeenCalled();
    // The query is disabled → `data` stays undefined, `isLoading` is false
    // (TanStack Query convention for `enabled: false`), and the consumer
    // can use either signal to keep showing the splash.
    expect(result.current.data).toBeUndefined();
    expect(result.current.isLoading).toBe(false);
    expect(result.current.isError).toBe(false);
    expect(result.current.isPending).toBe(true);
  });

  it('does not call api.get when clerkUserId is an empty string (falsy guard)', () => {
    // Defensive: `!!''` is false. A consumer that passes an empty string
    // (e.g. a not-yet-populated form field, a destructured `clerkUser?.id`
    // mid-mount) MUST NOT spam the probe. Pin the empty-string branch so
    // a future "trim then check" refactor that would still fire on `''`
    // surfaces here.
    useAuthMock.mockReturnValue(
      authStub({ clerkLoaded: true, getAuthToken: vi.fn(async () => 'tok_abc') }),
    );

    const wrapper = makeWrapper(makeClient());
    const { result } = renderHook(() => useCheckUser(''), { wrapper });

    expect(apiGetSpy).not.toHaveBeenCalled();
    expect(result.current.data).toBeUndefined();
    expect(result.current.isLoading).toBe(false);
  });
});

// ----- null-token branch (soft-not-found, distinct from usePermissions) ----

describe('useCheckUser() — null-token branch', () => {
  it('returns {exists: false} WITHOUT calling api.get when getAuthToken resolves to null', async () => {
    // Diverges from usePermissions' null-token path (which THROWS
    // ApiError(401)). Here the probe TREATS a null token the same as a
    // "user not yet provisioned" — the SSO callback is still mid-bounce,
    // the Clerk session may not have yielded a token yet, but firing the
    // probe with a null Authorization header would just bounce back a 401
    // anyway. Returning {exists: false} lets the consumer keep polling on
    // the same query key until the token settles.
    const getToken = vi.fn(async () => null);
    useAuthMock.mockReturnValue(authStub({ clerkLoaded: true, getAuthToken: getToken }));

    const wrapper = makeWrapper(makeClient());
    const { result } = renderHook(() => useCheckUser('user_clerk_abc'), { wrapper });

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(getToken).toHaveBeenCalled();
    // The early return MUST happen BEFORE any network call. Pin so a
    // future "send an unauthenticated probe" refactor that would leak the
    // clerkUserId to a public endpoint surfaces here.
    expect(apiGetSpy).not.toHaveBeenCalled();
    expect(result.current.data).toEqual({ exists: false });
    // Must NOT be an error state — the consumer is supposed to keep
    // polling, not surface an error CTA.
    expect(result.current.isError).toBe(false);
    expect(result.current.isSuccess).toBe(true);
  });
});

// ----- success path: user exists -------------------------------------------

describe('useCheckUser() — success path (user exists)', () => {
  function buildOkResponse(overrides: Partial<MeResponse> = {}): MeResponse {
    return {
      success: true,
      user: { id: 'u_db_123', email: 'a@b.test', firstName: 'Ada', lastName: 'Lovelace' },
      roles: [],
      permissions: [],
      isSuperAdmin: false,
      ...overrides,
    };
  }

  it('issues GET /api/me with the bearer token and returns {exists: true, user}', async () => {
    const getToken = vi.fn(async () => 'tok_abc');
    useAuthMock.mockReturnValue(authStub({ clerkLoaded: true, getAuthToken: getToken }));

    apiGetSpy.mockResolvedValueOnce(
      buildOkResponse({
        user: { id: 'u_db_777', email: 'grace@hopper.test', firstName: 'Grace', lastName: 'Hopper' },
      }),
    );

    const wrapper = makeWrapper(makeClient());
    const { result } = renderHook(() => useCheckUser('user_clerk_grace'), { wrapper });

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(apiGetSpy).toHaveBeenCalledTimes(1);
    // Path + token surface — the T-21 /api/me FE contract (NOT a separate
    // endpoint; useCheckUser deliberately reuses /api/me to converge on
    // ONE authoritative DB-row probe).
    expect(apiGetSpy).toHaveBeenCalledWith('/api/me', { token: 'tok_abc' });
    expect(result.current.data).toEqual({
      exists: true,
      user: {
        id: 'u_db_777',
        email: 'grace@hopper.test',
        firstName: 'Grace',
        lastName: 'Hopper',
      },
    });
    expect(result.current.isError).toBe(false);
  });

  it('strips the rest of MeResponse — only `user` is forwarded under the {exists, user} envelope', async () => {
    // Defensive shape pin: even though the type ascribes `user?: MeResponse['user']`,
    // a refactor that leaked `roles` / `permissions` / `isSuperAdmin` into
    // the returned envelope would silently broaden the probe's public
    // contract (consumers would start depending on data only the
    // authoritative `usePermissions` hook should provide). Pin the slim
    // shape so any such broadening fails here.
    useAuthMock.mockReturnValue(
      authStub({ clerkLoaded: true, getAuthToken: vi.fn(async () => 'tok_abc') }),
    );
    apiGetSpy.mockResolvedValueOnce(
      buildOkResponse({
        roles: ['admin', 'super_admin'],
        permissions: ['tools.run', 'users.manage'],
        isSuperAdmin: true,
      }),
    );

    const wrapper = makeWrapper(makeClient());
    const { result } = renderHook(() => useCheckUser('user_clerk_admin'), { wrapper });

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.data).toEqual({
      exists: true,
      user: { id: 'u_db_123', email: 'a@b.test', firstName: 'Ada', lastName: 'Lovelace' },
    });
    // Exactly two keys — no leaks.
    expect(Object.keys(result.current.data ?? {}).sort()).toEqual(['exists', 'user']);
  });

  it('forwards the user object even when firstName/lastName are missing (Clerk webhook minimal payload)', async () => {
    useAuthMock.mockReturnValue(
      authStub({ clerkLoaded: true, getAuthToken: vi.fn(async () => 'tok_abc') }),
    );
    apiGetSpy.mockResolvedValueOnce(
      buildOkResponse({
        user: { id: 'u_minimal', email: 'noname@test' },
      }),
    );

    const wrapper = makeWrapper(makeClient());
    const { result } = renderHook(() => useCheckUser('user_clerk_minimal'), { wrapper });

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.data).toEqual({
      exists: true,
      user: { id: 'u_minimal', email: 'noname@test' },
    });
    // The user object must NOT have synthesized name fields — undefined
    // stays undefined (post-signup form will collect them later).
    expect(result.current.data?.user?.firstName).toBeUndefined();
    expect(result.current.data?.user?.lastName).toBeUndefined();
  });
});

// ----- soft-not-found path: 401 / 404 -------------------------------------

describe('useCheckUser() — soft-not-found path (401 / 404 caught)', () => {
  it('returns {exists: false} when api.get rejects with ApiError(401) (and does NOT retry)', async () => {
    // 401 from /api/me during SSO bounce means: "Clerk gave us a token,
    // but the backend either doesn't know this user yet OR the webhook
    // race window is still open". The probe must SWALLOW this into
    // {exists: false} so the consumer can keep polling — surfacing the
    // 401 to the consumer would either flash an error CTA on the splash
    // OR (worse) prematurely mark the user as authenticated-but-broken.
    useAuthMock.mockReturnValue(
      authStub({ clerkLoaded: true, getAuthToken: vi.fn(async () => 'tok_abc') }),
    );
    apiGetSpy.mockRejectedValue(new ApiError(401, 'UNAUTHORIZED', 'Webhook lag'));

    const wrapper = makeWrapper(makeClient());
    const { result } = renderHook(() => useCheckUser('user_clerk_lagging'), { wrapper });

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    // Exactly ONE call — the retry callback returns false on 401, so
    // there must be no second attempt. Pin so a future "retry once on
    // 401 to dodge webhook race" refactor surfaces here (the consumer
    // page already polls; a hook-level retry would compound).
    expect(apiGetSpy).toHaveBeenCalledTimes(1);
    expect(result.current.data).toEqual({ exists: false });
    expect(result.current.isError).toBe(false);
    expect(result.current.isSuccess).toBe(true);
  });

  it('returns {exists: false} when api.get rejects with ApiError(404) (and does NOT retry)', async () => {
    // 404 here is the canonical "user provisioned yet?" signal — the
    // backend explicitly returns 404 (NOT 401) when the Clerk token is
    // valid but no DB row exists. Both 401 and 404 must collapse to
    // {exists: false} so the consumer's polling loop can converge once
    // the webhook lands. Diverges from usePermissions' 404 contract
    // (which treats 404 as a real "route missing" bug and retries once).
    useAuthMock.mockReturnValue(
      authStub({ clerkLoaded: true, getAuthToken: vi.fn(async () => 'tok_abc') }),
    );
    apiGetSpy.mockRejectedValue(new ApiError(404, 'NOT_FOUND', 'User row not provisioned'));

    const wrapper = makeWrapper(makeClient());
    const { result } = renderHook(() => useCheckUser('user_clerk_fresh'), { wrapper });

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(apiGetSpy).toHaveBeenCalledTimes(1);
    expect(result.current.data).toEqual({ exists: false });
    expect(result.current.isError).toBe(false);
  });
});

// ----- real-error path: 500 / 403 / non-ApiError --------------------------

describe('useCheckUser() — real-error path (surfaces error after one retry)', () => {
  it('retries exactly once on ApiError(500) and surfaces the error after both attempts fail', async () => {
    // 500 is a real backend bug, not a "user not provisioned yet" signal.
    // The retry callback allows ONE retry (failureCount < 1 → initial
    // + one retry = 2 total calls); after both fail, the error surfaces
    // so the consumer page can render the "we're having trouble" CTA.
    useAuthMock.mockReturnValue(
      authStub({ clerkLoaded: true, getAuthToken: vi.fn(async () => 'tok_abc') }),
    );
    apiGetSpy.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'db blew up'));

    const wrapper = makeWrapper(makeClient());
    const { result } = renderHook(() => useCheckUser('user_clerk_500'), { wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(apiGetSpy).toHaveBeenCalledTimes(2);
    expect(result.current.error?.status).toBe(500);
    expect(result.current.error?.code).toBe('INTERNAL_ERROR');
    // The {exists: false} fallback must NOT have been written on the
    // error path — data stays undefined so the consumer's `isError`
    // branch is the only path that fires (no double-render with
    // contradictory data + error).
    expect(result.current.data).toBeUndefined();
  });

  it('retries exactly once on ApiError(403) (not a 401/404, so error surfaces)', async () => {
    // 403 means "Clerk authenticated, but explicitly forbidden". This is
    // structurally distinct from "no DB row yet" — the user IS provisioned
    // and IS being told no. The probe must NOT collapse 403 into
    // {exists: false} (that would lie about the user state). Pin so a
    // future "treat all 4xx as not-exists" refactor surfaces here.
    useAuthMock.mockReturnValue(
      authStub({ clerkLoaded: true, getAuthToken: vi.fn(async () => 'tok_abc') }),
    );
    apiGetSpy.mockRejectedValue(new ApiError(403, 'FORBIDDEN', 'banned account'));

    const wrapper = makeWrapper(makeClient());
    const { result } = renderHook(() => useCheckUser('user_clerk_403'), { wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));

    // retry rule: `err.status === 401 || 404` → no retry; else
    // `failureCount < 1` → one retry. 403 falls into the else branch.
    expect(apiGetSpy).toHaveBeenCalledTimes(2);
    expect(result.current.error?.status).toBe(403);
    expect(result.current.data).toBeUndefined();
  });

  it('retries exactly once on a non-ApiError exception (e.g. network failure)', async () => {
    // A bare `Error('Network down')` is NOT an instance of ApiError, so
    // the catch branch's `err instanceof ApiError` check fails and the
    // throw propagates. The retry callback's `err instanceof ApiError`
    // check ALSO fails, so the else branch (`failureCount < 1`) fires
    // and ONE retry is attempted. Pin so a future "swallow all errors
    // to {exists: false}" refactor surfaces here.
    useAuthMock.mockReturnValue(
      authStub({ clerkLoaded: true, getAuthToken: vi.fn(async () => 'tok_abc') }),
    );
    const netErr = new Error('Network down');
    apiGetSpy.mockRejectedValue(netErr);

    const wrapper = makeWrapper(makeClient());
    const { result } = renderHook(() => useCheckUser('user_clerk_netfail'), { wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(apiGetSpy).toHaveBeenCalledTimes(2);
    // The thrown error must be the bare Error, NOT wrapped into an
    // ApiError — the hook deliberately preserves the original throw.
    expect(result.current.error).toBe(netErr);
    expect(result.current.data).toBeUndefined();
  });
});

// ----- cache-key isolation -------------------------------------------------

describe('useCheckUser() — cache-key isolation across clerkUserId', () => {
  it('uses ["check-user", clerkUserId] so two different clerkUserIds do NOT share a cache slot', async () => {
    // Cross-user safety pin: a regression that dropped the clerkUserId
    // from the queryKey would cause a user-A `{exists: true}` result to
    // be served to a user-B mount in the SAME tab (e.g. session hop in
    // a kiosk / shared-laptop context). Two consecutive renderHook calls
    // with different ids must each issue their own /api/me call against
    // their own cache key, not de-dupe to one.
    useAuthMock.mockReturnValue(
      authStub({ clerkLoaded: true, getAuthToken: vi.fn(async () => 'tok_abc') }),
    );
    apiGetSpy
      .mockResolvedValueOnce({
        success: true,
        user: { id: 'u_db_alice', email: 'alice@nexvert.test' },
        roles: [],
        permissions: [],
        isSuperAdmin: false,
      } satisfies MeResponse)
      .mockResolvedValueOnce({
        success: true,
        user: { id: 'u_db_bob', email: 'bob@nexvert.test' },
        roles: [],
        permissions: [],
        isSuperAdmin: false,
      } satisfies MeResponse);

    // Share ONE client so a true de-dup bug would actually surface (separate
    // clients trivially miss-and-fetch). The keys must differ.
    const client = makeClient();
    const wrapper = makeWrapper(client);

    const aliceHandle = renderHook(() => useCheckUser('user_clerk_alice'), { wrapper });
    await waitFor(() => expect(aliceHandle.result.current.isLoading).toBe(false));

    const bobHandle = renderHook(() => useCheckUser('user_clerk_bob'), { wrapper });
    await waitFor(() => expect(bobHandle.result.current.isLoading).toBe(false));

    // Two distinct cache keys → two distinct fetches.
    expect(apiGetSpy).toHaveBeenCalledTimes(2);
    expect(aliceHandle.result.current.data?.user?.email).toBe('alice@nexvert.test');
    expect(bobHandle.result.current.data?.user?.email).toBe('bob@nexvert.test');
  });

  it('two consumers with the SAME clerkUserId share the cache and issue ONE network call', async () => {
    // The flip side of the isolation pin: same id → one call (TanStack
    // Query de-dup by key). This is the property that lets the consumer
    // page mount multiple probes (e.g. the splash itself + a downstream
    // analytics hook reading the same probe) without N-fold network load.
    useAuthMock.mockReturnValue(
      authStub({ clerkLoaded: true, getAuthToken: vi.fn(async () => 'tok_abc') }),
    );
    apiGetSpy.mockResolvedValueOnce({
      success: true,
      user: { id: 'u_db_dedup', email: 'dedup@nexvert.test' },
      roles: [],
      permissions: [],
      isSuperAdmin: false,
    } satisfies MeResponse);

    const client = makeClient();
    const wrapper = makeWrapper(client);

    const { result } = renderHook(
      () => {
        const a = useCheckUser('user_clerk_same');
        const b = useCheckUser('user_clerk_same');
        return { a, b };
      },
      { wrapper },
    );

    await waitFor(() => expect(result.current.a.isLoading).toBe(false));

    expect(apiGetSpy).toHaveBeenCalledTimes(1);
    expect(result.current.a.data).toEqual(result.current.b.data);
    expect(result.current.a.data?.user?.email).toBe('dedup@nexvert.test');
  });
});

// ----- staleTime/gcTime = 0 freshness invariant ---------------------------

describe('useCheckUser() — freshness invariant (staleTime: 0, gcTime: 0)', () => {
  it('re-fetches on every fresh renderHook with the same clerkUserId (no stale-cache hit)', async () => {
    // The hook explicitly sets `staleTime: 0, gcTime: 0` BECAUSE this is
    // a polling probe — a cached "doesn't exist" answer from 1 second ago
    // would defeat the entire purpose. Pin the invariant: two unmount /
    // remount cycles must each fetch, even within the same QueryClient.
    //
    // We use a client WITHOUT the defaultOptions override (so the hook's
    // own staleTime/gcTime are not masked by the test client's overrides).
    useAuthMock.mockReturnValue(
      authStub({ clerkLoaded: true, getAuthToken: vi.fn(async () => 'tok_abc') }),
    );
    apiGetSpy.mockResolvedValue({
      success: true,
      user: { id: 'u_db_fresh', email: 'fresh@nexvert.test' },
      roles: [],
      permissions: [],
      isSuperAdmin: false,
    } satisfies MeResponse);

    // Vanilla client — no overrides — so the hook's own cache policy is
    // what's exercised. We still disable client-level retry to keep the
    // test deterministic.
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, retryDelay: 0 } },
    });
    const wrapper = makeWrapper(client);

    // First mount
    const first = renderHook(() => useCheckUser('user_clerk_poll'), { wrapper });
    await waitFor(() => expect(first.result.current.isLoading).toBe(false));
    first.unmount();

    // gcTime: 0 → cache evicts immediately on unmount. Allow microtasks
    // to flush so eviction lands before the second mount.
    await Promise.resolve();
    await Promise.resolve();

    // Second mount on same client + same key
    const second = renderHook(() => useCheckUser('user_clerk_poll'), { wrapper });
    await waitFor(() => expect(second.result.current.isLoading).toBe(false));

    // Both mounts must have fetched — staleTime: 0 + gcTime: 0 means no
    // cached answer survives between mounts. Pin so a future "cache for
    // 30s to dodge polling load" refactor surfaces here (the consumer
    // page polls on a timer, not by remount, so a stale window would
    // delay the splash advance).
    expect(apiGetSpy).toHaveBeenCalledTimes(2);
  });
});

// ----- module shape --------------------------------------------------------

describe('useCheckUser — module shape', () => {
  it('is a function (named export)', () => {
    expect(typeof useCheckUser).toBe('function');
    // Single positional parameter — `clerkUserId: string | undefined`.
    // Pin the arity so a future refactor that adds a positional option
    // bag (rather than an opts object on the second position) surfaces
    // here, since consumers will silently keep passing only the first arg.
    expect(useCheckUser.length).toBe(1);
  });
});
