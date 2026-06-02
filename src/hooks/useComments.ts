// useComments (T-235 / PRD-13 — comments engagement layer).
//
// Backend contract (verified live 2026-06-03 audit, see
// nexvert-backend/src/routes/tools/comments.ts + routes/comments/index.ts):
//
//   GET    /api/tools/:slug/comments?page&limit&sort   list-for-tool (anon-safe)
//   GET    /api/comments/:id                            single thread + replies (anon-safe)
//   POST   /api/tools/:slug/comments                    new top-level / reply (signed-in)
//   PATCH  /api/comments/:id                            edit own comment (15-min window)
//   DELETE /api/comments/:id                            soft delete (own / moderator)
//   POST   /api/comments/:id/like                       toggle like
//   POST   /api/comments/:id/report                     flag → reports queue
//
// This hook covers the LIST query + the four common mutations (post, edit,
// delete, like). Reporting routes through useReportComment in a follow-up
// since the FE Report panel (T-258) owns that surface.

import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryResult,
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
}

export interface CommentsPagination {
  total: number;
  page: number;
  limit: number;
  hasMore: boolean;
}

export interface ListCommentsResponse {
  success: true;
  data: {
    comments: CommentRecord[];
    pinned: CommentRecord[];
    pagination: CommentsPagination;
  };
}

export type CommentsSort = 'top' | 'new' | 'old';

export interface CommentsQuery {
  page?: number;
  limit?: number;
  sort?: CommentsSort;
}

// ─── Query keys ───

export const COMMENTS_QUERY_KEY = ['comments'] as const;
export function commentsQueryKey(toolSlug: string, query: CommentsQuery) {
  return [...COMMENTS_QUERY_KEY, 'tool', toolSlug, query] as const;
}

function buildQs(q: CommentsQuery): string {
  const params = new URLSearchParams();
  if (q.page !== undefined) params.set('page', String(q.page));
  if (q.limit !== undefined) params.set('limit', String(q.limit));
  if (q.sort) params.set('sort', q.sort);
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

// ─── List query ───

/** List comments for a tool. Anonymous-safe — anonymous viewers get
 *  isLikedByMe=false for every row. */
export function useToolComments(
  toolSlug: string | undefined,
  query: CommentsQuery = {},
): UseQueryResult<ListCommentsResponse, ApiError> {
  const { getToken } = useClerkAuth();
  return useQuery<ListCommentsResponse, ApiError>({
    queryKey: commentsQueryKey(toolSlug ?? '__none__', query),
    enabled: !!toolSlug,
    queryFn: async ({ signal }) => {
      const token = await getToken().catch(() => null);
      return api.get<ListCommentsResponse>(
        `/api/tools/${encodeURIComponent(toolSlug!)}/comments${buildQs(query)}`,
        { token: token ?? undefined, signal },
      );
    },
    staleTime: 30_000,
    retry: (failureCount, error) =>
      error instanceof ApiError && (error.status === 401 || error.status === 403)
        ? false
        : failureCount < 1,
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
      // Invalidate every page/sort variant for this tool so a posted
      // reply appears immediately on the active list.
      queryClient.invalidateQueries({
        queryKey: [...COMMENTS_QUERY_KEY, 'tool', vars.toolSlug],
      });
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
      queryClient.invalidateQueries({
        queryKey: [...COMMENTS_QUERY_KEY, 'tool', vars.toolSlug],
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
      queryClient.invalidateQueries({
        queryKey: [...COMMENTS_QUERY_KEY, 'tool', vars.toolSlug],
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
      queryClient.invalidateQueries({
        queryKey: [...COMMENTS_QUERY_KEY, 'tool', vars.toolSlug],
      });
    },
  });
}
