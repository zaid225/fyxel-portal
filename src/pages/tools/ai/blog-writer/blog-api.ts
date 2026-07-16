// Blog writer backend clients (extracted from BlogWriterPage so the new
// Track C siblings — SectionTools, PublishPanel, useBlogDraftPersistence —
// can share them without inflating the page).
//
// Two surfaces:
//   1. postBlogPhase — the phased AI pipeline (POST /api/ai/blog/:phase),
//      moved VERBATIM from BlogWriterPage (same envelope normalization).
//   2. The Track B blog-platform REST client (/api/blog/posts*). Track B
//      lands in parallel — every call here is wired LOOSELY: a 404 (route
//      not deployed) or a non-JSON body (SPA fallback HTML) raises
//      BlogApiUnavailableError so callers can feature-detect once and
//      silently disable persistence instead of erroring at the user.

import { backendFetch } from '@/lib/runners/backend-fetch';
import {
  parseBlogOwnPostProjection,
  parseBlogTag,
  type BlogAudience,
  type BlogEditorStateSnapshot,
  type BlogOwnPostProjection,
  type BlogTag,
} from '@/lib/schemas/blog';

// Backend plan-economics rejections → plan-aware upsell instead of a scary
// error (mirrors AiTextDetectorPage / ai-runner).
export const PLAN_LIMIT_CODES = new Set(['PAYLOAD_TOO_LARGE', 'QUOTA_EXCEEDED', 'RATE_LIMIT_EXCEEDED']);
// Content-moderation rejections (profanity gate on the Worker).
export const MODERATION_CODES = new Set(['INPUT_FLAGGED_PROFANITY', 'ACCOUNT_SUSPENDED']);

/** Error carrying the exact backend code so the UI can branch (upsell vs retry). */
export class BlogPhaseError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'BlogPhaseError';
    this.code = code;
  }
}

/**
 * POST one phase to the Worker and return `outputs.data`. Normalizes the flat
 * AI envelope (`{ success, outputs: { data } }`) AND the middleware nested
 * envelope (`{ error: { code, message } }`, e.g. a 429 from the rate-limiter)
 * into a typed BlogPhaseError on failure. Mirrors fetchDetection.
 */
export async function postBlogPhase(phase: string, inputs: unknown, signal?: AbortSignal): Promise<unknown> {
  let res: Response;
  try {
    res = await backendFetch(`/api/ai/blog/${phase}`, { method: 'POST', jsonBody: { inputs }, signal });
  } catch (e) {
    // Re-throw an abort untouched so the caller can distinguish user-cancel.
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    throw new BlogPhaseError(
      'NOT_IMPLEMENTED',
      `Blog writer backend is not reachable. (${e instanceof Error ? e.message : String(e)})`,
    );
  }
  if (res.status === 404) {
    throw new BlogPhaseError('NOT_IMPLEMENTED', `Endpoint /api/ai/blog/${phase} is not deployed yet.`);
  }
  const ct = res.headers.get('content-type') ?? '';
  if (!ct.includes('application/json')) {
    throw new BlogPhaseError('NOT_IMPLEMENTED', `Backend returned non-JSON (status ${res.status}).`);
  }
  let body: { success?: boolean; outputs?: { data?: unknown }; error?: unknown; message?: string };
  try {
    body = (await res.json()) as typeof body;
  } catch {
    throw new BlogPhaseError('BACKEND_ERROR', `Backend returned malformed JSON (HTTP ${res.status}).`);
  }
  if (!body.success) {
    const rawErr: unknown = body.error;
    let code: string;
    let nestedMsg: string | undefined;
    if (typeof rawErr === 'string') {
      code = rawErr;
    } else if (rawErr && typeof rawErr === 'object') {
      const e = rawErr as { code?: unknown; message?: unknown };
      code = typeof e.code === 'string' ? e.code : 'BACKEND_ERROR';
      nestedMsg = typeof e.message === 'string' ? e.message : undefined;
    } else {
      code = res.status === 429 ? 'RATE_LIMIT_EXCEEDED' : 'BACKEND_ERROR';
    }
    if (res.status === 429 && !PLAN_LIMIT_CODES.has(code)) code = 'RATE_LIMIT_EXCEEDED';
    throw new BlogPhaseError(
      code,
      (typeof body.message === 'string' ? body.message : undefined) ?? nestedMsg ?? code,
    );
  }
  return body.outputs?.data;
}

// ─────────────────────────────────────────────────────────────────────────────
// Track B blog-platform REST client (/api/blog/posts*)
// ─────────────────────────────────────────────────────────────────────────────

/** The blog-platform routes are not deployed (feature-detect → disable). */
export class BlogApiUnavailableError extends Error {
  constructor(detail: string) {
    super(`Blog platform backend unavailable: ${detail}`);
    this.name = 'BlogApiUnavailableError';
  }
}

/** A deployed blog-platform route rejected the request (carries the code). */
export class BlogApiError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, status: number, message: string) {
    super(message);
    this.name = 'BlogApiError';
    this.code = code;
    this.status = status;
  }
}

/**
 * Fetch + normalize one blog-platform endpoint. Accepts both a bare payload
 * and the `{ success, data }` envelope (Track B may ship either). 404 and
 * non-JSON responses → BlogApiUnavailableError (missing backend, NOT a user
 * error); any `{ success:false }` → BlogApiError with the backend code.
 */
async function blogApiRequest(path: string, init: { method: string; jsonBody?: unknown }): Promise<unknown> {
  let res: Response;
  try {
    res = await backendFetch(path, init);
  } catch (e) {
    throw new BlogApiUnavailableError(e instanceof Error ? e.message : String(e));
  }
  if (res.status === 404) {
    // Missing route vs missing row is disambiguated by the body below when
    // the route exists (it returns JSON with a code); a bare/HTML 404 means
    // the platform routes are not deployed.
    const ct404 = res.headers.get('content-type') ?? '';
    if (!ct404.includes('application/json')) throw new BlogApiUnavailableError(`404 at ${path}`);
    const body404 = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } | string } | null;
    const rawCode = typeof body404?.error === 'string' ? body404.error : body404?.error?.code;
    if (rawCode === 'NOT_IMPLEMENTED' || rawCode === undefined) {
      throw new BlogApiUnavailableError(`404 at ${path}`);
    }
    const msg404 = typeof body404?.error === 'object' && body404.error?.message ? body404.error.message : rawCode;
    throw new BlogApiError(rawCode, 404, msg404 ?? rawCode);
  }
  const ct = res.headers.get('content-type') ?? '';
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

/** Body of the debounced autosave PATCH (Track B contract). */
export interface BlogDraftPatchBody {
  title?: string;
  editor_state?: BlogEditorStateSnapshot;
  content_md?: string;
  excerpt?: string;
  images?: Array<{
    sectionId: string | null;
    url: string;
    thumbUrl: string;
    alt: string;
    color: string | null;
    authorName: string;
    authorUrl: string;
    photoUrl: string;
  }>;
  sources?: Array<{ title: string; url: string }>;
  visibility?: string;
  /**
   * Chosen appearance (P3). IDs only — the Worker resolves + bakes the token
   * snapshot from the shared theme registry at publish.
   */
  presentation?: { themeId: string | null; layoutId: string; mode: string };
  /**
   * Content-type + audience targeting (P2). FROZEN contract — the Worker reads
   * `content_type` (a frozen id or null) and `audience` (all-optional object)
   * into the packager's schema.org type + writer constraints.
   */
  content_type?: string | null;
  audience?: BlogAudience | null;
  /** Tag slugs (P2). The join table is keyed by slug; ≤8 enforced server-side. */
  tags?: string[];
  /**
   * FAQ Q&A pairs → FAQPage schema.org markup at publish. Wire shape mirrors
   * the Worker's `patchBodySchema.faq` EXACTLY: `{q,a}[]`, ≤8, q 1–500,
   * a 1–4000. Only COMPLETE pairs are sent (see toFaqPatchPayload) so a
   * half-filled row never rejects the autosave; `[]` clears the FAQ.
   */
  faq?: Array<{ q: string; a: string }>;
}

function extractId(data: unknown): string | null {
  if (data && typeof data === 'object') {
    const id = (data as { id?: unknown }).id;
    if (typeof id === 'string' && id.length > 0) return id;
  }
  return null;
}

/** POST /api/blog/posts → new draft id. */
export async function createBlogPost(body: {
  title?: string;
  editor_state?: BlogEditorStateSnapshot;
}): Promise<string> {
  const data = await blogApiRequest('/api/blog/posts', { method: 'POST', jsonBody: body });
  const id = extractId(data);
  if (!id) throw new BlogApiUnavailableError('create returned no id');
  return id;
}

/** PATCH /api/blog/posts/:id — the autosave snapshot write. */
export async function patchBlogPost(id: string, body: BlogDraftPatchBody): Promise<void> {
  await blogApiRequest(`/api/blog/posts/${encodeURIComponent(id)}`, { method: 'PATCH', jsonBody: body });
}

/** GET /api/blog/posts?status=draft — own drafts, newest first (keyset). */
export async function listOwnBlogDrafts(limit = 5): Promise<BlogOwnPostProjection[]> {
  const data = await blogApiRequest(`/api/blog/posts?status=draft&limit=${limit}`, { method: 'GET' });
  const items = Array.isArray(data)
    ? data
    : data && typeof data === 'object' && Array.isArray((data as { items?: unknown[] }).items)
      ? (data as { items: unknown[] }).items
      : [];
  return items
    .map((item) => parseBlogOwnPostProjection(item))
    .filter((p): p is BlogOwnPostProjection => p !== null);
}

/** GET /api/blog/posts/:id — full post incl. editor_state. */
export async function getBlogPost(
  id: string,
): Promise<{ projection: BlogOwnPostProjection | null; editorState: unknown }> {
  const data = await blogApiRequest(`/api/blog/posts/${encodeURIComponent(id)}`, { method: 'GET' });
  const raw = (data ?? {}) as Record<string, unknown>;
  return {
    projection: parseBlogOwnPostProjection(raw),
    editorState: raw.editor_state ?? raw.editorState ?? null,
  };
}

/** POST /api/blog/posts/:id/publish {slug} → projection incl. publicUrl. */
export async function publishBlogPost(id: string, slug: string): Promise<BlogOwnPostProjection | null> {
  const data = await blogApiRequest(`/api/blog/posts/${encodeURIComponent(id)}/publish`, {
    method: 'POST',
    jsonBody: { slug },
  });
  return parseBlogOwnPostProjection(data);
}

/** POST /api/blog/posts/:id/unpublish. */
export async function unpublishBlogPost(id: string): Promise<void> {
  await blogApiRequest(`/api/blog/posts/${encodeURIComponent(id)}/unpublish`, { method: 'POST' });
}

// ─────────────────────────────────────────────────────────────────────────────
// Pillar 2 — tags + @mention author search (feature-detected, degrade quietly)
// ─────────────────────────────────────────────────────────────────────────────

/** One author suggestion for the @mention popover. */
export interface BlogAuthorSuggestion {
  username: string;
  avatarUrl: string | null;
}

/**
 * GET a prefix search of claimed usernames for @mention autocomplete. NOT part
 * of the frozen Pillar-2 contract, so it is wired defensively: any unavailable
 * response (404 / non-JSON / NOT_IMPLEMENTED) raises BlogApiUnavailableError so
 * the caller can degrade to freeform `@text` (verified at publish server-side).
 * Tries the two most likely paths the sibling Worker may expose.
 */
export async function searchBlogAuthors(query: string, limit = 6): Promise<BlogAuthorSuggestion[]> {
  const q = query.trim().toLowerCase();
  if (q.length === 0) return [];
  const qs = `q=${encodeURIComponent(q)}&limit=${limit}`;
  const data = await blogApiRequest(`/api/blog/public/authors?${qs}`, { method: 'GET' });
  const items = Array.isArray(data)
    ? data
    : data && typeof data === 'object' && Array.isArray((data as { items?: unknown[] }).items)
      ? (data as { items: unknown[] }).items
      : [];
  const out: BlogAuthorSuggestion[] = [];
  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue;
    const o = raw as { username?: unknown; avatarUrl?: unknown; avatar_url?: unknown };
    if (typeof o.username !== 'string' || o.username.length === 0) continue;
    const avatar = typeof o.avatarUrl === 'string' ? o.avatarUrl : typeof o.avatar_url === 'string' ? o.avatar_url : null;
    out.push({ username: o.username.toLowerCase(), avatarUrl: avatar });
  }
  return out;
}

/**
 * GET /api/blog/public/tags — the tag directory (slug + name [+ optional count]).
 * Used to suggest existing tags in the chip input. Degrades to an empty list on
 * a missing backend (never blocks tag creation — the chips still work freeform).
 */
export async function listBlogTags(limit = 60): Promise<BlogTag[]> {
  const data = await blogApiRequest(`/api/blog/public/tags?limit=${limit}`, { method: 'GET' });
  const items = Array.isArray(data)
    ? data
    : data && typeof data === 'object' && Array.isArray((data as { items?: unknown[] }).items)
      ? (data as { items: unknown[] }).items
      : [];
  return items.map(parseBlogTag).filter((tg): tg is BlogTag => tg !== null);
}
