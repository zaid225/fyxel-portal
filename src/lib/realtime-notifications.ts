// Supabase Realtime delivery channel for in-app notifications — the ONE
// approved exception to the repo's "no Supabase realtime" rule (PRD-23
// amendment 2026-07-13, mirrored in CLAUDE.md's "Do not introduce" row).
//
// Design constraints (spec §3.2):
//   • LAZY: `@supabase/supabase-js` is loaded via dynamic import() only when
//     the channel is actually enabled — the main bundle never carries it.
//   • BRIDGED AUTH: the Worker mints a short-lived Supabase JWT from the
//     Clerk session (GET /api/me/realtime-token). RLS on public.notifications
//     matches the bridged user-id claim; the anon key alone reads nothing.
//   • FEATURE-DETECTED: a 404/501 from the token endpoint (backend slice not
//     deployed) turns the channel PERMANENTLY OFF for this session — no
//     retry storm, and polling remains the delivery path.
//   • DEGRADATION: a dropped socket is silently surfaced via onDrop so the
//     provider keeps polling — freshness cost only, never correctness.
//
// Token refresh: the bridge JWT is short-lived (≤15 min). We schedule a
// refresh ~60s before expiry; supabase-js re-reads the token through the
// `accessToken` callback and we push it to the live socket via
// `realtime.setAuth()`. A failed refresh disposes the channel (→ polling).

import { backendFetch } from '@/lib/runners/backend-fetch';

export interface RealtimeNotificationsHandle {
  /** Tear down the channel + timers. Idempotent. */
  dispose: () => void;
}

export interface ConnectRealtimeOptions {
  /** Fired with the RAW inserted `public.notifications` row (snake_case). */
  onInsert: (row: Record<string, unknown>) => void;
  /** Fired once when the socket drops / auth refresh fails (→ keep polling). */
  onDrop?: () => void;
}

interface BridgeToken {
  token: string;
  /** ISO expiry; absent → derived from the JWT `exp` claim; absent → 10 min. */
  expiresAt: string | null;
  /** The user id RLS filters on; absent → derived from the JWT `sub` claim. */
  userId: string | null;
}

const REFRESH_SAFETY_MS = 60_000;
const DEFAULT_TTL_MS = 10 * 60_000;
const MAX_TTL_MS = 14 * 60_000; // always refresh before the 15-min ceiling

/** Sticky per-session kill switch — set on 404/501 (endpoint not deployed). */
let disabledThisSession = false;

/** True once the token endpoint feature-detected as missing this session. */
export function isRealtimeDisabledThisSession(): boolean {
  return disabledThisSession;
}

/** Test-only reset. */
export function __resetRealtimeForTests(): void {
  disabledThisSession = false;
}

function supabaseEnv(): { url: string; anonKey: string } | null {
  const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? '';
  const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? '';
  if (!url || !anonKey) return null;
  return { url, anonKey };
}

/** Decode a JWT payload without verifying (we only read exp/sub client-side). */
function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const part = token.split('.')[1];
    if (!part) return null;
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(b64)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * Fetch the bridged Supabase JWT. Returns null when unavailable; flips the
 * session kill switch on 404/501 (route not deployed → off for good).
 */
async function fetchBridgeToken(): Promise<BridgeToken | null> {
  let res: Response;
  try {
    res = await backendFetch('/api/me/realtime-token', { method: 'GET' });
  } catch {
    return null; // network blip — not a feature-detect
  }
  if (res.status === 404 || res.status === 501) {
    disabledThisSession = true;
    return null;
  }
  const ct = res.headers.get('content-type') ?? '';
  if (!res.ok || !ct.includes('application/json')) {
    // SPA-fallback HTML also means "not deployed".
    if (!ct.includes('application/json')) disabledThisSession = true;
    return null;
  }
  let body: { success?: boolean; data?: unknown; error?: { code?: string } | string };
  try {
    body = (await res.json()) as typeof body;
  } catch {
    return null;
  }
  const errCode = typeof body.error === 'string' ? body.error : body.error?.code;
  if (body.success === false || errCode === 'NOT_IMPLEMENTED') {
    if (errCode === 'NOT_IMPLEMENTED') disabledThisSession = true;
    return null;
  }
  const data = (body.data ?? body) as Record<string, unknown>;
  const token = typeof data.token === 'string' ? data.token : null;
  if (!token) return null;
  return {
    token,
    expiresAt: typeof data.expiresAt === 'string' ? data.expiresAt : null,
    userId: typeof data.userId === 'string' ? data.userId : null,
  };
}

function tokenTtlMs(bridge: BridgeToken): number {
  if (bridge.expiresAt) {
    const t = Date.parse(bridge.expiresAt);
    if (Number.isFinite(t)) return t - Date.now();
  }
  const payload = decodeJwtPayload(bridge.token);
  const exp = payload && typeof payload.exp === 'number' ? payload.exp : null;
  if (exp) return exp * 1000 - Date.now();
  return DEFAULT_TTL_MS;
}

function tokenUserId(bridge: BridgeToken): string | null {
  if (bridge.userId) return bridge.userId;
  const payload = decodeJwtPayload(bridge.token);
  const sub = payload && typeof payload.sub === 'string' ? payload.sub : null;
  return sub;
}

/**
 * Open the realtime channel. Resolves to a handle, or null when the channel
 * is unavailable (env not configured / endpoint missing / no user id) — the
 * caller keeps polling either way.
 */
export async function connectRealtimeNotifications(
  opts: ConnectRealtimeOptions,
): Promise<RealtimeNotificationsHandle | null> {
  if (disabledThisSession) return null;
  const env = supabaseEnv();
  if (!env) {
    // No Supabase project wired into this deploy — off for the session.
    disabledThisSession = true;
    return null;
  }

  const bridge = await fetchBridgeToken();
  if (!bridge) return null;
  const userId = tokenUserId(bridge);
  if (!userId) return null;

  // Only now do we pay for the supabase-js chunk (lazy, code-split).
  const { createClient } = await import('@supabase/supabase-js');

  let disposed = false;
  let dropped = false;
  let currentToken = bridge.token;
  let refreshTimer: number | null = null;

  const client = createClient(env.url, env.anonKey, {
    // The bridged Clerk→Supabase JWT is the ONLY auth this client uses; we
    // never touch supabase auth storage (no gotrue session on our domain).
    accessToken: async () => currentToken,
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const drop = () => {
    if (dropped || disposed) return;
    dropped = true;
    opts.onDrop?.();
    dispose();
  };

  const scheduleRefresh = (ttlMs: number) => {
    const delay = Math.max(30_000, Math.min(ttlMs, MAX_TTL_MS) - REFRESH_SAFETY_MS);
    refreshTimer = window.setTimeout(() => {
      void (async () => {
        if (disposed) return;
        const next = await fetchBridgeToken();
        if (!next || disposed) {
          drop(); // can't keep the socket authorized → fall back to polling
          return;
        }
        currentToken = next.token;
        try {
          await client.realtime.setAuth(currentToken);
        } catch {
          drop();
          return;
        }
        scheduleRefresh(tokenTtlMs(next));
      })();
    }, delay);
  };

  const channel = client
    .channel(`notifications:${userId}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
      (payload: { new: Record<string, unknown> }) => {
        if (!disposed) opts.onInsert(payload.new);
      },
    )
    .subscribe((status: string) => {
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') drop();
    });

  scheduleRefresh(tokenTtlMs(bridge));

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (refreshTimer !== null) window.clearTimeout(refreshTimer);
    try {
      void client.removeChannel(channel);
    } catch {
      // teardown is best-effort
    }
    try {
      client.realtime.disconnect();
    } catch {
      // teardown is best-effort
    }
  }

  return { dispose };
}
