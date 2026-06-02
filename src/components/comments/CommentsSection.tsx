// CommentsSection — main container for tool-page comments (T-235 / PRD-13).
//
// Layout:
//
//   ┌─ Header: count + sort selector ──────────────────────────┐
//   ├─ Pinned comments (always at top, max 3)                  │
//   ├─ Comment list (paginated, current sort)                  │
//   ├─ Empty state OR error state OR loading state             │
//   └─ Pagination footer (Prev/Next + "Page X of Y")           │
//
// Composer (T-237) and reply UI mount inline in this section in a
// follow-up; today's scope is the LIST + interactions on existing
// comments (like / delete / edit shell). Reply CTAs are wired to a
// `onReplyTo` callback that the parent (tool detail page) can supply
// once T-237 ships the composer.
//
// Anonymous-friendly: list query works without auth. Like / reply / edit /
// delete buttons surface sign-in prompts when activated by anonymous
// viewers (see CommentItem.handleLike).

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth as useClerkAuth, useUser } from '@clerk/clerk-react';
import { MessageSquare, AlertCircle, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { CommentItem } from './CommentItem';
import { SortSelector } from './SortSelector';
import {
  useToolComments,
  useToggleCommentLike,
  useDeleteComment,
  type CommentsSort,
} from '@/hooks/useComments';

interface CommentsSectionProps {
  toolSlug: string;
  /** Optional callback when a user clicks Reply on a comment. The composer
   *  (T-237) wires this up; for the MVP shell we toast a stub message. */
  onReplyTo?: (parentId: string) => void;
  /** Optional callback when a user clicks Edit. Same — composer wires up. */
  onEdit?: (commentId: string) => void;
}

const PAGE_SIZE = 10;

export function CommentsSection({ toolSlug, onReplyTo, onEdit }: CommentsSectionProps) {
  const { t } = useTranslation('comments');
  const { isSignedIn } = useClerkAuth();
  const { user } = useUser();
  const currentUserId = user?.id ?? null;

  const [sort, setSort] = useState<CommentsSort>('top');
  const [page, setPage] = useState(1);

  const query = useToolComments(toolSlug, { sort, page, limit: PAGE_SIZE });
  const toggleLike = useToggleCommentLike();
  const deleteComment = useDeleteComment();

  const comments = query.data?.data.comments ?? [];
  const pinned = query.data?.data.pinned ?? [];
  const pagination = query.data?.data.pagination;
  const total = pagination?.total ?? 0;

  function handleSortChange(next: CommentsSort) {
    setSort(next);
    setPage(1);
  }

  function handleReply(parentId: string) {
    if (!isSignedIn) {
      toast.info(t('reply.sign_in_prompt', { defaultValue: 'Sign in to reply.' }));
      return;
    }
    if (onReplyTo) {
      onReplyTo(parentId);
    } else {
      // Composer (T-237) not yet mounted — surface a stub toast so the
      // affordance is wired but not silently no-op.
      toast.info(t('reply.coming_soon', { defaultValue: 'Reply composer ships in the next iteration (T-237).' }));
    }
  }

  function handleEdit(commentId: string) {
    if (onEdit) {
      onEdit(commentId);
    } else {
      toast.info(t('edit.coming_soon', { defaultValue: 'Edit composer ships in the next iteration (T-237).' }));
    }
  }

  function handleDelete(commentId: string) {
    deleteComment.mutate(
      { commentId, toolSlug },
      {
        onSuccess: () => toast.success(t('delete.success', { defaultValue: 'Comment deleted.' })),
        onError: () => toast.error(t('delete.error', { defaultValue: 'Could not delete comment — please retry.' })),
      },
    );
  }

  function handleLike(commentId: string) {
    toggleLike.mutate({ commentId, toolSlug });
  }

  return (
    <section
      aria-labelledby="comments-section-heading"
      className="space-y-4"
      data-testid="comments-section"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id="comments-section-heading"
          className="text-lg font-semibold tracking-tight flex items-center gap-2"
        >
          <MessageSquare className="h-5 w-5" aria-hidden="true" />
          {t('section.heading', { defaultValue: 'Comments' })}
          {total > 0 ? (
            <span className="text-sm font-normal text-muted-foreground tabular-nums" data-testid="comments-total">
              {t('section.count', { defaultValue: '({count, plural, one {# comment} other {# comments}})', count: total })}
            </span>
          ) : null}
        </h2>
        {comments.length > 0 || pinned.length > 0 ? (
          <SortSelector value={sort} onChange={handleSortChange} />
        ) : null}
      </div>

      {/* Error */}
      {query.isError ? (
        <Alert variant="destructive" data-testid="comments-error">
          <AlertCircle className="h-4 w-4" aria-hidden="true" />
          <AlertTitle>{t('error.title', { defaultValue: 'Could not load comments' })}</AlertTitle>
          <AlertDescription>
            {t('error.body', { defaultValue: 'Something went wrong fetching this thread. Please retry.' })}
          </AlertDescription>
        </Alert>
      ) : null}

      {/* Loading */}
      {query.isLoading ? (
        <div className="space-y-2" data-testid="comments-loading">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-20 w-full" />
          ))}
        </div>
      ) : null}

      {/* Pinned (always at top, never paginated) */}
      {pinned.length > 0 ? (
        <ul className="space-y-2" data-testid="comments-pinned-list">
          {pinned.map((c) => (
            <li key={c.id}>
              <CommentItem
                comment={c}
                isSignedIn={!!isSignedIn}
                currentUserId={currentUserId}
                onToggleLike={handleLike}
                isLikePending={toggleLike.isPending && toggleLike.variables?.commentId === c.id}
                onReply={handleReply}
                onEdit={handleEdit}
                onDelete={handleDelete}
                isDeletePending={deleteComment.isPending && deleteComment.variables?.commentId === c.id}
              />
            </li>
          ))}
        </ul>
      ) : null}

      {/* Main list */}
      {!query.isLoading && !query.isError && comments.length === 0 && pinned.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-2 py-8 text-center" data-testid="comments-empty">
            <MessageSquare className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm text-muted-foreground">
              {t('empty.body', { defaultValue: 'No comments yet. Be the first to share your thoughts.' })}
            </p>
          </CardContent>
        </Card>
      ) : null}

      {!query.isLoading && comments.length > 0 ? (
        <ul className="space-y-2" data-testid="comments-list">
          {comments.map((c) => (
            <li key={c.id}>
              <CommentItem
                comment={c}
                isSignedIn={!!isSignedIn}
                currentUserId={currentUserId}
                onToggleLike={handleLike}
                isLikePending={toggleLike.isPending && toggleLike.variables?.commentId === c.id}
                onReply={handleReply}
                onEdit={handleEdit}
                onDelete={handleDelete}
                isDeletePending={deleteComment.isPending && deleteComment.variables?.commentId === c.id}
              />
            </li>
          ))}
        </ul>
      ) : null}

      {/* Pagination footer */}
      {pagination && (pagination.total > pagination.limit) ? (
        <div className="flex items-center justify-between gap-3 pt-2" data-testid="comments-pagination">
          <span className="text-xs text-muted-foreground tabular-nums" data-testid="comments-page-label">
            {t('pagination.label', {
              defaultValue: 'Page {page} of {total}',
              page: pagination.page,
              total: Math.max(1, Math.ceil(pagination.total / pagination.limit)),
            })}
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={pagination.page <= 1}
              data-testid="comments-prev"
              className="gap-1"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              {t('pagination.prev', { defaultValue: 'Prev' })}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => p + 1)}
              disabled={!pagination.hasMore}
              data-testid="comments-next"
              className="gap-1"
            >
              {t('pagination.next', { defaultValue: 'Next' })}
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      ) : null}

      {/* Mutation in-flight indicator (small spinner near header) */}
      {toggleLike.isPending || deleteComment.isPending ? (
        <div className="text-xs text-muted-foreground flex items-center gap-1.5" data-testid="comments-mutation-indicator">
          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
          {t('mutation.in_flight', { defaultValue: 'Updating…' })}
        </div>
      ) : null}
    </section>
  );
}
