// realtime-notifications — lazy Supabase channel lifecycle. supabase-js is
// vi.mocked (the dynamic import resolves to the mock) and fetch is stubbed;
// NO live sockets, NO live API calls.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── supabase-js mock (captures channel wiring) ──────────────────────────────

type InsertHandler = (payload: { new: Record<string, unknown> }) => void;
type StatusHandler = (status: string) => void;

const captured: {
  createClientArgs: unknown[] | null;
  channelName: string | null;
  onArgs: unknown[] | null;
  insertHandler: InsertHandler | null;
  statusHandler: StatusHandler | null;
  removeChannel: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
  setAuth: ReturnType<typeof vi.fn>;
} = {
  createClientArgs: null,
  channelName: null,
  onArgs: null,
  insertHandler: null,
  statusHandler: null,
  removeChannel: vi.fn(),
  disconnect: vi.fn(),
  setAuth: vi.fn(),
};

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn((...args: unknown[]) => {
    captured.createClientArgs = args;
    const channel = {
      on: vi.fn((event: string, filter: unknown, handler: InsertHandler) => {
        captured.onArgs = [event, filter];
        captured.insertHandler = handler;
        return channel;
      }),
      subscribe: vi.fn((cb: StatusHandler) => {
        captured.statusHandler = cb;
        return channel;
      }),
    };
    return {
      channel: vi.fn((name: string) => {
        captured.channelName = name;
        return channel;
      }),
      removeChannel: captured.removeChannel,
      realtime: { setAuth: captured.setAuth, disconnect: captured.disconnect },
    };
  }),
}));

import {
  connectRealtimeNotifications,
  isRealtimeDisabledThisSession,
  __resetRealtimeForTests,
} from '@/lib/realtime-notifications';

const fetchMock = vi.fn();

function fakeJwt(sub: string, ttlSeconds = 600): string {
  const payload = btoa(JSON.stringify({ sub, exp: Math.floor(Date.now() / 1000) + ttlSeconds }));
  return `head.${payload}.sig`;
}

function tokenResponse(token: string): Response {
  return new Response(JSON.stringify({ success: true, data: { token } }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

beforeEach(() => {
  __resetRealtimeForTests();
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
  captured.createClientArgs = null;
  captured.channelName = null;
  captured.onArgs = null;
  captured.insertHandler = null;
  captured.statusHandler = null;
  captured.removeChannel.mockReset();
  captured.disconnect.mockReset();
  captured.setAuth.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('connectRealtimeNotifications', () => {
  it('is OFF for the session when the Supabase env vars are absent (no fetch)', async () => {
    const handle = await connectRealtimeNotifications({ onInsert: vi.fn() });
    expect(handle).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(isRealtimeDisabledThisSession()).toBe(true);
  });

  it('404 from the token endpoint → permanently off this session (no re-fetch)', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://x.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon');
    fetchMock.mockResolvedValue(new Response('nope', { status: 404, headers: { 'content-type': 'text/plain' } }));

    expect(await connectRealtimeNotifications({ onInsert: vi.fn() })).toBeNull();
    expect(isRealtimeDisabledThisSession()).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Second attempt short-circuits without touching the network.
    expect(await connectRealtimeNotifications({ onInsert: vi.fn() })).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('501 also flips the session kill switch', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://x.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon');
    fetchMock.mockResolvedValue(new Response('', { status: 501 }));
    expect(await connectRealtimeNotifications({ onInsert: vi.fn() })).toBeNull();
    expect(isRealtimeDisabledThisSession()).toBe(true);
  });

  it('a transient network error returns null WITHOUT disabling the session', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://x.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon');
    fetchMock.mockRejectedValue(new TypeError('offline'));
    expect(await connectRealtimeNotifications({ onInsert: vi.fn() })).toBeNull();
    expect(isRealtimeDisabledThisSession()).toBe(false);
  });

  it('happy path: subscribes a user-scoped INSERT channel and forwards rows', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://x.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon');
    fetchMock.mockResolvedValue(tokenResponse(fakeJwt('user-42')));

    const onInsert = vi.fn();
    const handle = await connectRealtimeNotifications({ onInsert });
    expect(handle).not.toBeNull();

    // The bridge token endpoint was consulted first.
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('/api/me/realtime-token');

    // Channel scoped to the bridged user id, INSERTs only.
    expect(captured.channelName).toBe('notifications:user-42');
    expect(captured.onArgs?.[0]).toBe('postgres_changes');
    expect(captured.onArgs?.[1]).toMatchObject({
      event: 'INSERT',
      schema: 'public',
      table: 'notifications',
      filter: 'user_id=eq.user-42',
    });

    // An INSERT event reaches the consumer with the raw row.
    captured.insertHandler?.({ new: { id: 'n1', title: 'hi' } });
    expect(onInsert).toHaveBeenCalledWith({ id: 'n1', title: 'hi' });

    // Dispose tears the socket down and stops forwarding.
    handle?.dispose();
    expect(captured.removeChannel).toHaveBeenCalled();
    expect(captured.disconnect).toHaveBeenCalled();
    captured.insertHandler?.({ new: { id: 'n2' } });
    expect(onInsert).toHaveBeenCalledTimes(1);
  });

  it('a dropped socket fires onDrop exactly once (silent fallback to polling)', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://x.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon');
    fetchMock.mockResolvedValue(tokenResponse(fakeJwt('user-42')));

    const onDrop = vi.fn();
    const handle = await connectRealtimeNotifications({ onInsert: vi.fn(), onDrop });
    expect(handle).not.toBeNull();

    captured.statusHandler?.('CHANNEL_ERROR');
    captured.statusHandler?.('CLOSED');
    expect(onDrop).toHaveBeenCalledTimes(1);
    // The drop did NOT poison the session — a later sign-in may reconnect.
    expect(isRealtimeDisabledThisSession()).toBe(false);
  });
});
