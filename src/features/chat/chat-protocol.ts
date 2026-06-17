// chat-protocol — FE mirror of the WS wire protocol.
//
// Source of truth: nexvert-backend/src/durable-objects/chat-protocol.ts. Both
// directions are JSON envelopes with a discriminating `type`. Every `type` /
// `code` is a stable English-keyed identifier (NEVER localized copy) — the UI
// maps them to translations, per the repo i18n governance.

import type { ChatMessageDTO } from '@/lib/chatApi';

/** Server → client events (broadcast by the room Durable Object). */
export type ServerEvent =
  | { type: 'ready'; userId: string; roomId: string }
  | { type: 'message.created'; message: ChatMessageDTO }
  | { type: 'message.edited'; message: ChatMessageDTO }
  | { type: 'message.deleted'; messageId: string; roomId: string }
  | { type: 'presence'; userIds: string[] }
  | { type: 'typing'; userId: string; isTyping: boolean }
  | { type: 'read'; userId: string; lastReadAt: string }
  | { type: 'error'; code: string; message: string };

/** Client → server events. */
export type ClientEvent =
  | { type: 'typing.start' }
  | { type: 'typing.stop' }
  | { type: 'ping' };

/** Narrow an inbound frame to a ServerEvent; returns null on malformed input. */
export function parseServerEvent(raw: string): ServerEvent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const type = (parsed as { type?: unknown }).type;
  switch (type) {
    case 'ready':
    case 'message.created':
    case 'message.edited':
    case 'message.deleted':
    case 'presence':
    case 'typing':
    case 'read':
    case 'error':
      return parsed as ServerEvent;
    default:
      return null;
  }
}
