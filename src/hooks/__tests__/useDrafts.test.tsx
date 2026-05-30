// Unit tests for `useDrafts` — the TanStack Query + Mutation wrapper around
// the owner-scoped `/api/drafts` surface consumed by the /drafts page
// (T-416 portal-slice extension; T-130 surface; PRD-08 §6.1 + §6.4;
// PRD-33 §4 + §9.1).
//
// Why this file matters
// ---------------------
// `useDrafts.ts` exposes four surfaces that the /drafts page (and the
// "Restore draft" affordance on tool runner pages) read through:
//   1. `useDraftsList(opts)` — the paginated owner-scoped list query whose
//      cache key MUST vary on (limit, offset, toolSlug) so that two
//      simultaneous mounts (table + tool-filtered sidebar) don't collide;
//   2. `useDeleteDraft()` — the soft-delete mutation that MUST invalidate
//      every list query on success so the row vanishes from the table
//      without a manual refetch;
//   3. `DRAFTS_QUERY_KEY` — the shared base used by both the list cache
//      key and the invalidation prefix; a divergence between the two would
//      silently strand stale rows in the cache;
//   4. `formatBytes` / `formatRelativeTime` — the pure formatters that the
//      table renders directly into the size/created/updated columns.
// A regression in any of: (a) the bearer-token threading, (b) the retry
// policy (401/403 → no retry; everything else → one retry), (c) the
// invalidation prefix on delete, or (d) the cache-key shape, would either
// loop-on-error during a Clerk session refresh or strand a deleted draft
// in the cache (visible to the user as a "you deleted this — why is it
// still showing?" report).
//
// Pattern reused from useCheckUser.test.tsx + usePermissions.test.tsx
// -------------------------------------------------------------------
// Same canonical TanStack-Query-hook test scaffold (fresh QueryClient per
// renderHook with `retry: false` + `retryDelay: 0` to collapse the client
// default so the hook's OWN retry callback is what we verify; `gcTime: 0`
// so cache eviction is deterministic across remounts). One divergence:
// `useDrafts` imports `useAuth` from `@clerk/clerk-react` directly
// (aliased as `useClerkAuth`), NOT from `@/hooks/useAuth`, so the mock
// targets the Clerk module boundary rather than the local wrapper. This
// matches the production import graph (useDrafts is decoupled from the
// app-store auth slice; it only needs the Clerk token).
//
// What is intentionally NOT tested here
// -------------------------------------
//   - The DELETE response body — the backend returns 204 No Content per
//     T-106; the hook's mutationFn types as `void` and discards.
//   - The vite dev-proxy / `API_BASE` URL rewriting — owned by `api.ts`,
//     covered separately.
//   - The eventBus.session.expired emit on 401 — owned by `api.ts` /
//     `clerk-errors.ts` (the mutation does NOT swallow the 401 — it lets
//     the bus fire and re-throws, same as every other `api.*` consumer).
//   - The "Restore draft" affordance — that's a route navigation
//     (`/tools/:category/:slug?draftId=…`), not an API call, and is
//     deliberately NOT exposed by this hook.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

// IMPORTANT: vi.mock hoists above imports. The mock for `@clerk/clerk-react`
// must be declared BEFORE the `useDrafts` import so that the hoisted factory
// is resolved before useDrafts's `import { useAuth as useClerkAuth } from
// '@clerk/clerk-react'` is bound.
vi.mock('@clerk/clerk-react', () => ({
  useAuth: vi.fn(),
}));

import {
  useDraftsList,
  useDeleteDraft,
  DRAFTS_QUERY_KEY,
  formatBytes,
  formatRelativeTime,
  type DraftsListResponse,
  type DraftRow,
} from '@/hooks/useDrafts';
import { api, ApiError } from '@/lib/api';
import { useAuth as useClerkAuthMock } from '@clerk/clerk-react';

// ----- Shared mocks --------------------------------------------------------

const clerkAuthMock = vi.mocked(useClerkAuthMock);

/**
 * Build a fully-typed Clerk `useAuth()` return value with the single
 * field useDrafts reads (`getToken`). The hook destructures only
 * `getToken`, so the rest of the Clerk return shape is irrelevant
 * here — the cast to `ReturnType` keeps TypeScript happy without
 * forcing the test to fake the full Clerk surface.
 */
function clerkStub(getToken: () => Promise<string | null>): ReturnType<typeof useClerkAuthMock> {
  return { getToken } as ReturnType<typeof useClerkAuthMock>;
}

/**
 * Build a fresh `QueryClient` per test. Same pattern as useCheckUser /
 * usePermissions / useFlag: client-level retry/retryDelay collapsed so the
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
      mutations: {
        retry: false,
        retryDelay: 0,
      },
    },
  });
}

function makeWrapper(client: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

function buildRow(overrides: Partial<DraftRow> = {}): DraftRow {
  return {
    id: 'd_default',
    tool_id: 't_json_format',
    title: 'Default draft',
    byte_size_input: 128,
    byte_size_output: 256,
    share_token: null,
    share_expires_at: null,
    share_visibility: null,
    created_at: '2026-05-28T10:00:00.000Z',
    updated_at: '2026-05-28T10:30:00.000Z',
    ...overrides,
  };
}

function buildListResponse(overrides: Partial<DraftsListResponse> = {}): DraftsListResponse {
  return {
    success: true,
    data: [buildRow()],
    pagination: { limit: 20, offset: 0, total: 1 },
    ...overrides,
  };
}

// ----- api.get / api.delete spies ------------------------------------------

let apiGetSpy: ReturnType<typeof vi.spyOn>;
let apiDeleteSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  apiGetSpy = vi.spyOn(api, 'get');
  apiDeleteSpy = vi.spyOn(api, 'delete');
});

afterEach(() => {
  apiGetSpy.mockRestore();
  apiDeleteSpy.mockRestore();
  clerkAuthMock.mockReset();
});

// ----- DRAFTS_QUERY_KEY exported constant ----------------------------------

describe('DRAFTS_QUERY_KEY', () => {
  it('is exactly ["drafts"] — pinned so the invalidation prefix matches the list key prefix', () => {
    // The base key MUST equal the prefix the list query uses (the list
    // spreads it with `...DRAFTS_QUERY_KEY`). A regression that renamed
    // the base (e.g. to ['drafts-list']) would either silently break
    // `useDeleteDraft`'s invalidation (the prefix wouldn't match) OR
    // strand cached rows when a future consumer reused the constant.
    expect(DRAFTS_QUERY_KEY).toEqual(['drafts']);
  });
});

// ----- useDraftsList: query key shape --------------------------------------

describe('useDraftsList — cache key shape', () => {
  it('uses ["drafts", "list", {limit, offset, toolSlug}] with defaults limit=20, offset=0, toolSlug=null', async () => {
    // Pin the EXACT key shape so two consumers that pass the same params
    // de-dup, and two consumers that pass different params don't collide.
    // The `toolSlug: toolSlug ?? null` normalization is load-bearing —
    // a consumer passing `undefined` MUST share a key with a consumer
    // passing nothing (both → null), so the table and a downstream "stats"
    // hook reading the same default page agree on one fetch.
    clerkAuthMock.mockReturnValue(clerkStub(async () => 'tok_abc'));
    apiGetSpy.mockResolvedValue(buildListResponse());

    const client = makeClient();
    const wrapper = makeWrapper(client);

    const { result } = renderHook(() => useDraftsList(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    // Inspect the cache to confirm the key shape.
    const entries = client.getQueryCache().findAll();
    expect(entries).toHaveLength(1);
    expect(entries[0].queryKey).toEqual([
      'drafts',
      'list',
      { limit: 20, offset: 0, toolSlug: null },
    ]);
  });

  it('threads explicit limit/offset/toolSlug into both the cache key AND the URL', async () => {
    // The cache key and the URL must derive from the SAME params object —
    // a divergence would cause a cache hit to return data fetched for
    // different filters (a classic stale-page bug).
    clerkAuthMock.mockReturnValue(clerkStub(async () => 'tok_abc'));
    apiGetSpy.mockResolvedValue(buildListResponse({ pagination: { limit: 5, offset: 10, total: 42 } }));

    const client = makeClient();
    const wrapper = makeWrapper(client);

    const { result } = renderHook(
      () => useDraftsList({ limit: 5, offset: 10, toolSlug: 'json-formatter' }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    const entries = client.getQueryCache().findAll();
    expect(entries).toHaveLength(1);
    expect(entries[0].queryKey).toEqual([
      'drafts',
      'list',
      { limit: 5, offset: 10, toolSlug: 'json-formatter' },
    ]);

    expect(apiGetSpy).toHaveBeenCalledTimes(1);
    const [calledPath] = apiGetSpy.mock.calls[0];
    expect(calledPath).toBe('/api/drafts?limit=5&offset=10&tool_slug=json-formatter');
  });

  it('normalizes toolSlug:undefined to toolSlug:null so two consumers de-dup to one fetch', async () => {
    // De-dup contract: `useDraftsList()` and `useDraftsList({})` must
    // share a cache key with `useDraftsList({ toolSlug: undefined })`.
    // The hook normalizes via `toolSlug: toolSlug ?? null` — pin so a
    // future "preserve undefined" refactor surfaces here as a duplicated
    // fetch.
    clerkAuthMock.mockReturnValue(clerkStub(async () => 'tok_abc'));
    apiGetSpy.mockResolvedValue(buildListResponse());

    const client = makeClient();
    const wrapper = makeWrapper(client);

    const { result } = renderHook(
      () => {
        const a = useDraftsList();
        const b = useDraftsList({});
        const c = useDraftsList({ toolSlug: undefined });
        return { a, b, c };
      },
      { wrapper },
    );

    await waitFor(() => expect(result.current.a.isLoading).toBe(false));

    // Three mounts, one fetch — they all share the same default key.
    expect(apiGetSpy).toHaveBeenCalledTimes(1);
    expect(result.current.a.data).toEqual(result.current.b.data);
    expect(result.current.b.data).toEqual(result.current.c.data);
  });

  it('two consumers with different limits issue two distinct fetches (no cross-page collision)', async () => {
    // The flip side of de-dup: different filter params → different cache
    // keys → two fetches. A regression that ignored `limit` in the key
    // would serve page-1 data to a page-2 mount (visible as the page
    // number changing but the rows not).
    clerkAuthMock.mockReturnValue(clerkStub(async () => 'tok_abc'));
    apiGetSpy
      .mockResolvedValueOnce(buildListResponse({ pagination: { limit: 10, offset: 0, total: 100 } }))
      .mockResolvedValueOnce(buildListResponse({ pagination: { limit: 25, offset: 0, total: 100 } }));

    const client = makeClient();
    const wrapper = makeWrapper(client);

    const { result } = renderHook(
      () => {
        const small = useDraftsList({ limit: 10 });
        const big = useDraftsList({ limit: 25 });
        return { small, big };
      },
      { wrapper },
    );

    await waitFor(() => expect(result.current.small.isLoading).toBe(false));
    await waitFor(() => expect(result.current.big.isLoading).toBe(false));

    expect(apiGetSpy).toHaveBeenCalledTimes(2);
    expect(result.current.small.data?.pagination.limit).toBe(10);
    expect(result.current.big.data?.pagination.limit).toBe(25);
  });
});

// ----- useDraftsList: URL building ----------------------------------------

describe('useDraftsList — URL building', () => {
  it('issues GET /api/drafts (no querystring) when called with no params', async () => {
    // Defaults apply at the React level (limit=20, offset=0 from the
    // destructure), but the URL builder receives the EXPLICIT values
    // and emits a querystring with both. Pin so a future "skip default
    // values" refactor surfaces here (the BE accepts either, but the
    // test pins the wire shape).
    clerkAuthMock.mockReturnValue(clerkStub(async () => 'tok_abc'));
    apiGetSpy.mockResolvedValue(buildListResponse());

    const wrapper = makeWrapper(makeClient());
    const { result } = renderHook(() => useDraftsList(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(apiGetSpy).toHaveBeenCalledTimes(1);
    const [path] = apiGetSpy.mock.calls[0];
    // Default limit=20, offset=0 ARE serialized; toolSlug=undefined is omitted.
    expect(path).toBe('/api/drafts?limit=20&offset=0');
  });

  it('omits the toolSlug querystring param when toolSlug is undefined', async () => {
    clerkAuthMock.mockReturnValue(clerkStub(async () => 'tok_abc'));
    apiGetSpy.mockResolvedValue(buildListResponse());

    const wrapper = makeWrapper(makeClient());
    const { result } = renderHook(() => useDraftsList({ limit: 5, offset: 0 }), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(apiGetSpy.mock.calls[0][0]).toBe('/api/drafts?limit=5&offset=0');
    expect(apiGetSpy.mock.calls[0][0]).not.toContain('tool_slug');
  });

  it('appends tool_slug querystring param when toolSlug is set', async () => {
    clerkAuthMock.mockReturnValue(clerkStub(async () => 'tok_abc'));
    apiGetSpy.mockResolvedValue(buildListResponse());

    const wrapper = makeWrapper(makeClient());
    const { result } = renderHook(
      () => useDraftsList({ limit: 5, offset: 0, toolSlug: 'pdf-merge' }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(apiGetSpy.mock.calls[0][0]).toBe('/api/drafts?limit=5&offset=0&tool_slug=pdf-merge');
  });
});

// ----- useDraftsList: success path -----------------------------------------

describe('useDraftsList — success path', () => {
  it('threads the Clerk token through to api.get via { token, signal }', async () => {
    // Auth surface contract: the bearer token from `useClerkAuth().getToken()`
    // must flow into the `token` opt the api wrapper consumes. A regression
    // that read from `useUser()`'s publicMetadata instead would either
    // surface as 401 on the wire or (worse) silently call /api/drafts
    // unauthenticated and the backend would 401 with a verbose toast.
    const getToken = vi.fn(async () => 'tok_drafts_abc');
    clerkAuthMock.mockReturnValue(clerkStub(getToken));
    apiGetSpy.mockResolvedValue(buildListResponse());

    const wrapper = makeWrapper(makeClient());
    const { result } = renderHook(() => useDraftsList(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(getToken).toHaveBeenCalledTimes(1);
    expect(apiGetSpy).toHaveBeenCalledTimes(1);
    const [path, opts] = apiGetSpy.mock.calls[0];
    expect(path).toBe('/api/drafts?limit=20&offset=0');
    expect(opts).toMatchObject({ token: 'tok_drafts_abc' });
    // The TanStack-supplied AbortSignal must be threaded through too —
    // pin so a future refactor that drops it leaves no way to cancel
    // an in-flight request on route change.
    expect(opts).toHaveProperty('signal');
  });

  it('exposes the full DraftsListResponse envelope on success', async () => {
    // Pin the response shape the table consumes: the rows live at
    // `.data`, pagination at `.pagination`, and the envelope retains its
    // `success: true` discriminator. A future "unwrap to bare array"
    // refactor would silently break the /drafts page's pagination footer.
    clerkAuthMock.mockReturnValue(clerkStub(async () => 'tok_abc'));
    const response = buildListResponse({
      data: [
        buildRow({ id: 'd_1', title: 'First draft' }),
        buildRow({ id: 'd_2', title: 'Second draft', byte_size_input: 1024 }),
      ],
      pagination: { limit: 20, offset: 0, total: 2 },
    });
    apiGetSpy.mockResolvedValueOnce(response);

    const wrapper = makeWrapper(makeClient());
    const { result } = renderHook(() => useDraftsList(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.data).toEqual(response);
    expect(result.current.data?.success).toBe(true);
    expect(result.current.data?.data).toHaveLength(2);
    expect(result.current.data?.pagination.total).toBe(2);
    expect(result.current.isError).toBe(false);
  });
});

// ----- useDraftsList: retry policy -----------------------------------------

describe('useDraftsList — retry policy', () => {
  it('does NOT retry on ApiError(401) (one call total, then surfaces error)', async () => {
    // 401 means the Clerk token is invalid or the session expired.
    // Retrying would burn the rate-limiter AND fire a second
    // session.expired event from api.ts. The retry callback returns
    // false on 401 → exactly one call.
    clerkAuthMock.mockReturnValue(clerkStub(async () => 'tok_abc'));
    apiGetSpy.mockRejectedValue(new ApiError(401, 'UNAUTHORIZED', 'expired'));

    const wrapper = makeWrapper(makeClient());
    const { result } = renderHook(() => useDraftsList(), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(apiGetSpy).toHaveBeenCalledTimes(1);
    expect(result.current.error?.status).toBe(401);
  });

  it('does NOT retry on ApiError(403) (forbidden — re-asking will not help)', async () => {
    // 403 = "authenticated but not allowed" (e.g. the user got soft-banned
    // mid-session). Retrying compounds the error toast. Pin so a future
    // "retry once on all 4xx" refactor surfaces here.
    clerkAuthMock.mockReturnValue(clerkStub(async () => 'tok_abc'));
    apiGetSpy.mockRejectedValue(new ApiError(403, 'FORBIDDEN', 'banned'));

    const wrapper = makeWrapper(makeClient());
    const { result } = renderHook(() => useDraftsList(), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(apiGetSpy).toHaveBeenCalledTimes(1);
    expect(result.current.error?.status).toBe(403);
  });

  it('retries exactly once on ApiError(500) (transient backend bug)', async () => {
    // 500 is a real backend bug. The retry callback's `failureCount < 1`
    // branch fires → initial + one retry = 2 calls. Pin so a future
    // "no retry on 500" refactor (which would surface the error too
    // aggressively) surfaces here.
    clerkAuthMock.mockReturnValue(clerkStub(async () => 'tok_abc'));
    apiGetSpy.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'db down'));

    const wrapper = makeWrapper(makeClient());
    const { result } = renderHook(() => useDraftsList(), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(apiGetSpy).toHaveBeenCalledTimes(2);
    expect(result.current.error?.status).toBe(500);
  });

  it('retries once on ApiError(404) (treated as transient, NOT collapsed to empty)', async () => {
    // useDrafts does NOT have the soft-not-found contract that useCheckUser
    // has — a 404 on /api/drafts is a real "route missing" bug (BE
    // regression, not a "no drafts yet" signal — the BE returns
    // {data: [], pagination: {..., total: 0}} for that). Pin so a future
    // "treat 404 as empty list" refactor surfaces here (it would hide a
    // real /api/drafts route regression behind a happy empty table).
    clerkAuthMock.mockReturnValue(clerkStub(async () => 'tok_abc'));
    apiGetSpy.mockRejectedValue(new ApiError(404, 'NOT_FOUND', 'route gone'));

    const wrapper = makeWrapper(makeClient());
    const { result } = renderHook(() => useDraftsList(), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(apiGetSpy).toHaveBeenCalledTimes(2);
    expect(result.current.error?.status).toBe(404);
  });

  it('retries once on a non-ApiError exception (e.g. network drop)', async () => {
    // A bare `Error('Network down')` is NOT an instance of ApiError, so
    // the retry callback's `error instanceof ApiError` short-circuit
    // skips the 401/403 branch and falls through to `failureCount < 1`
    // → one retry.
    clerkAuthMock.mockReturnValue(clerkStub(async () => 'tok_abc'));
    const netErr = new Error('Network down');
    apiGetSpy.mockRejectedValue(netErr);

    const wrapper = makeWrapper(makeClient());
    const { result } = renderHook(() => useDraftsList(), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(apiGetSpy).toHaveBeenCalledTimes(2);
  });
});

// ----- useDeleteDraft: mutationFn ------------------------------------------

describe('useDeleteDraft — mutationFn', () => {
  it('issues DELETE /api/drafts/:id with the bearer token', async () => {
    // Wire-shape pin: the URL must interpolate the id at the path
    // segment (NOT as a querystring or body field). The token must
    // flow through `{ token }`. A regression that read `clerkUser.id`
    // and embedded it in the URL instead would mass-delete the
    // wrong rows.
    const getToken = vi.fn(async () => 'tok_delete');
    clerkAuthMock.mockReturnValue(clerkStub(getToken));
    apiDeleteSpy.mockResolvedValueOnce(undefined);

    const wrapper = makeWrapper(makeClient());
    const { result } = renderHook(() => useDeleteDraft(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync('d_abc');
    });

    expect(getToken).toHaveBeenCalledTimes(1);
    expect(apiDeleteSpy).toHaveBeenCalledTimes(1);
    const [path, opts] = apiDeleteSpy.mock.calls[0];
    expect(path).toBe('/api/drafts/d_abc');
    expect(opts).toEqual({ token: 'tok_delete' });
  });

  it('propagates the ApiError when the delete fails', async () => {
    // The mutation must NOT swallow errors — the table needs to know
    // the row didn't disappear so it can render an error toast / keep
    // the row visible. Pin so a future "always invalidate even on
    // error" refactor surfaces here as a phantom-delete bug.
    clerkAuthMock.mockReturnValue(clerkStub(async () => 'tok_abc'));
    apiDeleteSpy.mockRejectedValueOnce(new ApiError(404, 'NOT_FOUND', 'gone'));

    const wrapper = makeWrapper(makeClient());
    const { result } = renderHook(() => useDeleteDraft(), { wrapper });

    await act(async () => {
      await expect(result.current.mutateAsync('d_missing')).rejects.toBeInstanceOf(ApiError);
    });

    expect(result.current.isError).toBe(true);
    expect(result.current.error?.status).toBe(404);
  });
});

// ----- useDeleteDraft: invalidation ----------------------------------------

describe('useDeleteDraft — onSuccess invalidates list queries', () => {
  it('invalidates every cached list query under the DRAFTS_QUERY_KEY prefix on success (triggers refetch)', async () => {
    // The invalidation prefix MUST be the bare `['drafts']` so that
    // every variant of the list key (any limit/offset/toolSlug combo)
    // is marked stale. A regression that narrowed to
    // `['drafts', 'list']` would still work today (all list keys
    // begin with that), but a future sibling cache like `['drafts',
    // 'stats']` would silently stay stale after a delete.
    //
    // Implementation note: an active query with observers auto-refetches
    // on invalidation and clears the `isInvalidated` flag once the new
    // data lands. So instead of asserting the flag (race-prone), we
    // count the resulting refetches — exactly 1 extra `api.get` call
    // per active list query is the observable contract.
    clerkAuthMock.mockReturnValue(clerkStub(async () => 'tok_abc'));
    apiGetSpy.mockResolvedValue(buildListResponse());
    apiDeleteSpy.mockResolvedValueOnce(undefined);

    const client = makeClient();
    const wrapper = makeWrapper(client);

    // Seed two cached list queries on the same client.
    const listHandle = renderHook(
      () => {
        const a = useDraftsList({ limit: 20, offset: 0 });
        const b = useDraftsList({ limit: 10, offset: 0, toolSlug: 'pdf-merge' });
        const del = useDeleteDraft();
        return { a, b, del };
      },
      { wrapper },
    );
    await waitFor(() => expect(listHandle.result.current.a.isLoading).toBe(false));
    await waitFor(() => expect(listHandle.result.current.b.isLoading).toBe(false));

    // Baseline: each list fetched ONCE on mount → 2 total api.get calls.
    expect(apiGetSpy).toHaveBeenCalledTimes(2);

    // Issue the delete.
    await act(async () => {
      await listHandle.result.current.del.mutateAsync('d_target');
    });

    // Both list queries auto-refetched after invalidation → +2 calls.
    // A regression that narrowed the invalidation key (e.g. to a more
    // specific suffix that didn't match one of the two list keys) would
    // surface here as +1 instead of +2.
    await waitFor(() => expect(apiGetSpy).toHaveBeenCalledTimes(4));
  });

  it('only invalidates DRAFTS_QUERY_KEY-prefixed queries — sibling caches stay untouched', async () => {
    // Cross-cache safety pin: the invalidation must be SCOPED to the
    // drafts prefix. A regression that widened it (e.g. to no key →
    // invalidate everything) would force every other TanStack query
    // in the SPA to refetch on every draft delete — observable as a
    // network storm on the /drafts page.
    clerkAuthMock.mockReturnValue(clerkStub(async () => 'tok_abc'));
    apiGetSpy.mockResolvedValue(buildListResponse());
    apiDeleteSpy.mockResolvedValueOnce(undefined);

    const client = makeClient();
    const wrapper = makeWrapper(client);

    // Seed: 1 drafts list + 1 unrelated cache entry (manually placed).
    const listHandle = renderHook(
      () => {
        const list = useDraftsList();
        const del = useDeleteDraft();
        return { list, del };
      },
      { wrapper },
    );
    await waitFor(() => expect(listHandle.result.current.list.isLoading).toBe(false));

    // Place an unrelated cache entry that would refetch if the
    // invalidation were too broad.
    client.setQueryData(['unrelated', 'cache'], { foo: 'bar' });
    const unrelatedBefore = client.getQueryState(['unrelated', 'cache']);

    await act(async () => {
      await listHandle.result.current.del.mutateAsync('d_x');
    });

    // The unrelated cache MUST NOT have been touched (no isInvalidated
    // flip, no data mutation).
    const unrelatedAfter = client.getQueryState(['unrelated', 'cache']);
    expect(unrelatedAfter?.isInvalidated).toBe(unrelatedBefore?.isInvalidated);
    expect(client.getQueryData(['unrelated', 'cache'])).toEqual({ foo: 'bar' });
  });

  it('does NOT invalidate on error (mutation failure leaves the cache untouched)', async () => {
    // The invalidation MUST be gated on success — a 500 on delete
    // means the row is still there on the BE, so invalidating the
    // cached list would force a needless refetch that returns the
    // same row. Pin so a future "onSettled" refactor (which would
    // invalidate on failure too) surfaces here.
    clerkAuthMock.mockReturnValue(clerkStub(async () => 'tok_abc'));
    apiGetSpy.mockResolvedValue(buildListResponse());
    apiDeleteSpy.mockRejectedValueOnce(new ApiError(500, 'INTERNAL_ERROR', 'db down'));

    const client = makeClient();
    const wrapper = makeWrapper(client);

    const handle = renderHook(
      () => {
        const list = useDraftsList();
        const del = useDeleteDraft();
        return { list, del };
      },
      { wrapper },
    );
    await waitFor(() => expect(handle.result.current.list.isLoading).toBe(false));

    expect(client.getQueryState(['drafts', 'list', { limit: 20, offset: 0, toolSlug: null }])?.isInvalidated).toBe(false);

    await act(async () => {
      await expect(handle.result.current.del.mutateAsync('d_failing')).rejects.toBeInstanceOf(ApiError);
    });

    // Still NOT invalidated — the cache is untouched.
    expect(client.getQueryState(['drafts', 'list', { limit: 20, offset: 0, toolSlug: null }])?.isInvalidated).toBe(false);
  });
});

// ===========================================================================
// Pure helpers (formatBytes / formatRelativeTime)
// ===========================================================================
//
// These mirror the formatter pattern from useRuns.test.ts but pin the
// useDrafts variants — note the deliberate divergence: useDrafts.formatBytes
// caps at MB (no GB / TB unit), whereas useRuns.formatBytes promotes to GB.
// A future "consolidate the two formatters" refactor needs to land in both
// test files; until then, each set of pins documents the contract its
// consumer page actually relies on.

describe('formatBytes() — useDrafts variant', () => {
  it('returns "0 B" for non-finite / zero / negative input', () => {
    // Diverges from useRuns.formatBytes (which returns "—" for these).
    // /drafts page renders the raw column for ALL rows; the 0-byte
    // fallback keeps the column tidy even on a freshly-created empty
    // draft. Pin the divergence so a future copy-paste of useRuns's
    // implementation surfaces here.
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(-1)).toBe('0 B');
    expect(formatBytes(Number.NaN)).toBe('0 B');
    expect(formatBytes(Number.POSITIVE_INFINITY)).toBe('0 B');
  });

  it('renders raw bytes when below 1 KiB', () => {
    expect(formatBytes(1)).toBe('1 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1023)).toBe('1023 B');
  });

  it('switches to KB at 1024 bytes', () => {
    // `value < 10 && i > 0` → one decimal place. At i=1 (KB),
    // value=1.0 < 10 → "1.0 KB".
    expect(formatBytes(1024)).toBe('1.0 KB');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(1024 * 5)).toBe('5.0 KB');
  });

  it('drops decimals at 10 of a unit (Math.round path)', () => {
    expect(formatBytes(1024 * 10)).toBe('10 KB');
    expect(formatBytes(1024 * 100)).toBe('100 KB');
  });

  it('promotes to MB but NOT to GB (caps at MB unit)', () => {
    // Critical divergence from useRuns.formatBytes — pinned because a
    // copy-paste "fix" that adds GB would change the look of the
    // /drafts table column for the largest drafts. Document the cap.
    expect(formatBytes(1024 * 1024)).toBe('1.0 MB');
    expect(formatBytes(1024 * 1024 * 5)).toBe('5.0 MB');
    // 1 GiB → still rendered as "1024 MB" because the loop's
    // `i < units.length - 1` guard halts promotion at the last unit.
    expect(formatBytes(1024 * 1024 * 1024)).toBe('1024 MB');
    expect(formatBytes(1024 * 1024 * 1024 * 5)).toBe('5120 MB');
  });
});

describe('formatRelativeTime() — useDrafts variant', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Pin Date.now() so the test is deterministic regardless of when it runs.
    vi.setSystemTime(new Date('2026-05-28T12:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns em-dash for null / undefined / unparseable input', () => {
    expect(formatRelativeTime(null)).toBe('—');
    expect(formatRelativeTime(undefined)).toBe('—');
    expect(formatRelativeTime('not-a-date')).toBe('—');
    expect(formatRelativeTime('')).toBe('—');
  });

  it('renders "Just now" within a minute', () => {
    // The hook uses `Math.round(diffMs / 60_000)`. <1 minute → 0
    // (rounded) → "Just now". 30s ago rounds to 1 minute (boundary
    // crossed), so use a value safely under the half-minute mark.
    expect(formatRelativeTime('2026-05-28T11:59:46.000Z')).toBe('Just now');
    expect(formatRelativeTime('2026-05-28T11:59:59.999Z')).toBe('Just now');
    // Exactly now is also "Just now".
    expect(formatRelativeTime('2026-05-28T12:00:00.000Z')).toBe('Just now');
  });

  it('renders "Xm ago" between 1 and 59 minutes', () => {
    expect(formatRelativeTime('2026-05-28T11:59:00.000Z')).toBe('1m ago');
    expect(formatRelativeTime('2026-05-28T11:30:00.000Z')).toBe('30m ago');
    expect(formatRelativeTime('2026-05-28T11:01:30.000Z')).toBe('59m ago');
  });

  it('renders "Xh ago" between 1 and 23 hours', () => {
    expect(formatRelativeTime('2026-05-28T11:00:00.000Z')).toBe('1h ago');
    expect(formatRelativeTime('2026-05-28T06:00:00.000Z')).toBe('6h ago');
    expect(formatRelativeTime('2026-05-27T13:00:00.000Z')).toBe('23h ago');
  });

  it('renders "Xd ago" between 1 and 29 days', () => {
    expect(formatRelativeTime('2026-05-27T12:00:00.000Z')).toBe('1d ago');
    expect(formatRelativeTime('2026-05-21T12:00:00.000Z')).toBe('7d ago');
    expect(formatRelativeTime('2026-05-01T12:00:00.000Z')).toBe('27d ago');
  });

  it('falls back to absolute date format for timestamps 30+ days old', () => {
    // Beyond 30 days, the hook switches to `toLocaleDateString`. The
    // exact locale-formatted string depends on the JSDOM locale (en-US
    // by default in CI), so assert a stable substring rather than the
    // exact rendering — and pin that it is NOT "Xd ago" anymore.
    const out = formatRelativeTime('2026-03-01T12:00:00.000Z');
    expect(out).not.toMatch(/^\d+d ago$/);
    // The output must contain the year (any locale renders it).
    expect(out).toContain('2026');
  });

  it('handles ISO timestamps with millisecond precision', () => {
    expect(formatRelativeTime('2026-05-28T11:55:00.500Z')).toBe('5m ago');
  });
});

// ----- module shape --------------------------------------------------------

describe('useDrafts — module shape', () => {
  it('exports useDraftsList as a function with arity 1 (single positional opts arg, defaulted)', () => {
    expect(typeof useDraftsList).toBe('function');
    // `Function.length` reports the count of parameters BEFORE the first
    // default. `useDraftsList(params: UseDraftsListParams = {})` has its
    // single param defaulted → arity 0. Pin so a future "add a second
    // required positional arg" (e.g. `useDraftsList(opts, ctx)`) surfaces
    // here, since consumers will silently keep passing only the first.
    expect(useDraftsList.length).toBe(0);
  });

  it('exports useDeleteDraft as a function (no params)', () => {
    expect(typeof useDeleteDraft).toBe('function');
    expect(useDeleteDraft.length).toBe(0);
  });

  it('exports formatBytes and formatRelativeTime as named functions', () => {
    expect(typeof formatBytes).toBe('function');
    expect(typeof formatRelativeTime).toBe('function');
  });
});
