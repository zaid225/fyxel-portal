// Blog bookmarks (save-for-later) backend client.
//
// Deployed contract (live on the dev worker):
//   • POST /api/blog/bookmarks/:postId/toggle → { success, data: { bookmarked } }
//     authed; 401 unauthed; 404 uniform.
//   • GET  /api/me/blog/bookmarks?cursor=&limit= → { items, nextCursor }
//     authed; items are the SAME light hub-card shape the /blog feed consumes
//     (parseBlogPublicCard-compatible), plus authorUsername/authorPostCount/
//     bookmarkedAt — the extra fields are tolerated (zod strips them off the card).
//
// Wired LOOSELY, mirroring follow-api.ts: a 404 / NOT_IMPLEMENTED / non-JSON
// (SPA-fallback HTML) response raises BlogApiUnavailableError so a surface can
// feature-detect the routes ONCE and hide/freeze the Save affordance instead of
// erroring at the reader. A deployed route that rejects raises BlogApiError
// carrying the backend code. Both error classes are reused from blog-api so the
// whole blog platform keeps one feature-detect posture.

import { backendFetch } from '@/lib/runners/backend-fetch';
import { parseBlogPublicCard, type BlogPublicCard } from '@/lib/schemas/blog';
import { BlogApiError, BlogApiUnavailableError } from '@/pages/tools/ai/blog-writer/blog-api';

export { BlogApiError, BlogApiUnavailableError };

/** Default page size for the saved feed (matches the hub's PAGE_SIZE). */
export const BOOKMARKS_PAGE_SIZE = 12;

/**
 * Fetch + normalize one bookmark endpoint. Accepts both a bare payload and the
 * `{ success, data }` envelope. 404 / non-JSON / NOT_IMPLEMENTED →
 * BlogApiUnavailableError (missing backend, NOT a user error); any
 * `{ success:false }` → BlogApiError with the backend code.
 */
async function bookmarkRequest(
  path: string,
  init: { method: string; signal?: AbortSignal },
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

// ── Toggle ───────────────────────────────────────────────────────────────────

/**
 * POST the bookmark toggle for a post. Returns the authoritative bookmark edge
 * `{ bookmarked }` after the flip — the caller reconciles its optimistic guess
 * against this. Tolerates a bare boolean payload defensively.
 */
export async function toggleBookmark(postId: string, signal?: AbortSignal): Promise<boolean> {
  const data = await bookmarkRequest(`/api/blog/bookmarks/${encodeURIComponent(postId)}/toggle`, {
    method: 'POST',
    signal,
  });
  if (typeof data === 'boolean') return data;
  const bookmarked = (data as { bookmarked?: unknown } | null)?.bookmarked;
  return bookmarked === true;
}

// ── Saved feed (authed, keyset) ──────────────────────────────────────────────

export interface BlogBookmarksPage {
  items: BlogPublicCard[];
  nextCursor: string | null;
}

/**
 * GET the signed-in viewer's saved posts (keyset). Same light card shape as the
 * public hub list — the extra authorUsername/authorPostCount/bookmarkedAt fields
 * ride harmlessly through parseBlogPublicCard (zod strips the unknowns). A
 * missing route surfaces as BlogApiUnavailableError so the Saved tab degrades to
 * its friendly empty state instead of an error wall.
 */
export async function fetchMyBookmarks(
  cursor: string | null,
  signal?: AbortSignal,
): Promise<BlogBookmarksPage> {
  const qs = new URLSearchParams({ limit: String(BOOKMARKS_PAGE_SIZE) });
  if (cursor) qs.set('cursor', cursor);
  const data = await bookmarkRequest(`/api/me/blog/bookmarks?${qs.toString()}`, {
    method: 'GET',
    signal,
  });
  const o = (data && typeof data === 'object' && !Array.isArray(data) ? data : {}) as Record<string, unknown>;
  const rawItems = Array.isArray(o.items) ? o.items : Array.isArray(data) ? (data as unknown[]) : [];
  const next = o.nextCursor;
  return {
    items: rawItems.map(parseBlogPublicCard).filter((c): c is BlogPublicCard => c !== null),
    nextCursor: typeof next === 'string' && next !== '' ? next : null,
  };
}
