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
  postComment,
  postReaction,
  reportComment,
  subscribeNewsletter,
  type BlogComment,
  type BlogCommentsPage,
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

const COMMENTS_KEY = (slug: string) => ['blog', 'comments', slug] as const;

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

export function useBlogComments(slug: string | undefined): UseBlogCommentsResult {
  const query = useInfiniteQuery<
    BlogCommentsPage,
    Error,
    InfiniteData<BlogCommentsPage, string | null>,
    ReturnType<typeof COMMENTS_KEY>,
    string | null
  >({
    queryKey: COMMENTS_KEY(slug ?? '__none__'),
    enabled: typeof slug === 'string' && slug.length > 0,
    initialPageParam: null,
    queryFn: ({ pageParam, signal }) => fetchComments(slug as string, pageParam, signal),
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

export function usePostBlogComment(slug: string) {
  const queryClient = useQueryClient();
  return useMutation<BlogComment | null, Error, PostCommentInput>({
    mutationFn: (input) => postComment(slug, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: COMMENTS_KEY(slug) });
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
