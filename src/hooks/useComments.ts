// useComments (T-235 / PRD-13 — comments engagement layer).
//
// Backend contract (keyset/cursor pagination — updated 2026-06-04):
//
//   GET    /api/tools/:slug/comments?cursor&limit&sort   list-for-tool (anon-safe)
//   GET    /api/comments/:id/replies?cursor&limit         lazy-load a comment's replies
//   GET    /api/comments/:id                              single thread + replies (anon-safe)
//   POST   /api/tools/:slug/comments                      new top-level / reply (signed-in)
//   PATCH  /api/comments/:id                              edit own comment (15-min window)
//   DELETE /api/comments/:id                              soft delete (own / moderator)
//   POST   /api/comments/:id/like                         toggle like
//   POST   /api/comments/:id/report                       flag → reports queue
//
// LIST is keyset-paginated: `cursor` (opaque, omit for first page) + `limit`
// (1..50, default 10) + `sort` (newest|oldest|most_helpful at the wire). The
// response carries `hasMore` + `nextCursor` (no `total`/`page`). Each
// top-level comment ships a `replies[]` preview capped at 3 plus a
// `replyCount` total — extra replies are fetched on demand via
// `useCommentReplies` against /api/comments/:id/replies.
//
// This hook covers the LIST infinite query, the REPLIES infinite query, and
// the five common mutations (post, edit, delete, like, report). Reporting is
// surfaced by <ReportCommentDialog> from <CommentItem>'s action row (T-258).

import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
  type UseInfiniteQueryResult,
  type InfiniteData,
} from '@tanstack/react-query';
import { useAuth as useClerkAuth } from '@clerk/clerk-react';
import { api, ApiError } from '@/lib/api';

// ─── Types (mirror nexvert-backend/src/services/comments/index.ts) ───

export type CommentStatus =
  | 'visible'
  | 'hidden_by_moderator'
  | 'deleted_by_author'
  | 'hard_deleted';

export type CommentRole = 'super_admin' | 'admin' | 'support' | 'user';

export interface CommentAuthor {
  id: string;
  displayName: string | null;
  avatarUrl: string | null;
  role: CommentRole;
}

export interface CommentRecord {
  id: string;
  toolId: string;
  parentId: string | null;
  author: CommentAuthor;
  bodyMd: string;
  renderedHtml: string;
  status: CommentStatus;
  isPinned: boolean;
  pinnedOrder: number | null;
  likeCount: number;
  replyCount: number;
  isLikedByMe: boolean;
  editedAt: string | null;
  editCount: number;
  createdAt: string;
  /** Bounded (≤3) inline preview of this comment's replies. Present on
   *  top-level comments; absent/[] on a reply. The full list (when
   *  replyCount > 3) is fetched on demand via useCommentReplies. */
  replies?: CommentRecord[];
}

/** One page of the tool-level comment list (keyset/cursor paginated). */
export interface ListCommentsResponse {
  success: true;
  data: {
    comments: CommentRecord[];
    /** Pinned comments, repeated on every page (bounded) — read page[0]. */
    pinned: CommentRecord[];
    hasMore: boolean;
    nextCursor: string | null;
  };
  requestId?: string;
}

/** One page of a single comment's replies (keyset/cursor paginated). */
export interface ListRepliesResponse {
  success: true;
  data: {
    comments: CommentRecord[];
    hasMore: boolean;
    nextCursor: string | null;
  };
  requestId?: string;
}

export type CommentsSort = 'top' | 'new' | 'old';

export interface CommentsListOptions {
  limit?: number;
  sort?: CommentsSort;
}

// ─── Query keys ───

export const COMMENTS_QUERY_KEY = ['comments'] as const;
/** Keyed by tool slug + sort only — `cursor` is the infinite-query page param,
 *  not part of the key, so changing sort resets the query (new key) while
 *  paging through cursors mutates the same cached entry. */
export function commentsQueryKey(toolSlug: string, sort: CommentsSort) {
  return [...COMMENTS_QUERY_KEY, 'tool', toolSlug, { sort }] as const;
}
export function commentRepliesQueryKey(commentId: string) {
  return [...COMMENTS_QUERY_KEY, 'replies', commentId] as const;
}

// The UI uses short sort tokens (`top`/`new`/`old`); the backend's
// `ListCommentsQuerySchema` accepts `most_helpful`/`newest`/`oldest`
// (GET /api/tools/:slug/comments — its schema is `.strict()`, so an
// unmapped value 400s with VALIDATION_ERROR). Map at the wire boundary so
// the UI vocabulary stays stable while the request honours the API contract.
const SORT_TO_API: Record<CommentsSort, 'most_helpful' | 'newest' | 'oldest'> = {
  top: 'most_helpful',
  new: 'newest',
  old: 'oldest',
};

/** Default page size for the tool-level comment list (backend default is
 *  also 10; keeping them aligned keeps the "Load more" cadence predictable). */
export const COMMENTS_PAGE_SIZE = 10;
/** Default page size for lazy-loaded replies (backend default is 20). */
export const REPLIES_PAGE_SIZE = 20;

function buildListQs(opts: { cursor?: string; limit: number; sort?: CommentsSort }): string {
  const params = new URLSearchParams();
  if (opts.cursor) params.set('cursor', opts.cursor);
  params.set('limit', String(opts.limit));
  // Guard: only send a sort the API accepts. An unmapped/legacy/persisted
  // token (e.g. a stale value from an old bundle) would otherwise 400 against
  // the strict enum — fall back to the backend default ('newest') instead.
  if (opts.sort && SORT_TO_API[opts.sort]) params.set('sort', SORT_TO_API[opts.sort]);
  return `?${params.toString()}`;
}

function buildRepliesQs(opts: { cursor?: string; limit: number }): string {
  const params = new URLSearchParams();
  if (opts.cursor) params.set('cursor', opts.cursor);
  params.set('limit', String(opts.limit));
  return `?${params.toString()}`;
}

const retryNotAuth = (failureCount: number, error: ApiError) =>
  error instanceof ApiError && (error.status === 401 || error.status === 403)
    ? false
    : failureCount < 1;

// ─── List query (keyset / infinite) ───

export type ToolCommentsResult = UseInfiniteQueryResult<
  InfiniteData<ListCommentsResponse, string | undefined>,
  ApiError
>;

/** Infinite list of comments for a tool. Anonymous-safe — anonymous viewers
 *  get isLikedByMe=false for every row. Pages are keyset-paginated by an
 *  opaque cursor; `getNextPageParam` reads `nextCursor` while `hasMore`. */
export function useToolComments(
  toolSlug: string | undefined,
  options: CommentsListOptions = {},
): ToolCommentsResult {
  const { getToken } = useClerkAuth();
  const sort = options.sort ?? 'new';
  const limit = options.limit ?? COMMENTS_PAGE_SIZE;
  return useInfiniteQuery<
    ListCommentsResponse,
    ApiError,
    InfiniteData<ListCommentsResponse, string | undefined>,
    ReturnType<typeof commentsQueryKey>,
    string | undefined
  >({
    queryKey: commentsQueryKey(toolSlug ?? '__none__', sort),
    enabled: !!toolSlug,
    initialPageParam: undefined,
    queryFn: async ({ pageParam, signal }) => {
      const token = await getToken().catch(() => null);
      return api.get<ListCommentsResponse>(
        `/api/tools/${encodeURIComponent(toolSlug!)}/comments${buildListQs({ cursor: pageParam, limit, sort })}`,
        { token: token ?? undefined, signal },
      );
    },
    getNextPageParam: (lastPage) =>
      lastPage.data.hasMore ? lastPage.data.nextCursor ?? undefined : undefined,
    staleTime: 30_000,
    // Near-realtime without Supabase realtime (which the stack forbids — see
    // CLAUDE.md). We poll the list while the comments section is mounted so a
    // viewer sees others' new comments within ~45s. `refetchIntervalInBackground`
    // stays false (the default), so polling PAUSES when the tab is unfocused —
    // important on the free Cloudflare tier (no idle backend hammering). The
    // poster still sees their own comment instantly via mutation invalidation.
    refetchInterval: 45_000,
    retry: retryNotAuth,
  });
}

// ─── Replies query (keyset / infinite, lazy) ───

export type CommentRepliesResult = UseInfiniteQueryResult<
  InfiniteData<ListRepliesResponse, string | undefined>,
  ApiError
>;

/** Lazily load the full reply list for a comment. Disabled until `enabled`
 *  flips true (the caller toggles it when the user clicks "View all replies"),
 *  so a thread with hundreds of replies costs nothing until expanded. */
export function useCommentReplies(
  commentId: string,
  options: { enabled?: boolean; limit?: number } = {},
): CommentRepliesResult {
  const { getToken } = useClerkAuth();
  const limit = options.limit ?? REPLIES_PAGE_SIZE;
  return useInfiniteQuery<
    ListRepliesResponse,
    ApiError,
    InfiniteData<ListRepliesResponse, string | undefined>,
    ReturnType<typeof commentRepliesQueryKey>,
    string | undefined
  >({
    queryKey: commentRepliesQueryKey(commentId),
    enabled: !!commentId && (options.enabled ?? false),
    initialPageParam: undefined,
    queryFn: async ({ pageParam, signal }) => {
      const token = await getToken().catch(() => null);
      return api.get<ListRepliesResponse>(
        `/api/comments/${encodeURIComponent(commentId)}/replies${buildRepliesQs({ cursor: pageParam, limit })}`,
        { token: token ?? undefined, signal },
      );
    },
    getNextPageParam: (lastPage) =>
      lastPage.data.hasMore ? lastPage.data.nextCursor ?? undefined : undefined,
    staleTime: 30_000,
    retry: retryNotAuth,
  });
}

// ─── Post mutation ───

export interface PostCommentInput {
  toolSlug: string;
  bodyMd: string;
  parentId?: string | null;
  turnstileToken?: string | null;
}

export interface PostCommentResponse {
  success: true;
  data: { comment: CommentRecord };
}

export function usePostComment() {
  const queryClient = useQueryClient();
  const { getToken } = useClerkAuth();
  return useMutation<PostCommentResponse, ApiError, PostCommentInput>({
    mutationFn: async (input) => {
      const token = await getToken();
      return api.post<PostCommentResponse>(
        `/api/tools/${encodeURIComponent(input.toolSlug)}/comments`,
        {
          body_md: input.bodyMd,
          parent_id: input.parentId ?? null,
          turnstile_token: input.turnstileToken ?? null,
        },
        { token: token ?? undefined },
      );
    },
    onSuccess: (_data, vars) => {
      // Invalidate every page/sort variant for this tool so a posted top-level
      // comment appears immediately on the active list (TanStack refetches all
      // loaded pages of the matching infinite query).
      queryClient.invalidateQueries({
        queryKey: [...COMMENTS_QUERY_KEY, 'tool', vars.toolSlug],
      });
      // A reply also bumps its parent's replyCount + the open replies list, so
      // refresh any loaded replies queries too.
      if (vars.parentId) {
        queryClient.invalidateQueries({
          queryKey: [...COMMENTS_QUERY_KEY, 'replies'],
        });
      }
    },
  });
}

// ─── Edit mutation ───

export interface EditCommentInput {
  commentId: string;
  bodyMd: string;
  toolSlug: string; // used only for cache invalidation
}

export function useEditComment() {
  const queryClient = useQueryClient();
  const { getToken } = useClerkAuth();
  return useMutation<{ success: true; data: { comment: CommentRecord } }, ApiError, EditCommentInput>({
    mutationFn: async ({ commentId, bodyMd }) => {
      const token = await getToken();
      return api.patch<{ success: true; data: { comment: CommentRecord } }>(
        `/api/comments/${encodeURIComponent(commentId)}`,
        { body_md: bodyMd },
        { token: token ?? undefined },
      );
    },
    onSuccess: (_d, vars) => {
      // The edited comment may be a top-level row or a reply (in an open
      // replies list or in a parent's inline preview) — refresh both families.
      queryClient.invalidateQueries({
        queryKey: [...COMMENTS_QUERY_KEY, 'tool', vars.toolSlug],
      });
      queryClient.invalidateQueries({
        queryKey: [...COMMENTS_QUERY_KEY, 'replies'],
      });
    },
  });
}

// ─── Soft-delete mutation ───

export interface DeleteCommentInput {
  commentId: string;
  toolSlug: string;
}

export function useDeleteComment() {
  const queryClient = useQueryClient();
  const { getToken } = useClerkAuth();
  return useMutation<{ success: true }, ApiError, DeleteCommentInput>({
    mutationFn: async ({ commentId }) => {
      const token = await getToken();
      return api.delete<{ success: true }>(
        `/api/comments/${encodeURIComponent(commentId)}`,
        { token: token ?? undefined },
      );
    },
    onSuccess: (_d, vars) => {
      // A deleted comment may be a top-level row or a reply — refresh both
      // families so the removal notice / replyCount stays consistent.
      queryClient.invalidateQueries({
        queryKey: [...COMMENTS_QUERY_KEY, 'tool', vars.toolSlug],
      });
      queryClient.invalidateQueries({
        queryKey: [...COMMENTS_QUERY_KEY, 'replies'],
      });
    },
  });
}

// ─── Toggle-like mutation ───

export interface ToggleLikeInput {
  commentId: string;
  toolSlug: string;
}

export interface ToggleLikeResponse {
  success: true;
  data: { liked: boolean; likeCount: number };
}

export function useToggleCommentLike() {
  const queryClient = useQueryClient();
  const { getToken } = useClerkAuth();
  return useMutation<ToggleLikeResponse, ApiError, ToggleLikeInput>({
    mutationFn: async ({ commentId }) => {
      const token = await getToken();
      return api.post<ToggleLikeResponse>(
        `/api/comments/${encodeURIComponent(commentId)}/like`,
        {},
        { token: token ?? undefined },
      );
    },
    onSuccess: (_d, vars) => {
      // The liked comment may be a top-level row or a reply — refresh both
      // families so the like count + isLikedByMe state stay in sync.
      queryClient.invalidateQueries({
        queryKey: [...COMMENTS_QUERY_KEY, 'tool', vars.toolSlug],
      });
      queryClient.invalidateQueries({
        queryKey: [...COMMENTS_QUERY_KEY, 'replies'],
      });
    },
  });
}

// ─── Report mutation ───
//
// POST /api/comments/:id/report — forwards a comment-report into the unified
// reports queue (PRD-13 §9.7). clerkAuth REQUIRED + rate-limited; the dialog
// gates anonymous viewers behind a sign-in prompt before ever calling this.
//
// Reasons are the backend's closed `COMMENT_REPORT_REASONS` enum
// (nexvert-backend/src/lib/schemas/comments.ts → ReportCommentSchema):
// spam | abuse | off_topic | illegal | other. `description` is optional;
// when present the backend enforces 2..2000 chars after trim.
//
// Unlike the tool-report endpoint (/api/reports), the comment-report route
// does NOT dedupe — every accepted submission inserts a new row and responds
// 201 with a fresh reference. There is therefore no `wasDeduped` flag here.

/** Reasons a user may report a comment — mirrors the backend
 *  `COMMENT_REPORT_REASONS` closed enum. A stale value would 400 against the
 *  strict Zod schema, so the dialog only ever sends one of these. */
export type CommentReportReason = 'spam' | 'abuse' | 'off_topic' | 'illegal' | 'other';

export interface ReportCommentInput {
  commentId: string;
  reason: CommentReportReason;
  /** Optional free-text detail. Backend requires 2..2000 chars when present;
   *  the dialog only sends it when non-empty. */
  description?: string;
}

export interface ReportCommentResponse {
  success: true;
  data: { reportId: string; reference: string };
}

export function useReportComment() {
  const { getToken } = useClerkAuth();
  return useMutation<ReportCommentResponse, ApiError, ReportCommentInput>({
    mutationFn: async ({ commentId, reason, description }) => {
      const token = await getToken();
      return api.post<ReportCommentResponse>(
        `/api/comments/${encodeURIComponent(commentId)}/report`,
        {
          reason,
          // Omit the key entirely when empty — the backend schema rejects an
          // empty-string description (min 2 after trim) but accepts its absence.
          ...(description && description.trim().length > 0
            ? { description: description.trim() }
            : {}),
        },
        { token: token ?? undefined },
      );
    },
  });
}
