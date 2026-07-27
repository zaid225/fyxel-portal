// useBookmark — the save-for-later toggle behind the reader's Save button.
//
// The reader already has the viewer's edge on the post payload
// (`post.viewerBookmarked`), so — like useReactions — this seeds LOCAL state
// from that prop instead of issuing a status GET. A click optimistically flips
// the state, then reconciles with the toggle response. On failure it rolls back
// and surfaces a toast (opts.onError); a feature-detected missing backend
// (BlogApiUnavailableError) freezes the control instead of erroring at the
// reader. mutate() (not mutateAsync) swallows the rejection internally so there
// is no unhandled-rejection noise.

import { useCallback, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { BlogApiUnavailableError, toggleBookmark } from './bookmark-api';

export interface UseBookmarkResult {
  bookmarked: boolean;
  /** True while a toggle mutation is in flight. */
  pending: boolean;
  /** True once the bookmark route feature-detected as missing (button freezes). */
  disabled: boolean;
  /** Optimistically toggle saved/unsaved. */
  toggle: () => void;
}

export function useBookmark(
  postId: string | null | undefined,
  initialBookmarked: boolean,
  opts: { onError?: () => void } = {},
): UseBookmarkResult {
  const queryClient = useQueryClient();
  const [bookmarked, setBookmarked] = useState(initialBookmarked);
  const [disabled, setDisabled] = useState(false);
  // Latest-committed value so `toggle()` can compute the optimistic flip WITHOUT
  // calling mutate inside a setState updater (that double-fires in StrictMode
  // and orphans the mutation promise) — mirrors useReactions.
  const bookmarkedRef = useRef(bookmarked);
  bookmarkedRef.current = bookmarked;

  const mutation = useMutation<boolean, Error, { next: boolean; prev: boolean }>({
    mutationFn: () => toggleBookmark(postId as string),
    onError: (err, vars) => {
      // Revert the optimistic guess; a missing backend freezes the control
      // silently, a real failure surfaces the toast.
      setBookmarked(vars.prev);
      bookmarkedRef.current = vars.prev;
      if (err instanceof BlogApiUnavailableError) setDisabled(true);
      else opts.onError?.();
    },
    onSuccess: (server) => {
      // Reconcile with the server's authoritative edge (guards against optimistic
      // drift on rapid re-clicks).
      setBookmarked(server);
      bookmarkedRef.current = server;
      // A change to the saved set should refresh the viewer's Saved feed the next
      // time it mounts (unsaving from the reader must drop the card there).
      void queryClient.invalidateQueries({ queryKey: ['blog', 'bookmarks', 'me'] });
    },
  });

  const toggle = useCallback(() => {
    if (disabled || !postId) return;
    const prev = bookmarkedRef.current;
    const next = !prev;
    bookmarkedRef.current = next;
    setBookmarked(next);
    // Fire-and-forget: onError reverts/freezes. mutate() swallows the rejection.
    mutation.mutate({ next, prev });
  }, [disabled, postId, mutation]);

  return { bookmarked, pending: mutation.isPending, disabled, toggle };
}
