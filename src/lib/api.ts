// Minimal fetch wrapper for the Nexvert backend (T-32 prep).
//
// Envelope-aware: every successful Nexvert backend response is shaped
//   { success: true, ... }            // (data inlined per route)
// and every error is
//   { success: false, error: { code, message }, requestId? }
//
// This wrapper:
//   - Sets Authorization: Bearer <token> when provided
//   - Throws `ApiError` (with code, status, requestId) on non-2xx OR `success:false`
//   - Returns the parsed JSON body otherwise
//   - Emits `session.expired` on the eventBus when a response carries 401 or
//     error.code === 'UNAUTHORIZED' (T-AUTH-09; PRD-13 §8). Listeners (the
//     `useSessionExpiry` hook mounted once at the App level) decide whether
//     to react based on the current route — public routes ignore the event.
//
// Sketch-portal had a fancier api helper (axios + interceptors + retries +
// CSRF). For Batch 01 we ship the smallest correct surface and grow it as
// needed in later batches.
//
// ──────────────────────────────────────────────────────────────────────────
// T-AUTH-10 AUDIT (PRD-13 §8 — "Why we don't auto-refresh the Clerk token
// here: ... Auto-retrying would loop."):
//
//   This wrapper performs EXACTLY ONE `fetch()` per `request()` invocation.
//   There is no internal retry loop, no exponential backoff, no axios-style
//   response interceptor that re-fires the request. A 401 (or any other
//   non-2xx) results in a single `session.expired` emit (when applicable)
//   followed by an `ApiError` throw — the caller sees one failure, not N.
//
//   This is load-bearing: §8 designs the stale-session recovery flow around
//   the assumption that ONE 401 = ONE recovery cycle (toast → signOut →
//   queryClient.clear() → location.assign('/login?from=...')). If this
//   wrapper ever retries a 401, the recovery toast fires repeatedly, the
//   in-flight signOut races against the retried fetch, and the user can be
//   redirected mid-recovery — exactly the loop §8 warns against.
//
//   DO NOT add retry logic here. If retry is ever needed (e.g. for 5xx on
//   idempotent reads), gate it strictly on `res.status >= 500 && method
//   === 'GET'` and explicitly bail on 401/403/UNAUTHORIZED before the
//   first retry attempt — never inside a generic "retry on failure" branch.
//
//   The TanStack Query layer above this wrapper does carry a global
//   `retry: 1` default (main.tsx). Per-hook opt-outs in usePermissions /
//   useCheckUser already short-circuit on 401/403/404. New queries that
//   call protected endpoints MUST follow the same pattern (`retry: (n,
//   err) => err.status === 401 || err.status === 403 ? false : n < 1`) or
//   they will re-fire the 401 once and double-toast the user. Search for
//   `retry: (failureCount` in the hooks/ directory for the canonical shape.
// ──────────────────────────────────────────────────────────────────────────

import { eventBus } from './eventBus';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

/**
 * Capture the path the user was on when the auth failure landed, so the
 * post-recovery sign-in can deep-link back via `/login?from=<path>`.
 * Includes querystring; strips hash (login routes don't preserve hashes).
 */
function currentPathForExpiry(): string {
  if (typeof window === 'undefined') return '/';
  return window.location.pathname + window.location.search;
}

export class ApiError extends Error {
  status: number;
  code: string;
  requestId?: string;
  body?: unknown;

  constructor(status: number, code: string, message: string, opts: { requestId?: string; body?: unknown } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.requestId = opts.requestId;
    this.body = opts.body;
  }
}

interface RequestOptions {
  /** Bearer token (Clerk JWT). If omitted, no Authorization header is sent. */
  token?: string | null;
  /** Abort signal for cancellation. */
  signal?: AbortSignal;
  /** Extra headers. */
  headers?: Record<string, string>;
}

function url(path: string): string {
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  return `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
}

async function request<T>(method: string, path: string, body?: unknown, opts: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(opts.headers ?? {}),
  };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (opts.token) headers['Authorization'] = `Bearer ${opts.token}`;

  let res: Response;
  try {
    res = await fetch(url(path), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'include',
      signal: opts.signal,
    });
  } catch (err) {
    // Network error / abort
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError(0, 'ABORTED', 'Request aborted');
    }
    throw new ApiError(0, 'NETWORK_ERROR', err instanceof Error ? err.message : 'Network error');
  }

  const requestId = res.headers.get('x-request-id') ?? undefined;

  // Empty body OK (204 etc.)
  if (res.status === 204) return undefined as T;

  let payload: unknown;
  try {
    payload = await res.json();
  } catch {
    if (res.ok) return undefined as T;
    throw new ApiError(res.status, 'INVALID_RESPONSE', `Non-JSON response (${res.status})`, { requestId });
  }

  if (!res.ok) {
    const p = payload as { error?: { code?: string; message?: string } } | undefined;
    const code = p?.error?.code ?? 'HTTP_ERROR';
    const message = p?.error?.message ?? `Request failed (${res.status})`;
    if (res.status === 401 || code === 'UNAUTHORIZED') {
      eventBus.emit('session.expired', { pathAtExpiry: currentPathForExpiry() });
    }
    throw new ApiError(res.status, code, message, { requestId, body: payload });
  }

  const p = payload as { success?: boolean; error?: { code?: string; message?: string } } | undefined;
  if (p && p.success === false) {
    const code = p.error?.code ?? 'API_ERROR';
    const message = p.error?.message ?? 'API returned success:false';
    if (code === 'UNAUTHORIZED') {
      eventBus.emit('session.expired', { pathAtExpiry: currentPathForExpiry() });
    }
    throw new ApiError(res.status, code, message, { requestId, body: payload });
  }

  return payload as T;
}

export const api = {
  get: <T>(path: string, opts?: RequestOptions) => request<T>('GET', path, undefined, opts),
  post: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>('POST', path, body, opts),
  put: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>('PUT', path, body, opts),
  patch: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>('PATCH', path, body, opts),
  delete: <T>(path: string, opts?: RequestOptions) => request<T>('DELETE', path, undefined, opts),
};
