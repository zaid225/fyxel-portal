// Unit tests for the api.ts envelope-aware fetch wrapper (T-416; PRD-33 §4).
//
// Why this matters: every /api/* call in the portal routes through `api.{get,
// post,put,patch,delete}`. A regression here silently breaks every TanStack
// Query hook in the app:
//   - missing `session.expired` emit on 401 → stale sessions hang silently
//     and the user is left staring at a non-functional screen (PRD-13 §8).
//   - retry loop introduced anywhere → infinite-recovery flash that races
//     the signOut redirect (the in-file T-AUTH-10 audit explicitly forbids
//     adding retry logic here).
//   - non-2xx body misread → wrong `error.code` surfaces and downstream
//     hooks lose their narrow-error-code branching (e.g. usePermissions /
//     useCheckUser short-circuit on 401/403/404 via `err.status`).
//
// These tests pin the PRD-13 §4 envelope shape that the backend ships and
// the §8 stale-session recovery contract that listeners depend on.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { api, ApiError } from '@/lib/api';
import { eventBus } from '@/lib/eventBus';

/**
 * Build a fake JSON Response. `body` is JSON.stringify'd; pass `undefined`
 * (NOT undefined-as-value) for an empty body.
 */
function jsonResponse(
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function nonJsonResponse(status: number, body: string, headers: Record<string, string> = {}): Response {
  return new Response(body, {
    status,
    headers: { 'Content-Type': 'text/plain', ...headers },
  });
}

describe('ApiError', () => {
  it('constructs with status, code, and message', () => {
    const err = new ApiError(404, 'NOT_FOUND', 'Missing thing');
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe('ApiError');
    expect(err.status).toBe(404);
    expect(err.code).toBe('NOT_FOUND');
    expect(err.message).toBe('Missing thing');
    expect(err.requestId).toBeUndefined();
    expect(err.body).toBeUndefined();
  });

  it('preserves requestId and body when provided', () => {
    const body = { success: false, error: { code: 'X', message: 'm' } };
    const err = new ApiError(500, 'X', 'm', { requestId: 'req-1', body });
    expect(err.requestId).toBe('req-1');
    expect(err.body).toBe(body);
  });
});

describe('api wrapper — successful responses', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  it('GET returns parsed JSON body for 200 OK', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: true, value: 42 }));
    const result = await api.get<{ success: true; value: number }>('/api/thing');
    expect(result).toEqual({ success: true, value: 42 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.method).toBe('GET');
    expect(init.body).toBeUndefined();
  });

  it('POST serializes body as JSON and sets Content-Type', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: true }));
    await api.post('/api/thing', { name: 'x' });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.method).toBe('POST');
    expect(init.body).toBe(JSON.stringify({ name: 'x' }));
    const headers = init.headers as Record<string, string>;
    expect(headers['Content-Type']).toBe('application/json');
    expect(headers['Accept']).toBe('application/json');
  });

  it('204 No Content returns undefined without parsing body', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    const result = await api.delete('/api/thing');
    expect(result).toBeUndefined();
  });

  it('200 OK with non-JSON body returns undefined (rather than throwing)', async () => {
    fetchMock.mockResolvedValueOnce(nonJsonResponse(200, 'plain text body'));
    const result = await api.get('/api/thing');
    expect(result).toBeUndefined();
  });

  it('sets Authorization header when token is provided', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: true }));
    await api.get('/api/me', { token: 'clerk-jwt-abc' });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(headers['Authorization']).toBe('Bearer clerk-jwt-abc');
  });

  it('omits Authorization header when token is absent', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: true }));
    await api.get('/api/public');
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(headers['Authorization']).toBeUndefined();
  });

  it('omits Authorization header when token is explicitly null', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: true }));
    await api.get('/api/public', { token: null });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(headers['Authorization']).toBeUndefined();
  });

  it('merges caller-supplied headers with defaults', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: true }));
    await api.get('/api/thing', { headers: { 'X-Foo': 'bar' } });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(headers['X-Foo']).toBe('bar');
    expect(headers['Accept']).toBe('application/json');
  });

  it('always sets credentials: include', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: true }));
    await api.get('/api/thing');
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.credentials).toBe('include');
  });

  it('forwards AbortSignal to fetch', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: true }));
    const controller = new AbortController();
    await api.get('/api/thing', { signal: controller.signal });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.signal).toBe(controller.signal);
  });

  it('passes absolute http(s) URLs through unchanged', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: true }));
    await api.get('https://example.com/external');
    const [calledUrl] = fetchMock.mock.calls[0] as [string];
    expect(calledUrl).toBe('https://example.com/external');
  });

  it('routes relative paths through the API_BASE prefix (empty in tests)', async () => {
    // VITE_API_BASE_URL is unset under vitest → API_BASE === ''. The wrapper
    // still normalises leading slash, so both /a/b and a/b end at /a/b.
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: true }));
    await api.get('/api/me');
    const [calledUrl] = fetchMock.mock.calls[0] as [string];
    expect(calledUrl).toBe('/api/me');

    fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: true }));
    await api.get('api/me');
    const [calledUrl2] = fetchMock.mock.calls[1] as [string];
    expect(calledUrl2).toBe('/api/me');
  });
});

describe('api wrapper — method dispatch', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { success: true }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  it('api.get → GET', async () => {
    await api.get('/x');
    expect((fetchMock.mock.calls[0][1] as RequestInit).method).toBe('GET');
  });
  it('api.post → POST', async () => {
    await api.post('/x', { a: 1 });
    expect((fetchMock.mock.calls[0][1] as RequestInit).method).toBe('POST');
  });
  it('api.put → PUT', async () => {
    await api.put('/x', { a: 1 });
    expect((fetchMock.mock.calls[0][1] as RequestInit).method).toBe('PUT');
  });
  it('api.patch → PATCH', async () => {
    await api.patch('/x', { a: 1 });
    expect((fetchMock.mock.calls[0][1] as RequestInit).method).toBe('PATCH');
  });
  it('api.delete → DELETE without body', async () => {
    await api.delete('/x');
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.method).toBe('DELETE');
    expect(init.body).toBeUndefined();
  });
});

describe('api wrapper — error responses', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  it('4xx with error envelope throws ApiError with code + message', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(400, { success: false, error: { code: 'VALIDATION_ERROR', message: 'bad payload' } }),
    );
    await expect(api.post('/api/thing', {})).rejects.toMatchObject({
      name: 'ApiError',
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'bad payload',
    });
  });

  it('falls back to HTTP_ERROR code when error envelope is absent', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(500, { unexpected: 'shape' }));
    await expect(api.get('/api/thing')).rejects.toMatchObject({
      status: 500,
      code: 'HTTP_ERROR',
      message: 'Request failed (500)',
    });
  });

  it('non-JSON 400 throws ApiError with INVALID_RESPONSE code', async () => {
    fetchMock.mockResolvedValueOnce(nonJsonResponse(400, '<html>boom</html>'));
    await expect(api.get('/api/thing')).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_RESPONSE',
    });
  });

  it('200 with {success:false} envelope throws ApiError', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, { success: false, error: { code: 'BUSINESS_RULE', message: 'nope' } }),
    );
    await expect(api.get('/api/thing')).rejects.toMatchObject({
      status: 200,
      code: 'BUSINESS_RULE',
      message: 'nope',
    });
  });

  it('200 with {success:false} but missing error.code defaults to API_ERROR', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: false }));
    await expect(api.get('/api/thing')).rejects.toMatchObject({
      status: 200,
      code: 'API_ERROR',
    });
  });

  it('captures x-request-id header on ApiError', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        500,
        { success: false, error: { code: 'INTERNAL', message: 'oops' } },
        { 'x-request-id': 'req-xyz' },
      ),
    );
    await expect(api.get('/api/thing')).rejects.toMatchObject({
      requestId: 'req-xyz',
    });
  });

  it('preserves raw payload on ApiError.body for diagnostics', async () => {
    const payload = { success: false, error: { code: 'X', message: 'y' }, extra: 'context' };
    fetchMock.mockResolvedValueOnce(jsonResponse(400, payload));
    try {
      await api.get('/api/thing');
      throw new Error('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect((err as ApiError).body).toEqual(payload);
    }
  });

  it('network failure (fetch throws) becomes NETWORK_ERROR with status 0', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(api.get('/api/thing')).rejects.toMatchObject({
      name: 'ApiError',
      status: 0,
      code: 'NETWORK_ERROR',
      message: 'Failed to fetch',
    });
  });

  it('AbortError becomes ABORTED with status 0', async () => {
    // jsdom exposes DOMException; mock fetch rejection mirrors the real
    // shape `fetch()` returns when an AbortController cancels in flight.
    fetchMock.mockRejectedValueOnce(new DOMException('aborted', 'AbortError'));
    await expect(api.get('/api/thing')).rejects.toMatchObject({
      name: 'ApiError',
      status: 0,
      code: 'ABORTED',
      message: 'Request aborted',
    });
  });

  it('non-Error fetch rejection still surfaces as NETWORK_ERROR', async () => {
    fetchMock.mockRejectedValueOnce('something weird');
    await expect(api.get('/api/thing')).rejects.toMatchObject({
      status: 0,
      code: 'NETWORK_ERROR',
      message: 'Network error',
    });
  });
});

describe('api wrapper — session.expired event (PRD-13 §8 recovery contract)', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let handler: ReturnType<typeof vi.fn>;
  let unsubscribe: () => void;

  beforeEach(() => {
    fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    handler = vi.fn();
    unsubscribe = eventBus.on('session.expired', handler);
  });

  afterEach(() => {
    unsubscribe();
  });

  it('emits session.expired exactly once on HTTP 401', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(401, { success: false, error: { code: 'UNAUTHORIZED', message: 'Sign in again' } }),
    );
    await expect(api.get('/api/me')).rejects.toBeInstanceOf(ApiError);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith(
      expect.objectContaining({ pathAtExpiry: expect.any(String) }),
    );
  });

  it('emits session.expired on 200 + {success:false, error.code: UNAUTHORIZED}', async () => {
    // Some legacy endpoints return HTTP 200 with the failure baked into the
    // envelope; the wrapper must still recognise this as a session expiry.
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, { success: false, error: { code: 'UNAUTHORIZED', message: 'stale token' } }),
    );
    await expect(api.get('/api/me')).rejects.toBeInstanceOf(ApiError);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('does NOT emit session.expired for 403 (permission denied is not a session issue)', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(403, { success: false, error: { code: 'FORBIDDEN', message: 'no access' } }),
    );
    await expect(api.get('/api/admin/thing')).rejects.toBeInstanceOf(ApiError);
    expect(handler).not.toHaveBeenCalled();
  });

  it('does NOT emit session.expired for 404 or 5xx', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(404, { success: false, error: { code: 'NOT_FOUND', message: 'missing' } }),
    );
    await expect(api.get('/api/missing')).rejects.toBeInstanceOf(ApiError);

    fetchMock.mockResolvedValueOnce(
      jsonResponse(500, { success: false, error: { code: 'INTERNAL', message: 'boom' } }),
    );
    await expect(api.get('/api/boom')).rejects.toBeInstanceOf(ApiError);

    expect(handler).not.toHaveBeenCalled();
  });

  it('does NOT retry on 401 — fetch is called exactly once', async () => {
    // Load-bearing invariant of the T-AUTH-10 audit: retry on 401 would
    // race against the recovery toast/signOut and re-fire the toast
    // repeatedly. Pin "exactly one fetch per request".
    fetchMock.mockResolvedValueOnce(
      jsonResponse(401, { success: false, error: { code: 'UNAUTHORIZED', message: 'gone' } }),
    );
    await expect(api.get('/api/me')).rejects.toBeInstanceOf(ApiError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
