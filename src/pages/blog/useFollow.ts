// useFollow — the shared follow-state hook behind <FollowButton> and the
// author-page / index follower counts.
//
// One TanStack Query per (username) keyed cache holds the authoritative
// { following, followerCount, followingCount }. Every consumer of useFollow for
// the same username reads that ONE cache entry, so an optimistic toggle from
// the button and the follower count in the page header stay in lockstep. The
// toggle is optimistic (flip + recount immediately) and rolls back on error;
// a missing backend (BlogApiUnavailableError) surfaces as `unavailable` so the
// button hides rather than erroring at the reader.

import { useCallback } from 'react';
import { useAuth as useClerkAuth } from '@clerk/clerk-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  BlogApiUnavailableError,
  followAuthor,
  getFollowStatus,
  unfollowAuthor,
  type FollowStatus,
} from './follow-api';

const followKey = (username: string) => ['blog', 'follow', username] as const;

const EMPTY_STATUS: FollowStatus = { following: false, followerCount: 0, followingCount: null };

export interface UseFollowResult {
  following: boolean;
  followerCount: number;
  /** null when the backend doesn't project the author's own following count. */
  followingCount: number | null;
  /** True while the initial status GET is in flight (no data yet). */
  isLoading: boolean;
  /** True once the follow routes feature-detected as missing → hide the button. */
  unavailable: boolean;
  /** True while a toggle mutation is in flight. */
  isPending: boolean;
  isSignedIn: boolean;
  /** Optimistically toggle follow/unfollow (no-op when anonymous or unavailable). */
  toggle: () => void;
}

export function useFollow(
  username: string | null | undefined,
  opts: { onError?: () => void } = {},
): UseFollowResult {
  const { isSignedIn } = useClerkAuth();
  const queryClient = useQueryClient();
  const enabled = typeof username === 'string' && username.length > 0;
  const key = followKey(username ?? '__none__');

  const statusQuery = useQuery({
    queryKey: key,
    enabled,
    queryFn: ({ signal }) => getFollowStatus(username as string, signal),
    retry: false,
    staleTime: 60_000,
  });

  const unavailable = statusQuery.isError && statusQuery.error instanceof BlogApiUnavailableError;
  const status = statusQuery.data ?? EMPTY_STATUS;

  const mutation = useMutation<FollowStatus, Error, boolean, { prev: FollowStatus | undefined }>({
    mutationFn: (next) => (next ? followAuthor(username as string) : unfollowAuthor(username as string)),
    onMutate: async (next) => {
      await queryClient.cancelQueries({ queryKey: key });
      const prev = queryClient.getQueryData<FollowStatus>(key);
      queryClient.setQueryData<FollowStatus>(key, (old) => {
        const base = old ?? EMPTY_STATUS;
        // Only move the count when the edge actually flips (idempotent re-clicks
        // must not drift it). Never below zero.
        const flipped = base.following !== next;
        const followerCount = flipped
          ? Math.max(0, base.followerCount + (next ? 1 : -1))
          : base.followerCount;
        return { ...base, following: next, followerCount };
      });
      return { prev };
    },
    onError: (_err, _next, ctx) => {
      if (ctx?.prev !== undefined) queryClient.setQueryData(key, ctx.prev);
      opts.onError?.();
    },
    onSuccess: (data) => {
      queryClient.setQueryData<FollowStatus>(key, (old) => ({
        following: data.following,
        followerCount: data.followerCount,
        // The toggle response omits followingCount — keep the status value.
        followingCount: data.followingCount ?? old?.followingCount ?? null,
      }));
      // Refresh the signed-in viewer's following feed after a change.
      void queryClient.invalidateQueries({ queryKey: ['blog', 'following', 'feed'] });
    },
  });

  const toggle = useCallback(() => {
    if (!enabled || unavailable || !isSignedIn) return;
    mutation.mutate(!status.following);
  }, [enabled, unavailable, isSignedIn, mutation, status.following]);

  return {
    following: status.following,
    followerCount: status.followerCount,
    followingCount: status.followingCount,
    isLoading: enabled && statusQuery.isPending,
    unavailable,
    isPending: mutation.isPending,
    isSignedIn: Boolean(isSignedIn),
    toggle,
  };
}
