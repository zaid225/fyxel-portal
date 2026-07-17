// Blog follow / following backend client (social layer).
//
// FROZEN contract (the sibling Worker slice is landing in parallel):
//   • POST   /api/blog/follow/:username         → { following: true,  followerCount }
//   • DELETE /api/blog/follow/:username         → { following: false, followerCount }
//   • GET    /api/blog/follow/:username/status  → { following, followerCount, followingCount }
//   • GET    /api/blog/following/feed?cursor=   → { items, nextCursor } (authed; card shape)
//
// Wired LOOSELY, mirroring blog-api.ts / blog-engagement-api.ts: a 404 /
// NOT_IMPLEMENTED / non-JSON (SPA-fallback HTML) response raises
// BlogApiUnavailableError so a surface can feature-detect the routes ONCE and
// hide the Follow affordance instead of erroring at the reader. A deployed
// route that rejects raises BlogApiError carrying the backend code. The two
// error classes are reused from blog-api so callers keep one feature-detect
// posture across the whole blog platform.

import { z } from 'zod';
import { backendFetch } from '@/lib/runners/backend-fetch';
import { parseBlogPublicCard, type BlogPublicCard } from '@/lib/schemas/blog';
import { BlogApiError, BlogApiUnavailableError } from '@/pages/tools/ai/blog-writer/blog-api';

export { BlogApiError, BlogApiUnavailableError };

/**
 * Fetch + normalize one follow endpoint. Accepts both a bare payload and the
 * `{ success, data }` envelope. 404 / non-JSON / NOT_IMPLEMENTED →
 * BlogApiUnavailableError (missing backend, NOT a user error); any
 * `{ success:false }` → BlogApiError with the backend code.
 */
async function followRequest(
  path: string,
  init: { method: string; jsonBody?: unknown; signal?: AbortSignal },
): Promise<unknown> {
  let res: Response;
  try {
    res = await backendFetch(path, init);
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    throw new BlogApiUnavailableError(e instanceof Error ? e.message : String(e));
  }

  const ct = res.headers.get('content-type') ?? '';
  if (res.status === 404 && !ct.includes('application/json')) {
    throw new BlogApiUnavailableError(`404 at ${path}`);
  }
  if (!ct.includes('application/json')) {
    throw new BlogApiUnavailableError(`non-JSON response (HTTP ${res.status}) at ${path}`);
  }

  let body: {
    success?: boolean;
    data?: unknown;
    error?: { code?: string; message?: string } | string;
    message?: string;
  };
  try {
    body = (await res.json()) as typeof body;
  } catch {
    throw new BlogApiUnavailableError(`malformed JSON (HTTP ${res.status}) at ${path}`);
  }

  if (!res.ok || body.success === false) {
    const rawErr = body.error;
    const code =
      typeof rawErr === 'string'
        ? rawErr
        : typeof rawErr?.code === 'string'
          ? rawErr.code
          : `HTTP_${res.status}`;
    if (code === 'NOT_IMPLEMENTED') throw new BlogApiUnavailableError(`NOT_IMPLEMENTED at ${path}`);
    const message =
      (typeof rawErr === 'object' && rawErr && typeof rawErr.message === 'string' ? rawErr.message : undefined) ??
      (typeof body.message === 'string' ? body.message : undefined) ??
      code;
    throw new BlogApiError(code, res.status, message);
  }

  return body.data ?? body;
}

// ── Status / toggle ──────────────────────────────────────────────────────────

/**
 * The follow relationship between the viewer and an author. `following` is the
 * viewer's own edge (tolerates anonymous → false). `followerCount` is the
 * author's total followers; `followingCount` (how many the author follows) is
 * optional — null when the backend doesn't project it.
 */
export const followStatusSchema = z.object({
  following: z.boolean().optional().default(false),
  followerCount: z.number().optional().default(0),
  followingCount: z.number().nullable().optional().default(null),
});
export type FollowStatus = z.infer<typeof followStatusSchema>;

/** GET the viewer↔author follow status (anonymous-tolerant → following:false). */
export async function getFollowStatus(username: string, signal?: AbortSignal): Promise<FollowStatus> {
  const data = await followRequest(`/api/blog/follow/${encodeURIComponent(username)}/status`, {
    method: 'GET',
    signal,
  });
  return followStatusSchema.parse(data);
}

/** POST — start following. Returns the authoritative `{ following:true, followerCount }`. */
export async function followAuthor(username: string): Promise<FollowStatus> {
  const data = await followRequest(`/api/blog/follow/${encodeURIComponent(username)}`, { method: 'POST' });
  return followStatusSchema.parse(data);
}

/** DELETE — stop following. Returns the authoritative `{ following:false, followerCount }`. */
export async function unfollowAuthor(username: string): Promise<FollowStatus> {
  const data = await followRequest(`/api/blog/follow/${encodeURIComponent(username)}`, { method: 'DELETE' });
  return followStatusSchema.parse(data);
}

// ── Following feed (authed) ──────────────────────────────────────────────────

export interface BlogFollowingFeedPage {
  items: BlogPublicCard[];
  nextCursor: string | null;
}

/**
 * GET the signed-in viewer's following feed (keyset). Same card shape as the
 * public hub list; a missing route surfaces as BlogApiUnavailableError so the
 * Following tab degrades to its friendly empty state instead of an error wall.
 */
export async function fetchFollowingFeed(
  cursor: string | null,
  signal?: AbortSignal,
): Promise<BlogFollowingFeedPage> {
  const qs = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
  const data = await followRequest(`/api/blog/following/feed${qs}`, { method: 'GET', signal });
  const o = (data && typeof data === 'object' && !Array.isArray(data) ? data : {}) as Record<string, unknown>;
  const rawItems = Array.isArray(o.items) ? o.items : Array.isArray(data) ? (data as unknown[]) : [];
  const next = o.nextCursor;
  return {
    items: rawItems.map(parseBlogPublicCard).filter((c): c is BlogPublicCard => c !== null),
    nextCursor: typeof next === 'string' && next !== '' ? next : null,
  };
}
