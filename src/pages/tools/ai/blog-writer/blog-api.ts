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
  blogMonthlyQuotaSchema,
  blogOwnPostCountsSchema,
  blogPublicAuthorProfileSchema,
  parseBlogOwnPostProjection,
  parseBlogPublicCard,
  parseBlogTag,
  type BlogAudience,
  type BlogEditorStateSnapshot,
  type BlogImageSource,
  type BlogMonthlyQuota,
  type BlogOwnPostCounts,
  type BlogOwnPostProjection,
  type BlogPublicAuthorProfile,
  type BlogPublicCard,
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
async function blogApiRequest(
  path: string,
  init: {
    method: string;
    jsonBody?: unknown;
    /**
     * Return the WHOLE parsed body instead of unwrapping `body.data`. List
     * endpoints (own-list) return `{ success, data:[...], nextCursor, counts,
     * monthly }` — the sibling fields are lost if we unwrap to `data`. Object
     * endpoints keep the default (unwrap) behavior.
     */
    rawBody?: boolean;
  },
): Promise<unknown> {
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
  if (init.rawBody) return body;
  return body.data ?? body;
}

/** Body of the debounced autosave PATCH (Track B contract). */
export interface BlogDraftPatchBody {
  title?: string;
  editor_state?: BlogEditorStateSnapshot;
  content_md?: string;
  excerpt?: string;
  /**
   * Site-audit batch: post visibility, PATCHable at ANY time — including on a
   * LIVE post (the Worker accepts the full 5-value union and the public page
   * reads the column on render). Powers the Live-state visibility select.
   */
  visibility?: 'public' | 'unlisted' | 'teaser' | 'members' | 'private';
  images?: Array<{
    sectionId: string | null;
    url: string;
    thumbUrl: string;
    alt: string;
    color: string | null;
    authorName: string;
    authorUrl: string;
    photoUrl: string;
    /** Provenance — 'unsplash' | 'ai' | 'upload' | 'external' (attribution only
     *  applies to 'unsplash'). Additive; older backends ignore it. */
    source: string;
  }>;
  sources?: Array<{ title: string; url: string }>;
  /**
   * Chosen appearance (P3). IDs only — the Worker resolves + bakes the token
   * snapshot from the shared theme registry at publish. `fonts` (heading/body
   * font ids) is omitted when unset so the server keeps the theme default.
   */
  presentation?: {
    themeId: string | null;
    layoutId: string;
    mode: string;
    fonts?: { heading?: string; body?: string };
  };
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

/**
 * POST /api/blog/posts/:id/publish {slug} → projection incl. publicUrl.
 * Idempotent republish: re-posting the SAME slug keeps published_at and
 * consumes NO monthly quota (the Worker treats it as a re-bake of the live
 * version), so this doubles as the "Save & republish" action for a live post.
 */
export async function publishBlogPost(
  id: string,
  slug: string,
  /**
   * Pass true to authorize spending credits when the author is over their
   * monthly quota (deployed credits-overflow contract). Omitted → the Worker
   * rejects an over-quota publish with BLOG_MONTHLY_LIMIT_REACHED.
   */
  allowCreditOverflow?: boolean,
): Promise<BlogOwnPostProjection | null> {
  const data = await blogApiRequest(`/api/blog/posts/${encodeURIComponent(id)}/publish`, {
    method: 'POST',
    jsonBody: allowCreditOverflow ? { slug, allow_credit_overflow: true } : { slug },
  });
  return parseBlogOwnPostProjection(data);
}

/** The Worker's acknowledgement of a scheduled publish (FROZEN contract). */
export interface BlogScheduleResult {
  scheduled: true;
  /** ISO timestamp the post is queued to go live at. */
  scheduledAt: string;
  slug: string;
}

/**
 * POST /api/blog/posts/:id/publish {slug, schedule_at} → schedule a future
 * publish. `scheduleAtIso` must be ≥5min in the future (the Worker rejects
 * anything sooner). Returns the `{ scheduled, scheduledAt, slug }` ack; falls
 * back to the requested values when the Worker echoes a partial body.
 */
export async function scheduleBlogPost(
  id: string,
  slug: string,
  scheduleAtIso: string,
  /** See publishBlogPost — authorizes credit spend on an over-quota schedule. */
  allowCreditOverflow?: boolean,
): Promise<BlogScheduleResult> {
  const data = await blogApiRequest(`/api/blog/posts/${encodeURIComponent(id)}/publish`, {
    method: 'POST',
    jsonBody: allowCreditOverflow
      ? { slug, schedule_at: scheduleAtIso, allow_credit_overflow: true }
      : { slug, schedule_at: scheduleAtIso },
  });
  const o = (data ?? {}) as Record<string, unknown>;
  return {
    scheduled: true,
    scheduledAt: typeof o.scheduledAt === 'string' ? o.scheduledAt : scheduleAtIso,
    slug: typeof o.slug === 'string' && o.slug.length > 0 ? o.slug : slug,
  };
}

/** POST /api/blog/posts/:id/unschedule → cancel a queued publish (back to draft). */
export async function unscheduleBlogPost(id: string): Promise<void> {
  await blogApiRequest(`/api/blog/posts/${encodeURIComponent(id)}/unschedule`, { method: 'POST' });
}

/** DELETE /api/blog/posts/:id — soft delete (archived; public URL serves 410). */
export async function deleteBlogPost(id: string): Promise<void> {
  await blogApiRequest(`/api/blog/posts/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/**
 * POST /api/blog/posts/:id/restore — bring a soft-deleted (archived) post back
 * as a DRAFT (scheduledAt cleared; the author re-publishes manually). The
 * inverse of deleteBlogPost, used by the "My posts" trash view. A 400 (post is
 * not archived) / 403 / 404 surfaces as BlogApiError so the caller can toast.
 */
export async function restoreBlogPost(id: string): Promise<void> {
  await blogApiRequest(`/api/blog/posts/${encodeURIComponent(id)}/restore`, { method: 'POST' });
}

/** POST /api/blog/posts/:id/unpublish. */
export async function unpublishBlogPost(id: string): Promise<void> {
  await blogApiRequest(`/api/blog/posts/${encodeURIComponent(id)}/unpublish`, { method: 'POST' });
}

/**
 * The author's monthly publish usage (own-list GET → counts.monthly). Returns
 * null when the backend doesn't report it (older Worker / route absent) so the
 * quota meter self-hides. A missing platform surfaces as BlogApiUnavailableError
 * from the underlying request — callers treat that as "no meter", never an error.
 */
export async function getBlogMonthlyQuota(): Promise<BlogMonthlyQuota | null> {
  const page = await listOwnBlogPosts(null, 1);
  return page.counts.monthly ?? null;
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

// ─────────────────────────────────────────────────────────────────────────────
// Images — AI generation + user upload + import-from-link (feature-detected).
// All three raise BlogApiError with a backend ErrorCode the UI renders via
// t('errors.<CODE>'); a missing route raises BlogApiUnavailableError.
// ─────────────────────────────────────────────────────────────────────────────

/** One stored image result (AI/upload/import all return the same shape). */
export interface BlogStoredImage {
  url: string;
  key: string;
  /** AI generation echoes an alt suggestion; upload/import may omit it. */
  alt?: string;
}

function toStoredImage(data: unknown): BlogStoredImage {
  const o = (data ?? {}) as Record<string, unknown>;
  const url = typeof o.url === 'string' ? o.url : '';
  const key = typeof o.key === 'string' ? o.key : '';
  if (!url) throw new BlogApiError('BACKEND_ERROR', 500, 'Image response carried no url.');
  return { url, key, ...(typeof o.alt === 'string' ? { alt: o.alt } : {}) };
}

/** POST /api/blog/images/generate — AI image (pro, ≤8/user/day server-side). */
export async function generateBlogImage(input: {
  draftId: string;
  prompt: string;
  aspect?: 'wide' | 'square';
}): Promise<BlogStoredImage> {
  const data = await blogApiRequest('/api/blog/images/generate', {
    method: 'POST',
    jsonBody: {
      draft_id: input.draftId,
      prompt: input.prompt,
      ...(input.aspect ? { aspect: input.aspect } : {}),
    },
  });
  return toStoredImage(data);
}

/**
 * POST /api/blog/images — MULTIPART author upload (form field `file`, ≤4MB per
 * the Worker's BLOG_AUTHOR_UPLOAD_MAX_BYTES). The primary binary transport for
 * the portal file-picker: the R2 object key is server-built from the caller's
 * Clerk user id, so no draft/owner field is sent. Returns the absolute /b/img/*
 * URL. (A separate legacy base64 endpoint, POST /api/blog/images/upload ≤10MB,
 * still exists but is not used by the writer — this multipart route is the
 * standard binary path built for the picker.)
 */
export async function uploadBlogImage(file: File): Promise<BlogStoredImage> {
  const form = new FormData();
  form.append('file', file);
  let res: Response;
  try {
    // No jsonBody — backendFetch forwards the FormData verbatim so the browser
    // sets the multipart boundary. Do NOT set Content-Type manually.
    res = await backendFetch('/api/blog/images', { method: 'POST', body: form });
  } catch (e) {
    throw new BlogApiUnavailableError(e instanceof Error ? e.message : String(e));
  }
  return toStoredImage(await normalizeImageResponse(res, '/api/blog/images'));
}

/** POST /api/blog/images/import — import an external image by URL (https only). */
export async function importBlogImage(draftId: string, url: string): Promise<BlogStoredImage> {
  const data = await blogApiRequest('/api/blog/images/import', {
    method: 'POST',
    jsonBody: { draft_id: draftId, url },
  });
  return toStoredImage(data);
}

/** Shared envelope normalization for the multipart upload (no jsonBody path). */
async function normalizeImageResponse(res: Response, path: string): Promise<unknown> {
  if (res.status === 404) throw new BlogApiUnavailableError(`404 at ${path}`);
  const ct = res.headers.get('content-type') ?? '';
  if (!ct.includes('application/json')) {
    throw new BlogApiUnavailableError(`non-JSON response (HTTP ${res.status}) at ${path}`);
  }
  let body: { success?: boolean; data?: unknown; error?: { code?: string; message?: string } | string };
  try {
    body = (await res.json()) as typeof body;
  } catch {
    throw new BlogApiUnavailableError(`malformed JSON (HTTP ${res.status}) at ${path}`);
  }
  if (!res.ok || body.success === false) {
    const rawErr = body.error;
    const code =
      typeof rawErr === 'string' ? rawErr : typeof rawErr?.code === 'string' ? rawErr.code : `HTTP_${res.status}`;
    if (code === 'NOT_IMPLEMENTED') throw new BlogApiUnavailableError(`NOT_IMPLEMENTED at ${path}`);
    const message =
      (typeof rawErr === 'object' && rawErr && typeof rawErr.message === 'string' ? rawErr.message : undefined) ?? code;
    throw new BlogApiError(code, res.status, message);
  }
  return body.data ?? body;
}

/** Re-export the image-source union for callers that build custom-image rows. */
export type { BlogImageSource };

// ─────────────────────────────────────────────────────────────────────────────
// My posts (owner) + public author page — keyset paginated.
// ─────────────────────────────────────────────────────────────────────────────

export interface BlogOwnPostsPage {
  items: BlogOwnPostProjection[];
  nextCursor: string | null;
  counts: BlogOwnPostCounts;
}

function readNextCursor(o: Record<string, unknown>): string | null {
  const c = o.nextCursor;
  return typeof c === 'string' && c !== '' ? c : null;
}

/**
 * GET /api/blog/posts?cursor=&limit=&status= — the owner's posts + counts (keyset).
 * `status` selects the collection: omitted → the default active list (drafts +
 * scheduled + published); `'archived'` → the author's soft-deleted posts (the
 * "My posts" trash view). Same envelope/projection for both.
 */
export async function listOwnBlogPosts(
  cursor: string | null,
  limit = 12,
  status?: 'archived',
): Promise<BlogOwnPostsPage> {
  const qs = new URLSearchParams({ limit: String(limit) });
  if (cursor) qs.set('cursor', cursor);
  if (status) qs.set('status', status);
  // rawBody: the own-list envelope carries `nextCursor`, `counts`, and `monthly`
  // as SIBLINGS of `data` (the row array). Unwrapping to `data` would drop them
  // (breaking the counts header, keyset pagination, and the whole monthly-quota
  // / credits-overflow flow), so we keep the full body and read the siblings.
  const body = await blogApiRequest(`/api/blog/posts?${qs.toString()}`, { method: 'GET', rawBody: true });
  const o = (body && typeof body === 'object' && !Array.isArray(body) ? body : {}) as Record<string, unknown>;
  // Items live under `data` (array). Tolerate an `items` key or a bare array too.
  const rawItems = Array.isArray(o.data)
    ? o.data
    : Array.isArray(o.items)
      ? o.items
      : Array.isArray(body)
        ? (body as unknown[])
        : [];
  const items = rawItems
    .map((item) => parseBlogOwnPostProjection(item))
    .filter((p): p is BlogOwnPostProjection => p !== null);
  const countsParsed = blogOwnPostCountsSchema.safeParse(o.counts);
  const counts: BlogOwnPostCounts = countsParsed.success
    ? countsParsed.data
    : { total: 0, published: 0, drafts: 0, monthly: null };
  // `monthly` is a top-level sibling on this endpoint (not nested in counts);
  // fold it into counts.monthly so getBlogMonthlyQuota() surfaces it. Only
  // override when the sibling is present (older backends nest it under counts).
  if (o.monthly != null) {
    const monthlyParsed = blogMonthlyQuotaSchema.safeParse(o.monthly);
    if (monthlyParsed.success) counts.monthly = monthlyParsed.data;
  }
  return {
    items,
    nextCursor: readNextCursor(o),
    counts,
  };
}

export interface BlogAuthorPage {
  author: BlogPublicAuthorProfile | null;
  items: BlogPublicCard[];
  nextCursor: string | null;
}

/**
 * GET /api/blog/public/author/:username — author profile + their published
 * posts (keyset). A 404 (unknown username) surfaces as BlogApiError('NOT_FOUND')
 * OR BlogApiUnavailableError (route not deployed) — the page renders its 404
 * state for the former and its empty state for the latter.
 */
export async function getBlogAuthorPage(
  username: string,
  cursor: string | null,
  limit = 12,
): Promise<BlogAuthorPage> {
  const qs = new URLSearchParams({ limit: String(limit) });
  if (cursor) qs.set('cursor', cursor);
  const data = await blogApiRequest(
    `/api/blog/public/author/${encodeURIComponent(username)}?${qs.toString()}`,
    { method: 'GET' },
  );
  const o = (data && typeof data === 'object' && !Array.isArray(data) ? data : {}) as Record<string, unknown>;
  const authorParsed = blogPublicAuthorProfileSchema.safeParse(o.author);
  const rawItems = Array.isArray(o.items) ? o.items : [];
  return {
    author: authorParsed.success ? authorParsed.data : null,
    items: rawItems.map(parseBlogPublicCard).filter((c): c is BlogPublicCard => c !== null),
    nextCursor: readNextCursor(o),
  };
}
