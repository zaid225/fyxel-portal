// useChatSocket — native WebSocket hook for a single chat room.
//
// Connects to `GET /api/chat/rooms/:roomId/ws` (the worker upgrades it to the
// room's Durable Object). Handles the four live event families from
// chat-protocol.ts (`message.*`, `presence`, `typing`, `read`) and exposes a
// `sendTyping()` for the composer.
//
// AUTH (header-less upgrade): browsers can't set an `Authorization` header on a
// WebSocket handshake. The only header the browser lets us control is
// `Sec-WebSocket-Protocol`, set via the `WebSocket` constructor's second arg.
// We therefore carry the Clerk token BOTH as a `Sec-WebSocket-Protocol`
// subprotocol (`['bearer', '<jwt>']`) AND as a `?token=` query param, so the
// backend can adopt whichever channel it wires up for WS auth. (The current
// `clerkAuth` middleware only reads the `Authorization` header — authenticating
// the chat WS upgrade is a one-line backend follow-up to read the token from
// one of these two channels. Until then the socket layer degrades to the REST
// path + manual reconnect, and the UI still works without live updates.)
//
// RECONNECT: exponential backoff with jitter, capped, reset on a clean open.
// Reconnect pauses while the tab is hidden (visibilitychange) and resumes —
// plus an immediate reconnect — when the tab/network returns, so a backgrounded
// room doesn't burn reconnect attempts. A heartbeat `ping` every 25s keeps the
// DO socket from idling out.

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth as useClerkAuth } from '@clerk/clerk-react';
import { parseServerEvent, type ServerEvent } from './chat-protocol';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

const BASE_BACKOFF_MS = 1000;
const MAX_BACKOFF_MS = 30_000;
const HEARTBEAT_MS = 25_000;

export type ChatSocketStatus = 'connecting' | 'open' | 'closed' | 'reconnecting';

interface UseChatSocketArgs {
  roomId: string | null;
  /** Invoked for every well-formed server event. Keep it stable (useCallback). */
  onEvent: (event: ServerEvent) => void;
  /** Disable the socket entirely (e.g. WS not provisioned). */
  enabled?: boolean;
}

interface UseChatSocketResult {
  status: ChatSocketStatus;
  /** Send a typing.start / typing.stop frame (no-op when not open). */
  sendTyping: (isTyping: boolean) => void;
}

function buildWsUrl(roomId: string, token: string | null): string {
  // API_BASE may be empty (same-origin) or an absolute http(s) origin.
  const httpBase = API_BASE || (typeof window !== 'undefined' ? window.location.origin : '');
  const url = new URL(`${httpBase}/api/chat/rooms/${roomId}/ws`);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  if (token) url.searchParams.set('token', token);
  return url.toString();
}

export function useChatSocket({ roomId, onEvent, enabled = true }: UseChatSocketArgs): UseChatSocketResult {
  const { getToken } = useClerkAuth();
  const [status, setStatus] = useState<ChatSocketStatus>('closed');

  const socketRef = useRef<WebSocket | null>(null);
  const attemptRef = useRef(0);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heartbeatTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const closedByUsRef = useRef(false);
  // Keep the latest onEvent without forcing a reconnect when the callback identity changes.
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  const clearTimers = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (heartbeatTimerRef.current) {
      clearInterval(heartbeatTimerRef.current);
      heartbeatTimerRef.current = null;
    }
  }, []);

  const connect = useCallback(async () => {
    if (!roomId || !enabled || typeof window === 'undefined') return;
    closedByUsRef.current = false;

    let token: string | null = null;
    try {
      token = await getToken();
    } catch {
      token = null;
    }
    // The effect may have torn down while awaiting the token.
    if (closedByUsRef.current) return;

    setStatus(attemptRef.current === 0 ? 'connecting' : 'reconnecting');

    let ws: WebSocket;
    try {
      // `['bearer', token]` rides as Sec-WebSocket-Protocol — the only
      // browser-settable header on a WS handshake. The query `?token=` is the
      // fallback channel. See file header.
      const protocols = token ? ['bearer', token] : undefined;
      ws = new WebSocket(buildWsUrl(roomId, token), protocols);
    } catch {
      scheduleReconnect();
      return;
    }
    socketRef.current = ws;

    ws.onopen = () => {
      attemptRef.current = 0;
      setStatus('open');
      // Heartbeat keeps the DO socket warm.
      heartbeatTimerRef.current = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'ping' }));
      }, HEARTBEAT_MS);
    };

    ws.onmessage = (ev) => {
      if (typeof ev.data !== 'string') return;
      const event = parseServerEvent(ev.data);
      if (event) onEventRef.current(event);
    };

    ws.onerror = () => {
      // `onclose` always follows; reconnect is scheduled there.
    };

    ws.onclose = () => {
      if (heartbeatTimerRef.current) {
        clearInterval(heartbeatTimerRef.current);
        heartbeatTimerRef.current = null;
      }
      socketRef.current = null;
      if (closedByUsRef.current) {
        setStatus('closed');
        return;
      }
      scheduleReconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, enabled, getToken]);

  const scheduleReconnect = useCallback(() => {
    if (closedByUsRef.current) return;
    // Don't churn reconnects while the tab is hidden — resume on visibility.
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      setStatus('reconnecting');
      return;
    }
    setStatus('reconnecting');
    const attempt = attemptRef.current++;
    const backoff = Math.min(BASE_BACKOFF_MS * 2 ** attempt, MAX_BACKOFF_MS);
    const jitter = Math.random() * 0.3 * backoff;
    reconnectTimerRef.current = setTimeout(() => void connect(), backoff + jitter);
  }, [connect]);

  const sendTyping = useCallback((isTyping: boolean) => {
    const ws = socketRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: isTyping ? 'typing.start' : 'typing.stop' }));
    }
  }, []);

  // Lifecycle: (re)connect when the room or enabled flag changes.
  useEffect(() => {
    if (!roomId || !enabled) {
      setStatus('closed');
      return;
    }
    attemptRef.current = 0;
    void connect();
    return () => {
      closedByUsRef.current = true;
      clearTimers();
      const ws = socketRef.current;
      socketRef.current = null;
      if (ws) {
        ws.onclose = null; // suppress the reconnect path on intentional close
        try {
          ws.close(1000, 'unmount');
        } catch {
          /* already closing */
        }
      }
      setStatus('closed');
    };
  }, [roomId, enabled, connect, clearTimers]);

  // Resume immediately when the tab/network returns, instead of waiting out
  // the backoff. prefers-reduced-motion is irrelevant here (no animation).
  useEffect(() => {
    if (!roomId || !enabled) return;
    const onWake = () => {
      if (document.visibilityState !== 'visible') return;
      if (socketRef.current || closedByUsRef.current) return;
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      attemptRef.current = 0;
      void connect();
    };
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('online', onWake);
    return () => {
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('online', onWake);
    };
  }, [roomId, enabled, connect]);

  return { status, sendTyping };
}
