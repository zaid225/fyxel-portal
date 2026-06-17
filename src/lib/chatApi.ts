// chatApi — typed surface over the Team-plan chat backend (`/api/chat/*`).
//
// Backend lives in nexvert-backend/src/routes/chat/* and is **authed +
// active-org + Team-plan gated**: every path returns HTTP 404 for non-Team
// callers (existence-hiding, NOT 403). The FE therefore treats a 404 on
// `GET /api/chat/rooms` as "hide chat entirely" (see useChatGate), never as an
// upgrade wall.
//
// Wire conventions (verified against the route handlers):
//   - Every success response is `{ success: true, data: {…} }`.
//   - Message DTOs are the SAME shape over REST and the WS broadcast
//     (chat-protocol.ts `ChatMessageDTO`), so a `message.created` socket event
//     can be applied to the cached list without a refetch.
//   - List pagination is **keyset, newest-first**: pass `?before=<cursor>` +
//     `?limit=`; the response carries `next_cursor` (null ⇒ no older page).
//     NOTE the param is `before`, not `cursor`.
//   - Attachments: POST `…/attachments/presign` → `{ upload_url, r2_key }`,
//     PUT the bytes to `upload_url` (echo the file Content-Type — same as the
//     mediaApi R2 pattern), then echo the descriptor back on message-create as
//     `attachments[].{ r2_key, filename, content_type, size_bytes }`.
//   - Mark-as-read is `POST /rooms/:id/messages/:messageId/read`.
//
// All calls attach the Clerk bearer token via the shared `api` wrapper exactly
// like every other authed portal call (see useComments / useMeProfile).

import { api } from './api';

// ── DTOs (mirror nexvert-backend/src/durable-objects/chat-protocol.ts +
//    services/chat/repo.ts) ────────────────────────────────────────────────

export interface ChatAttachmentDTO {
  id: string;
  filename: string;
  content_type: string;
  size_bytes: number;
  /** Short-lived signed download URL (minted per-response, may be absent). */
  download_url?: string;
}

export interface ChatMessageDTO {
  id: string;
  room_id: string;
  sender_user_id: string;
  /** Null on a tombstone (soft-deleted) — render a "deleted" placeholder. */
  body: string | null;
  created_at: string;
  edited_at: string | null;
  deleted_at: string | null;
  attachments: ChatAttachmentDTO[];
}

export interface RoomListItem {
  id: string;
  name: string;
  created_by: string;
  created_at: string;
  archived_at: string | null;
  unread_count: number;
}

export interface RoomDetail {
  id: string;
  name: string;
  organization_id: string;
  created_by: string;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

export type ChatParticipantRole = 'owner' | 'member';

export interface ParticipantListItem {
  user_id: string;
  role: ChatParticipantRole;
  joined_at: string;
  last_read_at: string | null;
  email: string;
  first_name: string | null;
  last_name: string | null;
}

/** A single attachment the client uploaded via presign, echoed on send. */
export interface MessageAttachmentInput {
  r2_key: string;
  filename: string;
  content_type: string;
  size_bytes: number;
}

// ── Response envelopes ──────────────────────────────────────────────────────

interface RoomsListResponse {
  success: true;
  data: { rooms: RoomListItem[] };
}
interface RoomResponse {
  success: true;
  data: { room: RoomDetail };
}
interface ParticipantsResponse {
  success: true;
  data: { participants: ParticipantListItem[] };
}
interface MessagesPageResponse {
  success: true;
  data: { messages: ChatMessageDTO[]; next_cursor: string | null };
}
interface MessageResponse {
  success: true;
  data: { message: ChatMessageDTO };
}
interface PresignResponse {
  success: true;
  data: { upload_url: string; r2_key: string; expires_at: string; max_size: number };
}
interface ReadResponse {
  success: true;
  data: { last_read_at: string };
}

type Auth = { token: string | null; signal?: AbortSignal };

// ── Rooms ───────────────────────────────────────────────────────────────────

export async function listRooms(auth: Auth): Promise<RoomListItem[]> {
  const res = await api.get<RoomsListResponse>('/api/chat/rooms', auth);
  return res.data.rooms;
}

export async function createRoom(name: string, auth: Auth): Promise<RoomDetail> {
  const res = await api.post<RoomResponse>('/api/chat/rooms', { name }, auth);
  return res.data.room;
}

export async function getRoom(roomId: string, auth: Auth): Promise<RoomDetail> {
  const res = await api.get<RoomResponse>(`/api/chat/rooms/${roomId}`, auth);
  return res.data.room;
}

export async function renameRoom(roomId: string, name: string, auth: Auth): Promise<RoomDetail> {
  const res = await api.patch<RoomResponse>(`/api/chat/rooms/${roomId}`, { name }, auth);
  return res.data.room;
}

export async function deleteRoom(roomId: string, auth: Auth): Promise<void> {
  await api.delete<{ success: true }>(`/api/chat/rooms/${roomId}`, auth);
}

export async function listParticipants(roomId: string, auth: Auth): Promise<ParticipantListItem[]> {
  const res = await api.get<ParticipantsResponse>(`/api/chat/rooms/${roomId}/participants`, auth);
  return res.data.participants;
}

// ── Messages (keyset paginated, newest-first) ────────────────────────────────

export interface MessagesPage {
  messages: ChatMessageDTO[];
  next_cursor: string | null;
}

export async function listMessages(
  roomId: string,
  opts: { before?: string | null; limit?: number },
  auth: Auth,
): Promise<MessagesPage> {
  const qs = new URLSearchParams();
  if (opts.before) qs.set('before', opts.before);
  if (opts.limit) qs.set('limit', String(opts.limit));
  const query = qs.toString();
  const res = await api.get<MessagesPageResponse>(
    `/api/chat/rooms/${roomId}/messages${query ? `?${query}` : ''}`,
    auth,
  );
  return { messages: res.data.messages, next_cursor: res.data.next_cursor };
}

export async function sendMessage(
  roomId: string,
  body: { body: string; attachments?: MessageAttachmentInput[] },
  auth: Auth & { idempotencyKey?: string },
): Promise<ChatMessageDTO> {
  const headers = auth.idempotencyKey ? { 'Idempotency-Key': auth.idempotencyKey } : undefined;
  const res = await api.post<MessageResponse>(`/api/chat/rooms/${roomId}/messages`, body, {
    token: auth.token,
    signal: auth.signal,
    headers,
  });
  return res.data.message;
}

export async function editMessage(messageId: string, body: string, auth: Auth): Promise<ChatMessageDTO> {
  const res = await api.patch<MessageResponse>(`/api/chat/messages/${messageId}`, { body }, auth);
  return res.data.message;
}

export async function deleteMessage(messageId: string, auth: Auth): Promise<void> {
  await api.delete<{ success: true }>(`/api/chat/messages/${messageId}`, auth);
}

/** Advance the caller's read marker to `messageId` (drives unread counts). */
export async function markRead(roomId: string, messageId: string, auth: Auth): Promise<string> {
  const res = await api.post<ReadResponse>(
    `/api/chat/rooms/${roomId}/messages/${messageId}/read`,
    undefined,
    auth,
  );
  return res.data.last_read_at;
}

// ── Attachments (presign → PUT → echo descriptor on send) ────────────────────

export interface PresignResult {
  uploadUrl: string;
  r2Key: string;
  expiresAt: string;
  maxSize: number;
}

export async function presignAttachment(
  roomId: string,
  file: { filename: string; content_type: string; size_bytes: number },
  auth: Auth,
): Promise<PresignResult> {
  const res = await api.post<PresignResponse>(
    `/api/chat/rooms/${roomId}/attachments/presign`,
    file,
    auth,
  );
  return {
    uploadUrl: res.data.upload_url,
    r2Key: res.data.r2_key,
    expiresAt: res.data.expires_at,
    maxSize: res.data.max_size,
  };
}

/** PUT the raw bytes to the presigned R2 URL (echoes Content-Type, per the
 *  mediaApi R2 upload pattern). Throws on a non-2xx so callers can surface a
 *  retryable error. */
export async function uploadAttachmentBytes(uploadUrl: string, file: File): Promise<void> {
  const res = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
    body: file,
  });
  if (!res.ok) throw new Error(`attachment upload failed (${res.status})`);
}

/** Per-attachment ceiling enforced by the backend (25 MB). Mirror it here so
 *  the composer can reject oversize files before a wasted presign roundtrip. */
export const CHAT_ATTACHMENT_MAX_BYTES = 25 * 1024 * 1024;
export const CHAT_MESSAGE_MAX_LEN = 8000;
export const CHAT_MESSAGES_PAGE_SIZE = 50;
