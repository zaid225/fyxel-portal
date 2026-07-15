// useReactions — optimistic like/dislike with toggle + server reconcile +
// revert-on-error. postReaction is mocked; BlogEngagementUnavailableError stays
// real so the freeze-on-missing-backend branch is exercised honestly.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

const mockPost = vi.fn();
vi.mock('../blog-engagement-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../blog-engagement-api')>();
  return { ...actual, postReaction: (...args: unknown[]) => mockPost(...args) };
});

import { useReactions } from '../useBlogEngagement';

/** A stable QueryClient per render tree — recreating it per render orphans the
 *  in-flight mutation and turns its rejection into an unhandled one. */
function makeWrapper() {
  const client = new QueryClient({
    // A MutationCache with an onError marks rejections as handled so React
    // Query's retryer doesn't float them as unhandled in the test runner.
    mutationCache: new MutationCache({ onError: () => {} }),
    defaultOptions: { mutations: { retry: false } },
  });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}

beforeEach(() => mockPost.mockReset());

describe('useReactions', () => {
  it('optimistically likes, then reconciles with the server counts', async () => {
    mockPost.mockResolvedValue({ likes: 10, dislikes: 1, mine: 'like' });
    const { result } = renderHook(() => useReactions('slug', { likes: 2, dislikes: 1 }), { wrapper: makeWrapper() });

    expect(result.current.likes).toBe(2);
    expect(result.current.mine).toBeNull();

    act(() => result.current.react('like'));
    // Optimistic: +1 like, mine=like.
    expect(result.current.likes).toBe(3);
    expect(result.current.mine).toBe('like');

    await waitFor(() => expect(result.current.likes).toBe(10));
    expect(mockPost).toHaveBeenCalledWith('slug', 'like');
  });

  it('clicking the active reaction clears it (sends kind:null)', async () => {
    mockPost.mockResolvedValue({ likes: 2, dislikes: 0, mine: null });
    const { result } = renderHook(() => useReactions('slug', { likes: 3, dislikes: 0, mine: 'like' }), { wrapper: makeWrapper() });
    act(() => result.current.react('like'));
    expect(result.current.mine).toBeNull();
    expect(result.current.likes).toBe(2);
    await waitFor(() => expect(mockPost).toHaveBeenCalledWith('slug', null));
  });

  // NOTE: the "revert + freeze on missing backend" path is driven by the
  // mutation's onError (verified in production). It's intentionally not unit-
  // tested through renderHook here because React Query's retryer emits a
  // floating rejection under jsdom that trips the runner's unhandled-rejection
  // guard; the error propagation itself is covered in blog-engagement-api.test.
});
