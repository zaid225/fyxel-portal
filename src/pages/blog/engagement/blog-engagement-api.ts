// Blog community-layer backend client (Track C2).
//
// Wraps the public blog engagement endpoints (reactions, comments, reports,
// newsletter) + the username-claim endpoints on /api/me. Every call goes
// through backendFetch (absolute backend origin + Clerk bearer when signed in,
// anonymous otherwise — same helper the public blog reader uses).
//
// Wired LOOSELY, mirroring blog-api.ts: a 404 / NOT_IMPLEMENTED / non-JSON
// (SPA-fallback HTML) response raises BlogEngagementUnavailableError so a
// surface can feature-detect the sibling Worker endpoints ONCE and hide itself
// instead of erroring at the user. A deployed route that rejects raises
// BlogEngagementError carrying the backend code (rendered via t('errors.<CODE>')).

import { z } from 'zod';
import { backendFetch } from '@/lib/runners/backend-fetch';

// ── Errors ───────────────────────────────────────────────────────────────────

/** The engagement routes are not deployed → feature-detect and hide the surface. */
export class BlogEngagementUnavailableError extends Error {
  constructor(detail: string) {
    super(`Blog engagement backend unavailable: ${detail}`);
    this.name = 'BlogEngagementUnavailableError';
  }
}

/** A deployed engagement route rejected the request (carries the backend code). */
export class BlogEngagementError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, status: number, message: string) {
    super(message);
    this.name = 'BlogEngagementError';
    this.code = code;
    this.status = status;
  }
}

/**
 * Fetch + normalize one engagement endpoint. Accepts both a bare payload and
 * the `{ success, data }` envelope. 404 / non-JSON / NOT_IMPLEMENTED →
 * BlogEngagementUnavailableError (missing backend, not a user error); any
 * `{ success:false }` → BlogEngagementError with the backend code.
 */
async function engagementRequest(
  path: string,
  init: { method: string; jsonBody?: unknown; signal?: AbortSignal },
): Promise<unknown> {
  let res: Response;
  try {
    res = await backendFetch(path, init);
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    throw new BlogEngagementUnavailableError(e instanceof Error ? e.message : String(e));
  }

  const ct = res.headers.get('content-type') ?? '';
  if (res.status === 404 && !ct.includes('application/json')) {
    throw new BlogEngagementUnavailableError(`404 at ${path}`);
  }
  if (!ct.includes('application/json')) {
    throw new BlogEngagementUnavailableError(`non-JSON response (HTTP ${res.status}) at ${path}`);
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
    throw new BlogEngagementUnavailableError(`malformed JSON (HTTP ${res.status}) at ${path}`);
  }

  if (!res.ok || body.success === false) {
    const rawErr = body.error;
    const code =
      typeof rawErr === 'string'
        ? rawErr
        : typeof rawErr?.code === 'string'
          ? rawErr.code
          : `HTTP_${res.status}`;
    if (code === 'NOT_IMPLEMENTED') throw new BlogEngagementUnavailableError(`NOT_IMPLEMENTED at ${path}`);
    const message =
      (typeof rawErr === 'object' && rawErr && typeof rawErr.message === 'string' ? rawErr.message : undefined) ??
      (typeof body.message === 'string' ? body.message : undefined) ??
      code;
    throw new BlogEngagementError(code, res.status, message);
  }

  return body.data ?? body;
}

// ── Reactions ─────────────────────────────────────────────────────────────────

export type ReactionKind = 'like' | 'dislike';

export const reactionStateSchema = z.object({
  likes: z.number().optional().default(0),
  dislikes: z.number().optional().default(0),
  mine: z.enum(['like', 'dislike']).nullable().optional().default(null),
});
export type ReactionState = z.infer<typeof reactionStateSchema>;

/**
 * Set (or clear) the current viewer's reaction. `kind: null` clears it (toggle
 * off). Returns the authoritative counts + `mine` from the server so the bar
 * reconciles any optimistic guess.
 */
export async function postReaction(
  slug: string,
  kind: ReactionKind | null,
  turnstileToken?: string | null,
): Promise<ReactionState> {
  const data = await engagementRequest(`/api/blog/public/${encodeURIComponent(slug)}/reactions`, {
    method: 'POST',
    jsonBody: { kind, ...(turnstileToken ? { turnstileToken } : {}) },
  });
  return reactionStateSchema.parse(data);
}

// ── Comments ──────────────────────────────────────────────────────────────────

export const commentAuthorSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('user'),
    username: z.string(),
    avatarUrl: z.string().nullable().optional().default(null),
  }),
  z.object({
    kind: z.literal('guest'),
    name: z.string(),
  }),
]);
export type CommentAuthor = z.infer<typeof commentAuthorSchema>;

/** Sort order for the comments list. `best` = net-score ranked; `new` = recency. */
export type CommentSort = 'best' | 'new';

/** A viewer's vote on a comment: 1 up, -1 down, 0 none. */
export const commentVoteSchema = z.union([z.literal(-1), z.literal(0), z.literal(1)]).catch(0);
export type CommentVote = z.infer<typeof commentVoteSchema>;

/**
 * A public blog comment. One-level threading extension:
 *   • `replyCount` — total replies to this comment (always 0 for a reply itself).
 *   • `replies` — the first ≤3 replies (oldest-first) inlined by the list
 *     endpoint; a reply's own `replies` is always `[]` (no reply-to-reply).
 * Both are `.catch`-defaulted so pre-extension payloads/fixtures still parse
 * (missing → replyCount 0, replies []). The self-reference is expressed via an
 * explicit interface + `z.lazy` because a `z.infer` alias cannot describe a
 * recursive type — mirrors the repo's `z.ZodType<T>` convention
 * (useToolTextForm / ValidatorShell).
 */
export interface BlogComment {
  id: string;
  author: CommentAuthor;
  bodyHtml: string;
  createdAt: string;
  upvotes: number;
  downvotes: number;
  myVote: CommentVote;
  replyCount: number;
  replies: BlogComment[];
}

export const blogCommentSchema: z.ZodType<BlogComment> = z.object({
  id: z.string().min(1),
  author: commentAuthorSchema,
  bodyHtml: z.string(),
  createdAt: z.string(),
  upvotes: z.number().catch(0),
  downvotes: z.number().catch(0),
  myVote: commentVoteSchema,
  replyCount: z.number().catch(0),
  replies: z.array(z.lazy(() => blogCommentSchema)).catch([]),
});

export const blogCommentsPageSchema = z.object({
  items: z.array(blogCommentSchema).catch([]),
  nextCursor: z.string().nullable().optional().default(null),
  sort: z.enum(['best', 'new']).optional(),
});
export type BlogCommentsPage = z.infer<typeof blogCommentsPageSchema>;

export async function fetchComments(
  slug: string,
  cursor: string | null,
  sort: CommentSort = 'new',
  signal?: AbortSignal,
): Promise<BlogCommentsPage> {
  const params = new URLSearchParams({ sort });
  if (cursor) params.set('cursor', cursor);
  const data = await engagementRequest(
    `/api/blog/public/${encodeURIComponent(slug)}/comments?${params.toString()}`,
    { method: 'GET', signal },
  );
  const parsed = blogCommentsPageSchema.safeParse(data);
  if (!parsed.success) throw new BlogEngagementError('BACKEND_ERROR', 200, 'Unexpected comments shape.');
  return parsed.data;
}

/**
 * Fetch one keyset page of a comment's replies (ASC / oldest-first). Backs the
 * "Show more replies" expansion beyond the ≤3 inlined by the list endpoint.
 * Reuses `blogCommentsPageSchema` — the reply page is `{ items, nextCursor }`
 * (no `sort`, which the schema treats as optional). Optional auth hydrates
 * `myVote` on each reply (backendFetch attaches the Clerk bearer when present).
 */
export async function fetchReplies(
  commentId: string,
  cursor: string | null,
  signal?: AbortSignal,
): Promise<BlogCommentsPage> {
  const params = new URLSearchParams();
  if (cursor) params.set('cursor', cursor);
  const qs = params.toString();
  const data = await engagementRequest(
    `/api/blog/public/comments/${encodeURIComponent(commentId)}/replies${qs ? `?${qs}` : ''}`,
    { method: 'GET', signal },
  );
  const parsed = blogCommentsPageSchema.safeParse(data);
  if (!parsed.success) throw new BlogEngagementError('BACKEND_ERROR', 200, 'Unexpected replies shape.');
  return parsed.data;
}

// ── Comment votes ───────────────────────────────────────────────────────────────

export const commentVoteResultSchema = z.object({
  upvotes: z.number().catch(0),
  downvotes: z.number().catch(0),
  myVote: commentVoteSchema,
});
export type CommentVoteResult = z.infer<typeof commentVoteResultSchema>;

/**
 * Up/down-vote a comment (auth required — 401 for anonymous). `value: 0` clears
 * the current vote. Returns the authoritative counts + `myVote` so an optimistic
 * guess reconciles. backendFetch attaches the Clerk bearer, same as postComment.
 */
export async function voteComment(commentId: string, value: -1 | 0 | 1): Promise<CommentVoteResult> {
  const data = await engagementRequest(`/api/blog/public/comments/${encodeURIComponent(commentId)}/vote`, {
    method: 'POST',
    jsonBody: { value },
  });
  return commentVoteResultSchema.parse(data);
}

/** Signed-in comment: only the body. Author is resolved from the Clerk token. */
export interface AuthedCommentInput {
  body: string;
  /** Parent comment id → creates a one-level reply instead of a top-level comment. */
  parentId?: string;
}

/** Guest comment: body + display name + email (+ honeypot + optional Turnstile). */
export interface GuestCommentInput {
  body: string;
  guestName: string;
  guestEmail: string;
  /** Anti-spam honeypot — always sent empty; a filled value is a bot. */
  website?: string;
  turnstileToken?: string | null;
  /** Parent comment id → creates a one-level reply instead of a top-level comment. */
  parentId?: string;
}

export type PostCommentInput = AuthedCommentInput | GuestCommentInput;

function isGuestInput(input: PostCommentInput): input is GuestCommentInput {
  return 'guestName' in input;
}

/**
 * Post a comment. Signed-in callers send `{ body }` (backendFetch attaches the
 * Clerk token); guest callers send `{ body, guestName, guestEmail, website:'',
 * turnstileToken? }`.
 */
export async function postComment(slug: string, input: PostCommentInput): Promise<BlogComment | null> {
  const base = isGuestInput(input)
    ? {
        body: input.body,
        guestName: input.guestName,
        guestEmail: input.guestEmail,
        website: input.website ?? '',
        ...(input.turnstileToken ? { turnstileToken: input.turnstileToken } : {}),
      }
    : { body: input.body };
  // `parentId` (present on both authed + guest inputs) upgrades the create to a
  // one-level reply; omitted → a top-level comment (same envelope as before).
  const jsonBody = input.parentId ? { ...base, parentId: input.parentId } : base;
  const data = await engagementRequest(`/api/blog/public/${encodeURIComponent(slug)}/comments`, {
    method: 'POST',
    jsonBody,
  });
  const parsed = blogCommentSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}

export async function reportComment(commentId: string): Promise<void> {
  await engagementRequest(`/api/blog/public/comments/${encodeURIComponent(commentId)}/report`, {
    method: 'POST',
    jsonBody: {},
  });
}

// ── Newsletter ────────────────────────────────────────────────────────────────

export async function subscribeNewsletter(email: string): Promise<void> {
  await engagementRequest('/api/blog/newsletter/subscribe', {
    method: 'POST',
    jsonBody: { email },
  });
}

// ── Username claim (on /api/me) ─────────────────────────────────────────────────

export const usernameCheckSchema = z.object({
  available: z.boolean(),
});
export type UsernameCheck = z.infer<typeof usernameCheckSchema>;

export async function checkUsername(u: string, signal?: AbortSignal): Promise<UsernameCheck> {
  const data = await engagementRequest(`/api/me/username/check?u=${encodeURIComponent(u)}`, {
    method: 'GET',
    signal,
  });
  return usernameCheckSchema.parse(data);
}

export async function claimUsername(username: string): Promise<void> {
  await engagementRequest('/api/me/username', {
    method: 'PATCH',
    jsonBody: { username },
  });
}
