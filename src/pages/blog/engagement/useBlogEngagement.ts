// Blog community-layer hooks (Track C2) — TanStack Query wrappers around
// blog-engagement-api. Every query/mutation is retry-guarded and
// feature-detect-aware: a BlogEngagementUnavailableError (routes not deployed)
// is surfaced as an `unavailable` flag so the calling surface can hide itself
// rather than error at the reader.

import { useCallback, useMemo, useRef, useState } from 'react';
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';

import { useAuth } from '@/hooks/useAuth';
import { api } from '@/lib/api';
import { ME_QUERY_KEY, type MeResponse } from '@/hooks/usePermissions';

import {
  BlogEngagementUnavailableError,
  checkUsername,
  claimUsername,
  fetchComments,
  fetchReplies,
  postComment,
  postReaction,
  reportComment,
  subscribeNewsletter,
  voteComment,
  type BlogComment,
  type BlogCommentsPage,
  type CommentSort,
  type CommentVoteResult,
  type PostCommentInput,
  type ReactionKind,
  type ReactionState,
} from './blog-engagement-api';

// ── Reactions ─────────────────────────────────────────────────────────────────

export interface UseReactionsResult {
  likes: number;
  dislikes: number;
  mine: ReactionKind | null;
  /** True once the reactions route feature-detected as missing (buttons freeze). */
  disabled: boolean;
  pending: boolean;
  react: (kind: ReactionKind) => void;
}

/**
 * Interactive like/dislike state, seeded from the public post's counts (no GET
 * needed). Clicking optimistically flips the count + `mine`, then reconciles
 * with the server response. Clicking the already-active reaction clears it.
 * A missing backend freezes the buttons into a display-only count.
 */
export function useReactions(
  slug: string,
  initial: { likes: number; dislikes: number; mine?: ReactionKind | null },
): UseReactionsResult {
  const [state, setState] = useState<ReactionState>({
    likes: initial.likes,
    dislikes: initial.dislikes,
    mine: initial.mine ?? null,
  });
  const [disabled, setDisabled] = useState(false);
  // Latest-committed state so `react()` can compute the optimistic delta
  // WITHOUT calling mutate inside a setState updater (that double-fires in
  // StrictMode and orphans the mutation promise).
  const stateRef = useRef(state);
  stateRef.current = state;

  const mutation = useMutation({
    mutationFn: ({ kind }: { kind: ReactionKind | null; prev: ReactionState }) => postReaction(slug, kind),
    onSuccess: (server) => setState(server),
    onError: (err, vars) => {
      // Revert the optimistic guess; a missing backend freezes the control.
      setState(vars.prev);
      if (err instanceof BlogEngagementUnavailableError) setDisabled(true);
    },
  });

  const react = useCallback(
    (kind: ReactionKind) => {
      if (disabled) return;
      const prev = stateRef.current;
      const clearing = prev.mine === kind;
      const nextKind: ReactionKind | null = clearing ? null : kind;
      // Optimistic recount: remove the old vote, add the new one.
      let likes = prev.likes;
      let dislikes = prev.dislikes;
      if (prev.mine === 'like') likes -= 1;
      if (prev.mine === 'dislike') dislikes -= 1;
      if (nextKind === 'like') likes += 1;
      if (nextKind === 'dislike') dislikes += 1;
      const optimistic: ReactionState = {
        likes: Math.max(0, likes),
        dislikes: Math.max(0, dislikes),
        mine: nextKind,
      };
      stateRef.current = optimistic;
      setState(optimistic);
      // Fire-and-forget: onError reverts/freezes. mutate() (not mutateAsync)
      // swallows the rejection internally — no unhandled-rejection noise.
      mutation.mutate({ kind: nextKind, prev });
    },
    [disabled, mutation],
  );

  return {
    likes: state.likes,
    dislikes: state.dislikes,
    mine: state.mine ?? null,
    disabled,
    pending: mutation.isPending,
    react,
  };
}

// ── Comments (keyset infinite list) ─────────────────────────────────────────────

// `sort` is part of the key so switching Best↔Newest is a distinct cache entry
// and refetches from page 1 (cursors are sort-specific and not interchangeable).
const COMMENTS_KEY = (slug: string, sort: CommentSort) => ['blog', 'comments', slug, sort] as const;

export interface UseBlogCommentsResult {
  comments: BlogComment[];
  isPending: boolean;
  isError: boolean;
  /** Backend routes not deployed → hide the whole comments surface. */
  unavailable: boolean;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => void;
  refetch: () => void;
}

export function useBlogComments(
  slug: string | undefined,
  sort: CommentSort = 'new',
): UseBlogCommentsResult {
  const query = useInfiniteQuery<
    BlogCommentsPage,
    Error,
    InfiniteData<BlogCommentsPage, string | null>,
    ReturnType<typeof COMMENTS_KEY>,
    string | null
  >({
    queryKey: COMMENTS_KEY(slug ?? '__none__', sort),
    enabled: typeof slug === 'string' && slug.length > 0,
    initialPageParam: null,
    queryFn: ({ pageParam, signal }) => fetchComments(slug as string, pageParam, sort, signal),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    retry: false,
    staleTime: 30_000,
  });

  const comments = useMemo(
    () => (query.data ? query.data.pages.flatMap((p) => p.items) : []),
    [query.data],
  );
  const unavailable = query.isError && query.error instanceof BlogEngagementUnavailableError;

  return {
    comments,
    isPending: query.isPending,
    isError: query.isError && !unavailable,
    unavailable,
    hasNextPage: Boolean(query.hasNextPage),
    isFetchingNextPage: query.isFetchingNextPage,
    fetchNextPage: () => void query.fetchNextPage(),
    refetch: () => void query.refetch(),
  };
}

// ── Comment replies (lazy keyset thread) ─────────────────────────────────────────

// Reply threads live UNDER the list prefix (`['blog','comments',slug,'replies',id]`)
// so the same broad-prefix invalidation + vote patch that cover the list also
// cover every expanded thread — no separate wiring. `'replies'` at index 3 never
// collides with a sort value ('best' | 'new').
const REPLIES_KEY = (slug: string, commentId: string) =>
  ['blog', 'comments', slug, 'replies', commentId] as const;

export interface UseCommentRepliesResult {
  replies: BlogComment[];
  isPending: boolean;
  isError: boolean;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => void;
  refetch: () => void;
}

/**
 * Lazy replies for one comment. `enabled` is driven by the row's expanded state
 * so the request (and the `@supabase`-free reply chunk) only fires once the
 * reader asks to see more than the ≤3 inlined by the list endpoint. ASC keyset
 * ("load more" while nextCursor). Shares the list's `staleTime`/`retry` posture.
 */
export function useCommentReplies(
  slug: string,
  commentId: string,
  enabled: boolean,
): UseCommentRepliesResult {
  const query = useInfiniteQuery<
    BlogCommentsPage,
    Error,
    InfiniteData<BlogCommentsPage, string | null>,
    ReturnType<typeof REPLIES_KEY>,
    string | null
  >({
    queryKey: REPLIES_KEY(slug, commentId),
    enabled: enabled && commentId.length > 0,
    initialPageParam: null,
    queryFn: ({ pageParam, signal }) => fetchReplies(commentId, pageParam, signal),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    retry: false,
    staleTime: 30_000,
  });

  const replies = useMemo(
    () => (query.data ? query.data.pages.flatMap((p) => p.items) : []),
    [query.data],
  );

  return {
    replies,
    isPending: query.isPending,
    isError: query.isError,
    hasNextPage: Boolean(query.hasNextPage),
    isFetchingNextPage: query.isFetchingNextPage,
    fetchNextPage: () => void query.fetchNextPage(),
    refetch: () => void query.refetch(),
  };
}

export function usePostBlogComment(slug: string) {
  const queryClient = useQueryClient();
  return useMutation<BlogComment | null, Error, PostCommentInput>({
    mutationFn: (input) => postComment(slug, input),
    onSuccess: () => {
      // Partial-key match refetches BOTH sort variants (best + new) AND every
      // expanded reply thread for this slug (they share the prefix) — so a new
      // reply lands in its thread and bumps the parent's replyCount + inline
      // replies in one shot.
      void queryClient.invalidateQueries({ queryKey: ['blog', 'comments', slug] });
    },
  });
}

// ── Comment votes ───────────────────────────────────────────────────────────────

/**
 * Optimistic up/down-vote for a single comment. Finds the comment by id across
 * every cached page of BOTH sort variants and updates its counts + `myVote`
 * immediately, then reconciles with the server's authoritative counts. Rolls
 * back the affected cache entries on error (mirrors useFollow / useReactions).
 */
export function useVoteComment(slug: string) {
  const queryClient = useQueryClient();

  type Cache = InfiniteData<BlogCommentsPage, string | null>;

  // Apply to a comment whether it's the row itself OR one of its inline replies
  // (one level deep — replies never nest further). Returns the same reference
  // when nothing matched so React Query can skip re-rendering untouched pages.
  const applyDeep = (
    c: BlogComment,
    id: string,
    apply: (c: BlogComment) => BlogComment,
  ): BlogComment => {
    if (c.id === id) return apply(c);
    if (c.replies.length > 0 && c.replies.some((r) => r.id === id)) {
      return { ...c, replies: c.replies.map((r) => (r.id === id ? apply(r) : r)) };
    }
    return c;
  };

  const patch = (id: string, apply: (c: BlogComment) => BlogComment) => {
    // The prefix spans BOTH the top-level list (all sorts) and every expanded
    // reply thread. A voted reply is patched in its inline copy under the parent
    // (list cache) AND in its standalone copy inside the thread cache — both
    // stay in sync.
    queryClient.setQueriesData<Cache>({ queryKey: ['blog', 'comments', slug] }, (old) => {
      if (!old) return old;
      let touched = false;
      const pages = old.pages.map((page) => {
        let pageTouched = false;
        const items = page.items.map((c) => {
          const next = applyDeep(c, id, apply);
          if (next !== c) pageTouched = true;
          return next;
        });
        if (!pageTouched) return page;
        touched = true;
        return { ...page, items };
      });
      return touched ? { ...old, pages } : old;
    });
  };

  return useMutation<
    CommentVoteResult,
    Error,
    { commentId: string; value: -1 | 0 | 1 },
    { snapshot: Array<[readonly unknown[], Cache | undefined]> }
  >({
    mutationFn: ({ commentId, value }) => voteComment(commentId, value),
    onMutate: async ({ commentId, value }) => {
      await queryClient.cancelQueries({ queryKey: ['blog', 'comments', slug] });
      // Snapshot every matching cache entry for rollback.
      const snapshot = queryClient.getQueriesData<Cache>({ queryKey: ['blog', 'comments', slug] });
      patch(commentId, (c) => {
        // Remove the prior vote from its bucket, then add the new one.
        let upvotes = c.upvotes;
        let downvotes = c.downvotes;
        if (c.myVote === 1) upvotes -= 1;
        if (c.myVote === -1) downvotes -= 1;
        if (value === 1) upvotes += 1;
        if (value === -1) downvotes += 1;
        return {
          ...c,
          upvotes: Math.max(0, upvotes),
          downvotes: Math.max(0, downvotes),
          myVote: value,
        };
      });
      return { snapshot };
    },
    onError: (_err, _vars, ctx) => {
      ctx?.snapshot.forEach(([key, data]) => queryClient.setQueryData(key, data));
    },
    onSuccess: (server, { commentId }) => {
      // Reconcile with the server's authoritative counts.
      patch(commentId, (c) => ({
        ...c,
        upvotes: server.upvotes,
        downvotes: server.downvotes,
        myVote: server.myVote,
      }));
    },
  });
}

export function useReportBlogComment() {
  return useMutation<void, Error, { commentId: string }>({
    mutationFn: ({ commentId }) => reportComment(commentId),
  });
}

// ── Newsletter ────────────────────────────────────────────────────────────────

export function useNewsletterSubscribe() {
  return useMutation<void, Error, { email: string }>({
    mutationFn: ({ email }) => subscribeNewsletter(email),
  });
}

// ── Username claim ──────────────────────────────────────────────────────────────

export function useClaimUsername() {
  const queryClient = useQueryClient();
  return useMutation<void, Error, { username: string }>({
    mutationFn: ({ username }) => claimUsername(username),
    onSuccess: () => {
      // /api/me carries the identity (incl. username once C1 ships it) — refetch.
      void queryClient.invalidateQueries({ queryKey: ['me'] });
    },
  });
}

/**
 * Feature-detect the viewer's username off the locked /api/me contract. C1 may
 * additively extend `user` with a `username` field; until it does, `username`
 * reads null (undefined field) and `hasUsername` is false. Shares the ME_QUERY
 * cache with usePermissions so no extra request is made.
 */
export interface MyUsernameResult {
  username: string | null;
  hasUsername: boolean;
  isLoading: boolean;
  isSignedIn: boolean;
}

export function useMyUsername(): MyUsernameResult {
  const { getAuthToken, isAuthenticated, clerkLoaded } = useAuth();
  const query = useQuery<MeResponse, Error>({
    queryKey: ME_QUERY_KEY,
    queryFn: async () => {
      const token = await getAuthToken();
      return api.get<MeResponse>('/api/me', { token });
    },
    enabled: clerkLoaded && isAuthenticated,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  const raw = (query.data?.user as { username?: string | null } | undefined)?.username;
  const username = typeof raw === 'string' && raw.trim().length > 0 ? raw : null;
  return {
    username,
    hasUsername: username !== null,
    isLoading: query.isLoading,
    isSignedIn: Boolean(isAuthenticated),
  };
}

export { checkUsername, BlogEngagementUnavailableError };
