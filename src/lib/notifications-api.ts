// In-app notifications client — FE mirror of the PRD-23 §3 backend surface
// (fyxel-backend/src/routes/me/notifications.ts):
//
//   GET  /api/me/notifications              ?limit&offset&unread=true
//   GET  /api/me/notifications/unread-count
//   POST /api/me/notifications/read-all
//   POST /api/me/notifications/:id/read
//   POST /api/me/notifications/:id/dismiss
//
// Wire shape is camelCase (toUserNotificationRow) inside the standard
// `{ success, data, pagination? }` envelope with OFFSET pagination
// (limit/offset/total/hasMore — NOT cursors).
//
// Wired LOOSELY, same posture as blog-api.ts: a bare 404 / non-JSON body /
// NOT_IMPLEMENTED (routes not deployed, SPA fallback HTML) raises
// NotificationsApiUnavailableError so the provider can feature-detect ONCE
// and silently disable the surface instead of erroring at the user. A JSON
// 404 carrying a real code (e.g. NOT_FOUND for a foreign :id) is a normal
// NotificationsApiError — the route exists.

import { z } from 'zod';

import { backendFetch } from '@/lib/runners/backend-fetch';

/** The notifications routes are not deployed (feature-detect → disable). */
export class NotificationsApiUnavailableError extends Error {
  constructor(detail: string) {
    super(`Notifications backend unavailable: ${detail}`);
    this.name = 'NotificationsApiUnavailableError';
  }
}

/** A deployed notifications route rejected the request (carries the code). */
export class NotificationsApiError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, status: number, message: string) {
    super(message);
    this.name = 'NotificationsApiError';
    this.code = code;
    this.status = status;
  }
}

// ── Wire schemas (lenient: optional/defaulted so additive backend fields never break us) ──

export const userNotificationSchema = z.object({
  id: z.string().min(1),
  kind: z.string().optional().default(''),
  category: z.string().optional().default(''),
  title: z.string().optional().default(''),
  body: z.string().nullable().optional().default(null),
  actionUrl: z.string().nullable().optional().default(null),
  payload: z.record(z.string(), z.unknown()).nullable().optional().default(null),
  readAt: z.string().nullable().optional().default(null),
  dismissedAt: z.string().nullable().optional().default(null),
  createdAt: z.string().optional().default(''),
  expiresAt: z.string().nullable().optional().default(null),
});

export type UserNotification = z.infer<typeof userNotificationSchema>;

export interface NotificationsPage {
  items: UserNotification[];
  pagination: { limit: number; offset: number; total: number; hasMore: boolean };
}

/**
 * Map a raw `public.notifications` DB row (snake_case — what the Supabase
 * realtime INSERT payload carries) into the camelCase wire shape. Returns
 * null when the row doesn't look like a notification.
 */
export function notificationFromDbRow(row: unknown): UserNotification | null {
  if (!row || typeof row !== 'object') return null;
  const r = row as Record<string, unknown>;
  const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);
  return userNotificationSchema.safeParse({
    id: r.id,
    kind: r.kind,
    category: r.category,
    title: r.title,
    body: str(r.body),
    actionUrl: str(r.action_url ?? r.actionUrl),
    payload: r.payload ?? null,
    readAt: str(r.read_at ?? r.readAt),
    dismissedAt: str(r.dismissed_at ?? r.dismissedAt),
    createdAt: str(r.created_at ?? r.createdAt) ?? new Date().toISOString(),
    expiresAt: str(r.expires_at ?? r.expiresAt),
  }).data ?? null;
}

// ── Envelope fetch + normalize (mirrors blogApiRequest) ─────────────────────

interface Envelope {
  success?: boolean;
  data?: unknown;
  pagination?: unknown;
  error?: { code?: string; message?: string } | string;
  message?: string;
}

async function notificationsRequest(path: string, init: { method: string; jsonBody?: unknown }): Promise<Envelope> {
  let res: Response;
  try {
    res = await backendFetch(path, init);
  } catch (e) {
    throw new NotificationsApiUnavailableError(e instanceof Error ? e.message : String(e));
  }
  if (res.status === 404) {
    // Missing ROUTE vs missing ROW: a JSON body with a concrete code means
    // the route exists; bare/HTML 404 means the surface is not deployed.
    const ct404 = res.headers.get('content-type') ?? '';
    if (!ct404.includes('application/json')) throw new NotificationsApiUnavailableError(`404 at ${path}`);
    const body404 = (await res.json().catch(() => null)) as Envelope | null;
    const rawCode = typeof body404?.error === 'string' ? body404.error : body404?.error?.code;
    if (rawCode === 'NOT_IMPLEMENTED' || rawCode === undefined) {
      throw new NotificationsApiUnavailableError(`404 at ${path}`);
    }
    const msg404 = typeof body404?.error === 'object' && body404.error?.message ? body404.error.message : rawCode;
    throw new NotificationsApiError(rawCode, 404, msg404 ?? rawCode);
  }
  if (res.status === 501) throw new NotificationsApiUnavailableError(`501 at ${path}`);
  const ct = res.headers.get('content-type') ?? '';
  if (!ct.includes('application/json')) {
    throw new NotificationsApiUnavailableError(`non-JSON response (HTTP ${res.status}) at ${path}`);
  }
  let body: Envelope;
  try {
    body = (await res.json()) as Envelope;
  } catch {
    throw new NotificationsApiUnavailableError(`malformed JSON (HTTP ${res.status}) at ${path}`);
  }
  if (!res.ok || body.success === false) {
    const rawErr = body.error;
    const code =
      typeof rawErr === 'string' ? rawErr : typeof rawErr?.code === 'string' ? rawErr.code : `HTTP_${res.status}`;
    if (code === 'NOT_IMPLEMENTED') throw new NotificationsApiUnavailableError(`NOT_IMPLEMENTED at ${path}`);
    const message =
      (typeof rawErr === 'object' && rawErr && typeof rawErr.message === 'string' ? rawErr.message : undefined) ??
      (typeof body.message === 'string' ? body.message : undefined) ??
      code;
    throw new NotificationsApiError(code, res.status, message);
  }
  return body;
}

// ── Public client surface ────────────────────────────────────────────────────

/** GET /api/me/notifications — one offset page, newest first. */
export async function listNotifications(opts: {
  limit?: number;
  offset?: number;
  unread?: boolean;
} = {}): Promise<NotificationsPage> {
  const limit = opts.limit ?? 20;
  const offset = opts.offset ?? 0;
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  if (opts.unread) params.set('unread', 'true');
  const body = await notificationsRequest(`/api/me/notifications?${params.toString()}`, { method: 'GET' });

  const rawItems = Array.isArray(body.data) ? body.data : [];
  const items = rawItems
    .map((item) => userNotificationSchema.safeParse(item))
    .filter((r): r is { success: true; data: UserNotification } => r.success)
    .map((r) => r.data);

  const p = (body.pagination ?? {}) as Record<string, unknown>;
  const pagination = {
    limit: typeof p.limit === 'number' ? p.limit : limit,
    offset: typeof p.offset === 'number' ? p.offset : offset,
    total: typeof p.total === 'number' ? p.total : items.length,
    hasMore: typeof p.hasMore === 'boolean' ? p.hasMore : false,
  };
  return { items, pagination };
}

/** GET /api/me/notifications/unread-count → count. */
export async function getUnreadCount(): Promise<number> {
  const body = await notificationsRequest('/api/me/notifications/unread-count', { method: 'GET' });
  const data = (body.data ?? {}) as Record<string, unknown>;
  return typeof data.count === 'number' ? data.count : 0;
}

/** POST /api/me/notifications/:id/read. */
export async function markNotificationRead(id: string): Promise<void> {
  await notificationsRequest(`/api/me/notifications/${encodeURIComponent(id)}/read`, { method: 'POST' });
}

/** POST /api/me/notifications/read-all → number updated. */
export async function markAllNotificationsRead(): Promise<number> {
  const body = await notificationsRequest('/api/me/notifications/read-all', { method: 'POST' });
  const data = (body.data ?? {}) as Record<string, unknown>;
  return typeof data.updated === 'number' ? data.updated : 0;
}

/** POST /api/me/notifications/:id/dismiss. */
export async function dismissNotification(id: string): Promise<void> {
  await notificationsRequest(`/api/me/notifications/${encodeURIComponent(id)}/dismiss`, { method: 'POST' });
}
