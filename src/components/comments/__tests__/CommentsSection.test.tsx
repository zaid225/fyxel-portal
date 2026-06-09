// Smoke tests for <CommentsSection> + <CommentItem> + <SortSelector>
// (T-235 / PRD-13 — comments engagement layer).
//
// Pins
//   1. Section heading + count chip render when comments load.
//   2. Empty state renders for tools with no comments.
//   3. Loading skeletons render while query is in-flight.
//   4. Error alert renders on isError.
//   5. Pinned comments render in a dedicated list separate from the
//      main list.
//   6. Pagination controls render only when total > limit.
//   7. SortSelector changing value resets page to 1.
//   8. CommentItem applies defense-in-depth DOMPurify sanitization on
//      `renderedHtml` — script tags are stripped even if the backend
//      somehow leaks them.
//   9. CommentItem deleted-state hides body + actions and shows the
//      removal notice.
//  10. Reply / Edit / Delete actions are gated by sign-in + ownership.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

// ─── Mock data hooks at the module boundary ──────────────────────────
const hooks = vi.hoisted(() => ({
  state: {
    data: undefined as
      | { data: { comments: unknown[]; pinned: unknown[]; pagination: { total: number; page: number; limit: number; hasMore: boolean } } }
      | undefined,
    isLoading: false,
    isError: false,
  },
  toggleLikeMutate: vi.fn(),
  deleteMutate: vi.fn(),
}));

vi.mock('@/hooks/useComments', async () => {
  const actual = await vi.importActual<typeof import('@/hooks/useComments')>('@/hooks/useComments');
  return {
    ...actual,
    // Adapt the old-shape test fixtures (`state.data.data.{comments,pinned,
    // pagination}`) to the keyset/infinite-query shape the component now reads
    // (`data.pages[].data` + hasNextPage/fetchNextPage).
    useToolComments: () => {
      const inner = hooks.state.data?.data;
      return {
        data: inner
          ? {
              pages: [
                {
                  data: {
                    comments: inner.comments,
                    pinned: inner.pinned,
                    hasMore: inner.pagination.hasMore,
                    nextCursor: inner.pagination.hasMore ? 'cursor2' : null,
                  },
                },
              ],
              pageParams: [undefined],
            }
          : undefined,
        isLoading: hooks.state.isLoading,
        isError: hooks.state.isError,
        hasNextPage: inner?.pagination.hasMore ?? false,
        isFetchingNextPage: false,
        fetchNextPage: vi.fn(),
      };
    },
    useToggleCommentLike: () => ({
      mutate: hooks.toggleLikeMutate,
      isPending: false,
      variables: undefined,
    }),
    useDeleteComment: () => ({
      mutate: hooks.deleteMutate,
      isPending: false,
      variables: undefined,
    }),
    // T-237 composer mutations — stubbed so rendering the inline/top-level
    // <CommentComposer> doesn't need a real QueryClient.
    usePostComment: () => ({ mutate: vi.fn(), isPending: false, variables: undefined }),
    useEditComment: () => ({ mutate: vi.fn(), isPending: false, variables: undefined }),
    // Lazy reply thread (<CommentReplies>) — stub the infinite query so it
    // doesn't reach for a real QueryClient in these unit renders.
    useCommentReplies: () => ({
      data: undefined,
      isLoading: false,
      isError: false,
      hasNextPage: false,
      isFetchingNextPage: false,
      fetchNextPage: vi.fn(),
    }),
  };
});

// Mock Clerk so anonymous + signed-in scenarios are controllable.
const clerkState = vi.hoisted(() => ({
  isSignedIn: false as boolean,
  userId: null as string | null,
}));

vi.mock('@clerk/clerk-react', () => ({
  useAuth: () => ({
    isLoaded: true,
    isSignedIn: clerkState.isSignedIn,
    userId: clerkState.userId,
    getToken: async () => 'tok',
  }),
  useUser: () => ({
    isLoaded: true,
    user: clerkState.userId ? { id: clerkState.userId } : null,
  }),
}));

import { CommentsSection } from '@/components/comments/CommentsSection';
import { CommentItem } from '@/components/comments/CommentItem';
import type { CommentRecord } from '@/hooks/useComments';
import commentsEn from '../../../../public/locales/en-US/comments.json';

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(ICU).use(initReactI18next).init({
    lng: 'en-US',
    fallbackLng: 'en-US',
    ns: ['comments'],
    defaultNS: 'comments',
    resources: { 'en-US': { comments: commentsEn } },
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });
  return i18n;
}

function renderSection() {
  return render(
    <MemoryRouter>
      <I18nextProvider i18n={makeI18n()}>
        <CommentsSection toolSlug="case-converter" />
      </I18nextProvider>
    </MemoryRouter>,
  );
}

function makeComment(over: Partial<CommentRecord> = {}): CommentRecord {
  return {
    id: 'c1',
    toolId: 't1',
    parentId: null,
    author: { id: 'u1', displayName: 'Ada Lovelace', avatarUrl: null, role: 'user' },
    bodyMd: 'hello',
    renderedHtml: '<p>hello</p>',
    status: 'visible',
    isPinned: false,
    pinnedOrder: null,
    likeCount: 0,
    replyCount: 0,
    isLikedByMe: false,
    editedAt: null,
    editCount: 0,
    createdAt: new Date().toISOString(),
    ...over,
  };
}

beforeEach(() => {
  hooks.state.data = undefined;
  hooks.state.isLoading = false;
  hooks.state.isError = false;
  hooks.toggleLikeMutate.mockClear();
  hooks.deleteMutate.mockClear();
  clerkState.isSignedIn = false;
  clerkState.userId = null;
});

describe('CommentsSection — layout + state branches', () => {
  it('renders the heading', () => {
    hooks.state.data = {
      data: { comments: [], pinned: [], pagination: { total: 0, page: 1, limit: 10, hasMore: false } },
    };
    renderSection();
    expect(screen.getByRole('heading', { name: /Comments/i, level: 2 })).toBeInTheDocument();
  });

  it('renders the empty state when no comments exist', () => {
    hooks.state.data = {
      data: { comments: [], pinned: [], pagination: { total: 0, page: 1, limit: 10, hasMore: false } },
    };
    renderSection();
    expect(screen.getByTestId('comments-empty')).toBeInTheDocument();
  });

  it('renders the loading skeleton when isLoading=true', () => {
    hooks.state.data = undefined;
    hooks.state.isLoading = true;
    renderSection();
    expect(screen.getByTestId('comments-loading')).toBeInTheDocument();
  });

  it('renders the error alert when isError=true', () => {
    hooks.state.isError = true;
    renderSection();
    expect(screen.getByTestId('comments-error')).toBeInTheDocument();
  });
});

describe('CommentsSection — pinned + paginated lists', () => {
  it('separates pinned comments from the main list', () => {
    hooks.state.data = {
      data: {
        comments: [makeComment({ id: 'c2', bodyMd: 'normal' })],
        pinned: [makeComment({ id: 'p1', isPinned: true, bodyMd: 'pinned' })],
        pagination: { total: 1, page: 1, limit: 10, hasMore: false },
      },
    };
    renderSection();
    const pinnedList = screen.getByTestId('comments-pinned-list');
    const mainList = screen.getByTestId('comments-list');
    expect(within(pinnedList).getByTestId('comment-p1')).toBeInTheDocument();
    expect(within(mainList).getByTestId('comment-c2')).toBeInTheDocument();
  });

  it('shows the "Load more" control when there are more pages', () => {
    hooks.state.data = {
      data: {
        comments: Array.from({ length: 10 }, (_, i) => makeComment({ id: `c${i}` })),
        pinned: [],
        pagination: { total: 25, page: 1, limit: 10, hasMore: true },
      },
    };
    renderSection();
    expect(screen.getByTestId('comments-load-more')).toBeInTheDocument();
    expect(screen.getByTestId('comments-load-more')).not.toBeDisabled();
  });

  it('hides "Load more" when there are no more pages', () => {
    hooks.state.data = {
      data: {
        comments: [makeComment()],
        pinned: [],
        pagination: { total: 1, page: 1, limit: 10, hasMore: false },
      },
    };
    renderSection();
    expect(screen.queryByTestId('comments-load-more')).toBeNull();
  });
});

describe('CommentsSection — sort selector', () => {
  it('renders a sort trigger when comments exist', () => {
    hooks.state.data = {
      data: {
        comments: [makeComment()],
        pinned: [],
        pagination: { total: 1, page: 1, limit: 10, hasMore: false },
      },
    };
    renderSection();
    expect(screen.getByTestId('comments-sort-trigger')).toBeInTheDocument();
  });
});

describe('CommentItem — defense-in-depth sanitization', () => {
  it('strips <script> tags from renderedHtml even if backend leaks them', () => {
    const malicious = makeComment({
      id: 'c-evil',
      renderedHtml: '<p>safe</p><script>alert("xss")</script><p>after</p>',
    });
    render(
      <I18nextProvider i18n={makeI18n()}>
        <CommentItem comment={malicious} isSignedIn={false} currentUserId={null} />
      </I18nextProvider>,
    );
    const body = screen.getByTestId('comment-c-evil-body');
    expect(body.innerHTML).not.toContain('<script>');
    expect(body.innerHTML).not.toContain('alert(');
    expect(body.textContent).toContain('safe');
    expect(body.textContent).toContain('after');
  });

  it('strips dangerous on-event handlers like onclick', () => {
    const malicious = makeComment({
      id: 'c-evt',
      renderedHtml: '<p onclick="alert(1)">click me</p>',
    });
    render(
      <I18nextProvider i18n={makeI18n()}>
        <CommentItem comment={malicious} isSignedIn={false} currentUserId={null} />
      </I18nextProvider>,
    );
    const body = screen.getByTestId('comment-c-evt-body');
    expect(body.innerHTML).not.toContain('onclick');
  });
});

describe('CommentItem — state branches', () => {
  it('shows the deleted notice and hides the body for deleted_by_author', () => {
    const c = makeComment({ id: 'c-del', status: 'deleted_by_author' });
    render(
      <I18nextProvider i18n={makeI18n()}>
        <CommentItem comment={c} isSignedIn={false} currentUserId={null} />
      </I18nextProvider>,
    );
    expect(screen.getByTestId('comment-c-del-deleted-notice')).toBeInTheDocument();
    expect(screen.queryByTestId('comment-c-del-body')).toBeNull();
    expect(screen.queryByTestId('comment-c-del-like')).toBeNull();
  });

  it('renders the pinned badge for isPinned=true', () => {
    const c = makeComment({ id: 'c-pin', isPinned: true });
    render(
      <I18nextProvider i18n={makeI18n()}>
        <CommentItem comment={c} isSignedIn={false} currentUserId={null} />
      </I18nextProvider>,
    );
    expect(screen.getByTestId('comment-c-pin-pinned')).toBeInTheDocument();
  });

  it('renders an admin role badge when the author is admin', () => {
    const c = makeComment({
      id: 'c-adm',
      author: { id: 'u-adm', displayName: 'Moderator', avatarUrl: null, role: 'admin' },
    });
    const { container } = render(
      <I18nextProvider i18n={makeI18n()}>
        <CommentItem comment={c} isSignedIn={false} currentUserId={null} />
      </I18nextProvider>,
    );
    expect(container.querySelector('[data-testid="comment-c-adm"]')!.textContent).toMatch(/Admin/);
  });
});

describe('CommentItem — auth-gated actions', () => {
  it('exposes Reply only when signed-in', () => {
    const c = makeComment({ id: 'c-rep' });
    const { rerender } = render(
      <I18nextProvider i18n={makeI18n()}>
        <CommentItem comment={c} isSignedIn={false} currentUserId={null} onReply={() => {}} />
      </I18nextProvider>,
    );
    expect(screen.queryByTestId('comment-c-rep-reply')).toBeNull();

    rerender(
      <I18nextProvider i18n={makeI18n()}>
        <CommentItem comment={c} isSignedIn={true} currentUserId="u-other" onReply={() => {}} />
      </I18nextProvider>,
    );
    expect(screen.getByTestId('comment-c-rep-reply')).toBeInTheDocument();
  });

  it('exposes Edit only to the comment owner within 15 min window', () => {
    const recent = makeComment({
      id: 'c-edit',
      author: { id: 'u-owner', displayName: 'Owner', avatarUrl: null, role: 'user' },
      createdAt: new Date(Date.now() - 60_000).toISOString(),
    });
    render(
      <I18nextProvider i18n={makeI18n()}>
        <CommentItem comment={recent} isSignedIn={true} currentUserId="u-owner" onEdit={() => {}} />
      </I18nextProvider>,
    );
    expect(screen.getByTestId('comment-c-edit-edit')).toBeInTheDocument();
  });

  it('hides Edit for non-owners', () => {
    const c = makeComment({
      id: 'c-edit2',
      author: { id: 'u-owner', displayName: 'Owner', avatarUrl: null, role: 'user' },
    });
    render(
      <I18nextProvider i18n={makeI18n()}>
        <CommentItem comment={c} isSignedIn={true} currentUserId="u-other" onEdit={() => {}} />
      </I18nextProvider>,
    );
    expect(screen.queryByTestId('comment-c-edit2-edit')).toBeNull();
  });

  it('requires double-click to confirm delete (two-step pattern)', () => {
    const onDelete = vi.fn();
    const c = makeComment({
      id: 'c-del2',
      author: { id: 'u-owner', displayName: 'Owner', avatarUrl: null, role: 'user' },
    });
    render(
      <I18nextProvider i18n={makeI18n()}>
        <CommentItem comment={c} isSignedIn={true} currentUserId="u-owner" onDelete={onDelete} />
      </I18nextProvider>,
    );
    const btn = screen.getByTestId('comment-c-del2-delete');
    fireEvent.click(btn);
    expect(onDelete).not.toHaveBeenCalled();
    // Second click confirms
    fireEvent.click(btn);
    expect(onDelete).toHaveBeenCalledWith('c-del2');
  });
});

describe('CommentItem — like interaction', () => {
  it('calls onToggleLike for signed-in users', () => {
    const onToggleLike = vi.fn();
    const c = makeComment({ id: 'c-like', likeCount: 5 });
    render(
      <I18nextProvider i18n={makeI18n()}>
        <CommentItem
          comment={c}
          isSignedIn={true}
          currentUserId="u-other"
          onToggleLike={onToggleLike}
        />
      </I18nextProvider>,
    );
    fireEvent.click(screen.getByTestId('comment-c-like-like'));
    expect(onToggleLike).toHaveBeenCalledWith('c-like');
  });
});
