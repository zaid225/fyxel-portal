// Shared backend fetch for client-side runners (ai-runner, proxy-runner).
//
// Why this exists: runners historically did `fetch('/api/...')` with a RELATIVE
// path, which only worked because the Vite dev server proxies /api → :8787. On
// the deployed Cloudflare Pages SPA there is NO proxy, so a relative /api/* hits
// the static host and returns index.html (text/html) via the SPA `_redirects`
// fallback — which the runners then mis-read as "backend not deployed" and the
// UI shows "AI runtime not ready". This helper prepends VITE_API_BASE_URL (the
// absolute fyxel-backend origin) so the call reaches the real Worker, and
// attaches the Clerk session JWT when the user is signed in (so authenticated
// runs are attributed to the user's plan/quota; anonymous still works for free
// tools via the backend's optionalClerkAuth).

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

/** Absolute backend URL for an `/api/...` path. */
export function backendUrl(path: string): string {
  return `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
}

/** Best-effort Clerk session token (null when signed-out / Clerk not loaded). */
async function clerkToken(): Promise<string | null> {
  try {
    const clerk = (globalThis as { Clerk?: { session?: { getToken?: () => Promise<string | null> } } }).Clerk;
    return (await clerk?.session?.getToken?.()) ?? null;
  } catch {
    return null;
  }
}

export interface BackendFetchInit {
  method: string;
  /** JSON-serialized into the body; sets Content-Type automatically. */
  jsonBody?: unknown;
  /**
   * Raw body (e.g. FormData for multipart uploads) forwarded verbatim. When a
   * FormData is passed, Content-Type is intentionally NOT set so the browser
   * adds the correct multipart boundary. Ignored when `jsonBody` is present.
   */
  body?: BodyInit;
  signal?: AbortSignal;
}

/**
 * Fetch a fyxel-backend `/api/...` endpoint with the correct absolute origin
 * and (when available) the Clerk bearer token. Returns the raw Response so
 * callers keep their own envelope/error handling.
 */
export async function backendFetch(path: string, init: BackendFetchInit): Promise<Response> {
  const headers: Record<string, string> = {};
  if (init.jsonBody !== undefined) headers['Content-Type'] = 'application/json';
  const token = await clerkToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const body: BodyInit | undefined =
    init.jsonBody !== undefined ? JSON.stringify(init.jsonBody) : init.body;
  return fetch(backendUrl(path), {
    method: init.method,
    headers,
    body,
    signal: init.signal,
  });
}
