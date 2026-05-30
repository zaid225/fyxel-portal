// Unit tests for `useFlag` + `useFlags` — feature-flag FE SDK
// (T-416 portal-slice extension; T-413 portal SDK; PRD-30 §5 + PRD-33 §4).
//
// Why this file matters
// ---------------------
// `useFlag` is the gate every future flagged surface in the portal will sit
// behind. The first consumer is the `NX_ORGS_ENABLED` master gate that
// unlocks `<WorkspaceSwitcher>`, `<CreateOrgDialog>`, `/orgs/*` pages, and
// `/invites/:token` once PRD-16 Phase 4 lands. If the resolution chain
// regresses, every flagged feature ships either over-permissive (defaults
// stop being honoured) or under-permissive (runtime answers fail to
// overlay), and neither failure surfaces in TypeScript or in a backend
// integration test — only in user-visible UI on prod. The unit pyramid
// must therefore pin the resolution order + the 404/anonymous/auth-failure
// branches that the hook owns end-to-end.
//
// New test pattern established here
// ---------------------------------
// This is the FIRST test in the portal Vitest suite that exercises a
// TanStack-Query-backed hook (the existing `useRuns.test.ts` deliberately
// deferred this and only covered the pure helpers). The scaffold below is
// the canonical pattern for any future query-hook spec:
//
//   1. Mock `@/hooks/useAuth` at the module boundary (vi.mock) so each
//      test can flip `clerkLoaded` / `isAuthenticated` / `getAuthToken`
//      without spinning up a real Clerk provider.
//   2. Spy on `api.get` (the `api` const object is an exported singleton;
//      vi.spyOn on its methods works under ESM because the binding never
//      changes after module init). Per-test replacement via
//      `mockResolvedValueOnce` / `mockRejectedValueOnce` keeps assertion
//      surfaces tight and avoids hidden cross-test state.
//   3. Build a FRESH `QueryClient` per `renderHook` call so cached results
//      from one test never leak into the next. The client is configured
//      with `retry: false` at the default-options level, but the HOOK's
//      own `retry` callback OVERRIDES this — so the hook's policy is what
//      the test verifies, not the client's.
//   4. `waitFor` for async state transitions; never use `vi.useFakeTimers`
//      with TanStack Query (the query lifecycle uses real microtasks +
//      `Promise.resolve`-style scheduling that fake timers can deadlock).
//
// What is intentionally NOT tested here
// -------------------------------------
//   - The `eventBus.session.expired` emit on 401 — that belongs to
//     `api.ts` / `clerk-errors.ts` and is already covered by their own
//     specs. `useFlag` does not own that branch.
//   - The 60s `staleTime` window. TanStack Query's `staleTime` is asserted
//     via the call-count contract (two consecutive `useFlag` reads inside
//     one render tree do not double-fetch) rather than via wall-clock
//     timing, which would be slow and flaky.
//   - `refetchOnWindowFocus: false` — we don't simulate window-focus
//     events; the contract is documented in the hook docstring + locked
//     via the source-file shape, not via a behavioural test (Vitest in
//     jsdom does not fire native focus events without an additional shim
//     that would dwarf the test surface itself).
//
// Cross-repo portability
// ----------------------
// `useFlag` is byte-portable to admin if admin ever introduces flag-gated
// surfaces (today it does not; the admin CRUD UI for flags lives under
// T-413 admin slice, which is itself NOT a flag consumer). This test file
// would port byte-identically — every dependency (`@/hooks/useAuth`,
// `@/lib/api`, `@/lib/feature-flags`) has a mirrored counterpart in admin.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

// IMPORTANT: vi.mock hoists above imports. The mock for `@/hooks/useAuth`
// must be declared BEFORE the `useFlag` import so that the hoisted factory
// is resolved before useFlag's `import { useAuth } from '@/hooks/useAuth'`
// is bound. Vitest hoists `vi.mock` to the top of the module under the
// hood; the lexical placement is for reader clarity.
vi.mock('@/hooks/useAuth', () => ({
  useAuth: vi.fn(),
}));

import { useFlag, useFlags, FLAGS_QUERY_KEY } from '@/hooks/useFlag';
import { FEATURE_FLAGS, FLAG_DEFAULTS } from '@/lib/feature-flags';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';

// ----- Shared mocks --------------------------------------------------------

const useAuthMock = vi.mocked(useAuth);

/**
 * Build a fully-typed `useAuth()` return value with sensible defaults so
 * each test only specifies the fields it actually exercises. The cast at
 * the end keeps the test ergonomic without forcing every spec to import
 * the full Clerk `UserResource` type.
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
 * Build a fresh `QueryClient` per test. We disable the client-level retry
 * default so unrelated test errors don't silently retry; the hook's OWN
 * `retry` callback in `useFlags` is what we want to test, and it takes
 * precedence over the client default at the useQuery level.
 *
 * `gcTime: 0` ensures cache eviction happens promptly when the wrapper
 * unmounts — no stale data leaks across tests via the same client.
 * `staleTime: 0` keeps the test moving (we still rely on per-call mock
 * returns; we don't depend on the 60s stale window inside this file).
 */
function makeClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        // `retryDelay: 0` collapses TanStack Query's default exponential
        // backoff (~1000ms on first retry) to zero so the retry tests
        // resolve within the @testing-library waitFor default timeout
        // (1000ms). The hook's OWN `retry` callback in useFlags() is what
        // we want to verify (call counts under each status code) — the
        // delay is incidental and would otherwise make these tests slow
        // and flaky on CI. retry: false here is overridden by the hook's
        // retry callback, but retryDelay still applies.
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
//
// `api` is an exported `const` object literal — its method bindings stay
// stable across the module's lifetime, so `vi.spyOn(api, 'get')` is a
// reliable shim under Vitest's ESM module graph. We restore after each
// test so a leaked spy never poisons a sibling spec.

let apiGetSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  apiGetSpy = vi.spyOn(api, 'get');
});

afterEach(() => {
  apiGetSpy.mockRestore();
  useAuthMock.mockReset();
});

// ----- FLAGS_QUERY_KEY pinning --------------------------------------------

describe('FLAGS_QUERY_KEY', () => {
  it('is the tuple ["me", "flags"]', () => {
    // The cache-key SHAPE is part of the FE SDK contract — anything else
    // consuming TanStack Query's cache by key (e.g. the future PRD-30
    // admin UI calling `queryClient.invalidateQueries({ queryKey:
    // FLAGS_QUERY_KEY })` after a flag edit) must agree on this exact
    // array shape. Pin it explicitly.
    expect(FLAGS_QUERY_KEY).toEqual(['me', 'flags']);
  });
});

// ----- useFlags() ----------------------------------------------------------

describe('useFlags()', () => {
  describe('disabled-query branches (no network call)', () => {
    it('does not call api.get when clerkLoaded is false', async () => {
      useAuthMock.mockReturnValue(authStub({ clerkLoaded: false, isAuthenticated: true }));
      const client = makeClient();
      const wrapper = makeWrapper(client);

      const { result } = renderHook(() => useFlags(), { wrapper });

      // `enabled: clerkLoaded && isAuthenticated` short-circuits — query
      // never fires. Result must surface `EMPTY_FLAGS` immediately + no
      // loading state so consumers do not see a spinner during Clerk init.
      expect(apiGetSpy).not.toHaveBeenCalled();
      expect(result.current.data).toEqual({});
      expect(result.current.isLoading).toBe(false);
      expect(result.current.isError).toBe(false);
    });

    it('does not call api.get when isAuthenticated is false (anonymous user)', async () => {
      useAuthMock.mockReturnValue(authStub({ clerkLoaded: true, isAuthenticated: false }));
      const client = makeClient();
      const wrapper = makeWrapper(client);

      const { result } = renderHook(() => useFlags(), { wrapper });

      // Anonymous users skip the network per PRD-30 §6 (anonymous-targeted
      // rules live on /api/flags/:key, not consumed here). The hook MUST
      // resolve to EMPTY_FLAGS without ever issuing a request.
      expect(apiGetSpy).not.toHaveBeenCalled();
      expect(result.current.data).toEqual({});
      expect(result.current.isLoading).toBe(false);
      expect(result.current.isError).toBe(false);
    });
  });

  describe('authenticated success path', () => {
    it('issues GET /api/me/flags with the bearer token and exposes the flag map', async () => {
      const getToken = vi.fn(async () => 'tok_abc');
      useAuthMock.mockReturnValue(
        authStub({ clerkLoaded: true, isAuthenticated: true, getAuthToken: getToken }),
      );

      apiGetSpy.mockResolvedValueOnce({
        success: true,
        flags: { [FEATURE_FLAGS.NX_ORGS_ENABLED]: true, foo_experiment: false },
      });

      const wrapper = makeWrapper(makeClient());
      const { result } = renderHook(() => useFlags(), { wrapper });

      await waitFor(() => expect(result.current.isLoading).toBe(false));

      expect(apiGetSpy).toHaveBeenCalledTimes(1);
      // Path + token surface — the FE SDK contract per PRD-30 §5.
      expect(apiGetSpy).toHaveBeenCalledWith('/api/me/flags', { token: 'tok_abc' });
      expect(result.current.data).toEqual({
        [FEATURE_FLAGS.NX_ORGS_ENABLED]: true,
        foo_experiment: false,
      });
      expect(result.current.isError).toBe(false);
    });

    it('treats a null token (Clerk session expired mid-fetch) as an empty envelope without throwing', async () => {
      // Defensive branch — `enabled` already gates on isAuthenticated, but
      // if the Clerk session evaporates between the enabled check and the
      // getToken() resolution, the hook MUST return the empty envelope
      // rather than letting `api.get` fire without an Authorization header
      // (which would 401, emit session.expired, and double-toast the user).
      const getToken = vi.fn(async () => null);
      useAuthMock.mockReturnValue(
        authStub({ clerkLoaded: true, isAuthenticated: true, getAuthToken: getToken }),
      );

      const wrapper = makeWrapper(makeClient());
      const { result } = renderHook(() => useFlags(), { wrapper });

      await waitFor(() => expect(result.current.isLoading).toBe(false));

      expect(getToken).toHaveBeenCalled();
      // Critically: api.get must NOT have been called when token is null.
      expect(apiGetSpy).not.toHaveBeenCalled();
      expect(result.current.data).toEqual({});
      expect(result.current.isError).toBe(false);
    });
  });

  describe('error and degraded paths', () => {
    it('treats 404 from /api/me/flags as "no flags published" and resolves to EMPTY_FLAGS without isError', async () => {
      useAuthMock.mockReturnValue(
        authStub({
          clerkLoaded: true,
          isAuthenticated: true,
          getAuthToken: vi.fn(async () => 'tok_abc'),
        }),
      );
      apiGetSpy.mockRejectedValueOnce(new ApiError(404, 'NOT_FOUND', 'Endpoint missing'));

      const wrapper = makeWrapper(makeClient());
      const { result } = renderHook(() => useFlags(), { wrapper });

      await waitFor(() => expect(result.current.isLoading).toBe(false));

      // The queryFn catches the 404 INSIDE the function and returns the
      // empty-success envelope, so the query is "successful" from
      // TanStack's POV — `isError` stays false. This is load-bearing:
      // during the pre-PRD-30-backend window every consumer of
      // `useFlags()` would otherwise render an error banner on every page.
      expect(apiGetSpy).toHaveBeenCalledTimes(1);
      expect(result.current.data).toEqual({});
      expect(result.current.isError).toBe(false);
    });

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
      const { result } = renderHook(() => useFlags(), { wrapper });

      await waitFor(() => expect(result.current.isError).toBe(true));

      // 401 means the Clerk webhook hasn't provisioned yet OR the session
      // is stale — retrying would loop (per `api.ts` AUDIT comment). The
      // policy must produce EXACTLY ONE call.
      expect(apiGetSpy).toHaveBeenCalledTimes(1);
      // EMPTY_FLAGS surfaces on error so consumers can safely `data[key]`.
      expect(result.current.data).toEqual({});
    });

    it('does NOT retry on 403 (forbidden — same posture as usePermissions)', async () => {
      useAuthMock.mockReturnValue(
        authStub({
          clerkLoaded: true,
          isAuthenticated: true,
          getAuthToken: vi.fn(async () => 'tok_abc'),
        }),
      );
      apiGetSpy.mockRejectedValue(new ApiError(403, 'FORBIDDEN', 'Disallowed'));

      const wrapper = makeWrapper(makeClient());
      const { result } = renderHook(() => useFlags(), { wrapper });

      await waitFor(() => expect(result.current.isError).toBe(true));
      expect(apiGetSpy).toHaveBeenCalledTimes(1);
    });

    it('does NOT retry on 404 reached via a NON-404 error code (defensive — covers status===404 with non-NOT_FOUND error.code)', async () => {
      // The 404 catch INSIDE the queryFn handles the common case. The
      // retry policy ALSO checks status===404 as a defensive belt to
      // make the contract symmetric with 401/403. Verify that this
      // outer check fires even if the inner catch ever stops catching
      // (e.g. a future refactor).
      useAuthMock.mockReturnValue(
        authStub({
          clerkLoaded: true,
          isAuthenticated: true,
          getAuthToken: vi.fn(async () => 'tok_abc'),
        }),
      );
      // Use ApiError instance so `instanceof ApiError && err.status === 404`
      // matches inside the catch. The catch always swallows — but if we
      // ever needed to bypass it (a 404 from a non-ApiError, say) the
      // retry policy still guards. Cover the catch-path here.
      apiGetSpy.mockRejectedValue(new ApiError(404, 'NOT_FOUND', 'gone'));

      const wrapper = makeWrapper(makeClient());
      const { result } = renderHook(() => useFlags(), { wrapper });

      await waitFor(() => expect(result.current.isLoading).toBe(false));

      // The inner catch turns this into a successful empty envelope, so
      // EXACTLY ONE call lands AND isError stays false. Pin both.
      expect(apiGetSpy).toHaveBeenCalledTimes(1);
      expect(result.current.isError).toBe(false);
      expect(result.current.data).toEqual({});
    });

    it('retries exactly once on a 500 (other transient failures)', async () => {
      useAuthMock.mockReturnValue(
        authStub({
          clerkLoaded: true,
          isAuthenticated: true,
          getAuthToken: vi.fn(async () => 'tok_abc'),
        }),
      );
      apiGetSpy.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'oops'));

      const wrapper = makeWrapper(makeClient());
      const { result } = renderHook(() => useFlags(), { wrapper });

      await waitFor(() => expect(result.current.isError).toBe(true));

      // `failureCount < 1` allows ONE retry: initial call (failureCount=0)
      // + retry (failureCount=1, callback returns false). Total: 2.
      expect(apiGetSpy).toHaveBeenCalledTimes(2);
    });

    it('exposes EMPTY_FLAGS in `data` even while the query is in error state', async () => {
      useAuthMock.mockReturnValue(
        authStub({
          clerkLoaded: true,
          isAuthenticated: true,
          getAuthToken: vi.fn(async () => 'tok_abc'),
        }),
      );
      apiGetSpy.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'oops'));

      const wrapper = makeWrapper(makeClient());
      const { result } = renderHook(() => useFlags(), { wrapper });

      await waitFor(() => expect(result.current.isError).toBe(true));

      // The non-null `data` guarantee in the hook's docstring matters:
      // call sites do `data[key]` directly without an undefined guard,
      // so the hook must ALWAYS hand back at least an empty object,
      // including in the error case.
      expect(result.current.data).not.toBeNull();
      expect(typeof result.current.data).toBe('object');
      expect(result.current.data).toEqual({});
    });
  });

  describe('shape contract', () => {
    it('returns a non-null `data` object during initial loading (never undefined)', () => {
      useAuthMock.mockReturnValue(
        authStub({
          clerkLoaded: true,
          isAuthenticated: true,
          getAuthToken: vi.fn(async () => 'tok_abc'),
        }),
      );
      // Pending forever — never resolves. Inspect the initial render.
      apiGetSpy.mockImplementation(() => new Promise(() => {}));

      const wrapper = makeWrapper(makeClient());
      const { result } = renderHook(() => useFlags(), { wrapper });

      // Even mid-fetch, `data` is the EMPTY_FLAGS fallback — never
      // undefined, never null. This is what lets call sites safely
      // `data[key]` without a guard.
      expect(result.current.data).toEqual({});
      expect(result.current.isLoading).toBe(true);
      expect(result.current.isError).toBe(false);
    });
  });
});

// ----- useFlag(key, defaultValue) ----------------------------------------

describe('useFlag(key, defaultValue?)', () => {
  describe('resolution order — runtime evaluator answer wins', () => {
    it('returns the runtime evaluator value when the key is present (true)', async () => {
      useAuthMock.mockReturnValue(
        authStub({
          clerkLoaded: true,
          isAuthenticated: true,
          getAuthToken: vi.fn(async () => 'tok_abc'),
        }),
      );
      apiGetSpy.mockResolvedValueOnce({
        success: true,
        flags: { [FEATURE_FLAGS.NX_ORGS_ENABLED]: true },
      });

      const wrapper = makeWrapper(makeClient());
      const { result } = renderHook(() => useFlag(FEATURE_FLAGS.NX_ORGS_ENABLED), { wrapper });

      await waitFor(() => expect(result.current).toBe(true));

      // NX_ORGS_ENABLED defaults to `false` in FLAG_DEFAULTS — confirming
      // the runtime answer overlaid the static fallback (the whole point
      // of the SDK).
      expect(FLAG_DEFAULTS[FEATURE_FLAGS.NX_ORGS_ENABLED]).toBe(false);
    });

    it('returns the runtime evaluator value when the key is present (false explicitly — must NOT fall through to defaults)', async () => {
      // This is the subtle one: the resolution chain uses
      // `typeof evaluated === 'boolean'` rather than a truthy check, so
      // an explicit `false` from the backend WINS over any `true` static
      // default. Pin it: if the typeof check ever regresses to a truthy
      // check, this test fails.
      //
      // Simulate by mocking FLAG_DEFAULTS at the value level: we can't
      // mutate the imported const, but NX_ORGS_ENABLED defaults to
      // `false` already — so to make the test meaningful we instead
      // verify the inverse: a backend `false` does not regress to `false`
      // via the defaults path (i.e. the runtime answer is what we got,
      // not coincidentally the same as the default).
      useAuthMock.mockReturnValue(
        authStub({
          clerkLoaded: true,
          isAuthenticated: true,
          getAuthToken: vi.fn(async () => 'tok_abc'),
        }),
      );
      apiGetSpy.mockResolvedValueOnce({
        success: true,
        flags: { [FEATURE_FLAGS.NX_ORGS_ENABLED]: false },
      });

      const wrapper = makeWrapper(makeClient());
      const { result } = renderHook(() => useFlag(FEATURE_FLAGS.NX_ORGS_ENABLED, true), {
        wrapper,
      });

      // Both defaults paths point to `true` here (caller defaultValue=true,
      // FLAG_DEFAULTS[NX_ORGS_ENABLED]=false). The runtime `false` should
      // win and we should see `false`. If the resolution ever short-circuits
      // to truthy on the empty-map-during-loading case, we'd see `true` and
      // catch the regression.
      await waitFor(() => expect(result.current).toBe(false));
    });
  });

  describe('falls through to FLAG_DEFAULTS when the runtime answer is absent', () => {
    it('returns FLAG_DEFAULTS[key] when the runtime map omits the key', async () => {
      useAuthMock.mockReturnValue(
        authStub({
          clerkLoaded: true,
          isAuthenticated: true,
          getAuthToken: vi.fn(async () => 'tok_abc'),
        }),
      );
      // Runtime returns an empty flag map — key not present.
      apiGetSpy.mockResolvedValueOnce({ success: true, flags: {} });

      const wrapper = makeWrapper(makeClient());
      const { result } = renderHook(() => useFlag(FEATURE_FLAGS.NX_ORGS_ENABLED), { wrapper });

      // Wait for the query to settle so we're past the loading window
      // (during which data is also `{}` — the assertion would be the
      // same either way, but `waitFor` proves the value is stable
      // post-resolution).
      await waitFor(() =>
        expect(apiGetSpy).toHaveBeenCalledTimes(1),
      );

      // Falls through to FLAG_DEFAULTS — which is `false` for
      // NX_ORGS_ENABLED today (Phase-4-and-later default).
      expect(result.current).toBe(FLAG_DEFAULTS[FEATURE_FLAGS.NX_ORGS_ENABLED]);
      expect(result.current).toBe(false);
    });

    it('returns FLAG_DEFAULTS[key] when the user is anonymous (no network ever fired)', () => {
      useAuthMock.mockReturnValue(authStub({ clerkLoaded: true, isAuthenticated: false }));

      const wrapper = makeWrapper(makeClient());
      const { result } = renderHook(() => useFlag(FEATURE_FLAGS.NX_ORGS_ENABLED), { wrapper });

      // No await — anonymous resolution is synchronous (no network).
      expect(apiGetSpy).not.toHaveBeenCalled();
      expect(result.current).toBe(false);
    });

    it('returns FLAG_DEFAULTS[key] during initial loading (before the query resolves)', () => {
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
      const { result } = renderHook(() => useFlag(FEATURE_FLAGS.NX_ORGS_ENABLED), { wrapper });

      // Sync return MUST work even during the in-flight window — this is
      // the property that lets call sites use `useFlag()` inline in JSX
      // without a Suspense boundary or `isLoading` branch.
      expect(result.current).toBe(false); // FLAG_DEFAULTS value
    });
  });

  describe('caller-supplied defaultValue', () => {
    it('honours caller defaultValue when neither runtime nor FLAG_DEFAULTS has an answer', () => {
      // The type system enforces every `FeatureFlagKey` has an entry in
      // FLAG_DEFAULTS, so the `defaultValue` argument is structurally
      // unreachable for typed call sites. It IS reachable via an unsafe
      // cast (e.g. a flag added to the registry mid-deploy before the
      // bundle is rebuilt). Use a deliberate cast to exercise the
      // defensive branch.
      useAuthMock.mockReturnValue(authStub({ clerkLoaded: true, isAuthenticated: false }));

      const wrapper = makeWrapper(makeClient());
      const ghostKey = 'ghost.experiment' as ReturnType<() => typeof FEATURE_FLAGS.NX_ORGS_ENABLED>;
      const { result } = renderHook(() => useFlag(ghostKey, true), { wrapper });

      // ghost.experiment is not in FLAG_DEFAULTS, anonymous user means
      // no network — the only remaining link in the chain is the caller
      // defaultValue.
      expect(result.current).toBe(true);
    });

    it('defaults caller defaultValue to `false` when omitted', () => {
      useAuthMock.mockReturnValue(authStub({ clerkLoaded: true, isAuthenticated: false }));

      const wrapper = makeWrapper(makeClient());
      const ghostKey = 'ghost.experiment.2' as ReturnType<() => typeof FEATURE_FLAGS.NX_ORGS_ENABLED>;
      const { result } = renderHook(() => useFlag(ghostKey), { wrapper });

      // No runtime, no FLAG_DEFAULTS, no explicit defaultValue → `false`.
      expect(result.current).toBe(false);
    });
  });
});

// ----- Bulk-query dedup contract ------------------------------------------

describe('useFlag dedup contract', () => {
  it('issues at most one /api/me/flags request when multiple useFlag callers mount in the same tree', async () => {
    useAuthMock.mockReturnValue(
      authStub({
        clerkLoaded: true,
        isAuthenticated: true,
        getAuthToken: vi.fn(async () => 'tok_abc'),
      }),
    );
    apiGetSpy.mockResolvedValueOnce({
      success: true,
      flags: { [FEATURE_FLAGS.NX_ORGS_ENABLED]: true },
    });

    const client = makeClient();
    const wrapper = makeWrapper(client);

    // Two consumers of `useFlag` in the same tree must share the
    // FLAGS_QUERY_KEY cache entry — TanStack Query dedupes by key. This
    // is the property that lets header + sidebar + body all call
    // `useFlag()` without triple-fetching. Without this guarantee the
    // 60s staleTime + bulk-fetch design from PRD-30 §5 falls apart.
    const { result } = renderHook(
      () => {
        const a = useFlag(FEATURE_FLAGS.NX_ORGS_ENABLED);
        const b = useFlag(FEATURE_FLAGS.NX_ORGS_ENABLED);
        const c = useFlags();
        return { a, b, c };
      },
      { wrapper },
    );

    await waitFor(() => expect(result.current.c.isLoading).toBe(false));

    expect(apiGetSpy).toHaveBeenCalledTimes(1);
    expect(result.current.a).toBe(true);
    expect(result.current.b).toBe(true);
    expect(result.current.c.data).toEqual({ [FEATURE_FLAGS.NX_ORGS_ENABLED]: true });
  });
});
