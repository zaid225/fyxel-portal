// CommentsSection — main container for tool-page comments (T-235 / PRD-13).
//
// Layout:
//
//   ┌─ Header: sort selector ──────────────────────────────────┐
//   ├─ Top-level composer (create)                             │
//   ├─ Pinned comments (always at top, max 3)                  │
//   ├─ Comment list (keyset/cursor infinite, current sort)     │
//   ├─ Empty state OR error state OR loading state             │
//   └─ "Load more comments" (keyset cursor — YouTube-style)    │
//
// Scalability (2026-06-04): the list is keyset/cursor-paginated via
// useInfiniteQuery — we never load all comments and never compute a true
// total COUNT(*). Each top-level comment ships a ≤3-reply inline preview +
// `replyCount`; the full reply thread lazy-loads on demand via
// <CommentReplies> (GET /api/comments/:id/replies). A tool with a million
// comments stays cheap: O(page) reads, no offset scan, no count.
//
// Anonymous-friendly: list query works without auth. Like / reply / edit /
// delete buttons surface sign-in prompts when activated by anonymous viewers.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth as useClerkAuth, useUser } from '@clerk/clerk-react';
import { MessageSquare, AlertCircle, ChevronDown, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { CommentItem } from './CommentItem';
import { CommentComposer } from './CommentComposer';
import { CommentReplies } from './CommentReplies';
import { SortSelector } from './SortSelector';
import {
  useToolComments,
  useToggleCommentLike,
  useDeleteComment,
  COMMENTS_PAGE_SIZE,
  type CommentRecord,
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

export function CommentsSection({ toolSlug, onReplyTo, onEdit }: CommentsSectionProps) {
  const { t } = useTranslation('comments');
  const { isSignedIn } = useClerkAuth();
  const { user } = useUser();
  const currentUserId = user?.id ?? null;

  const [sort, setSort] = useState<CommentsSort>('top');
  // Inline composer targets: at most one reply box and one edit box open at a
  // time (opening one closes the other) so the thread doesn't sprout multiple
  // textareas.
  const [replyingToId, setReplyingToId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  const query = useToolComments(toolSlug, { sort, limit: COMMENTS_PAGE_SIZE });
  const toggleLike = useToggleCommentLike();
  const deleteComment = useDeleteComment();

  const pages = query.data?.pages ?? [];
  // Flatten every loaded keyset page into one list. Pinned comments are
  // repeated on every page (bounded set) — read them off the first page only.
  const comments = pages.flatMap((p) => p.data.comments);
  const pinned = pages[0]?.data.pinned ?? [];

  function handleSortChange(next: CommentsSort) {
    // Changing sort swaps the query key → the infinite query resets to page 1.
    setSort(next);
    setReplyingToId(null);
    setEditingId(null);
  }

  function handleReply(parentId: string) {
    if (!isSignedIn) {
      toast.info(t('reply.sign_in_prompt', { defaultValue: 'Sign in to reply.' }));
      return;
    }
    // Let the parent override the inline composer if it wants to host its own
    // (back-compat with the original onReplyTo contract); otherwise toggle our
    // inline reply box.
    if (onReplyTo) {
      onReplyTo(parentId);
      return;
    }
    setEditingId(null);
    setReplyingToId((cur) => (cur === parentId ? null : parentId));
  }

  function handleEdit(commentId: string) {
    if (onEdit) {
      onEdit(commentId);
      return;
    }
    setReplyingToId(null);
    setEditingId((cur) => (cur === commentId ? null : commentId));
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

  /** Render one top-level comment: the comment row, its inline edit / reply
   *  composers, and its lazy-loaded reply thread (<CommentReplies> owns the
   *  ≤3 preview + "view all N replies" disclosure + per-reply edit). Shared by
   *  pinned + list so the two render paths stay identical. */
  function renderTopLevel(c: CommentRecord) {
    return (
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
        {editingId === c.id ? (
          <div className="mt-2 ml-8" data-testid="comment-edit-composer">
            <CommentComposer
              toolSlug={toolSlug}
              mode="edit"
              editCommentId={c.id}
              initialValue={c.bodyMd}
              autoFocus
              onDone={() => setEditingId(null)}
            />
          </div>
        ) : null}
        {replyingToId === c.id ? (
          <div className="mt-2 ml-8" data-testid="comment-reply-composer">
            <CommentComposer
              toolSlug={toolSlug}
              mode="reply"
              parentId={c.id}
              autoFocus
              onDone={() => setReplyingToId(null)}
            />
          </div>
        ) : null}
        <CommentReplies
          parent={c}
          toolSlug={toolSlug}
          isSignedIn={!!isSignedIn}
          currentUserId={currentUserId}
          onToggleLike={handleLike}
          likePendingId={toggleLike.isPending ? toggleLike.variables?.commentId ?? null : null}
          onReply={handleReply}
          onEdit={handleEdit}
          onDelete={handleDelete}
          deletePendingId={deleteComment.isPending ? deleteComment.variables?.commentId ?? null : null}
          editingId={editingId}
          onEditDone={() => setEditingId(null)}
        />
      </li>
    );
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
        </h2>
        {comments.length > 0 || pinned.length > 0 ? (
          <SortSelector value={sort} onChange={handleSortChange} />
        ) : null}
      </div>

      {/* Top-level composer (T-237). Self-gates on sign-in. */}
      {!onReplyTo ? (
        <CommentComposer toolSlug={toolSlug} mode="create" />
      ) : null}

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

      {/* Loading (first page) */}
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
          {pinned.map(renderTopLevel)}
        </ul>
      ) : null}

      {/* Empty state */}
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

      {/* Main list */}
      {!query.isLoading && comments.length > 0 ? (
        <ul className="space-y-2" data-testid="comments-list">
          {comments.map(renderTopLevel)}
        </ul>
      ) : null}

      {/* Load more (keyset cursor — no page numbers, no total) */}
      {query.hasNextPage ? (
        <div className="flex justify-center pt-2" data-testid="comments-pagination">
          <Button
            variant="outline"
            size="sm"
            onClick={() => query.fetchNextPage()}
            disabled={query.isFetchingNextPage}
            data-testid="comments-load-more"
            className="gap-1.5"
          >
            {query.isFetchingNextPage ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            )}
            {t('pagination.load_more', { defaultValue: 'Load more comments' })}
          </Button>
        </div>
      ) : null}

      {/* Mutation in-flight indicator */}
      {toggleLike.isPending || deleteComment.isPending ? (
        <div className="text-xs text-muted-foreground flex items-center gap-1.5" data-testid="comments-mutation-indicator">
          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
          {t('mutation.in_flight', { defaultValue: 'Updating…' })}
        </div>
      ) : null}
    </section>
  );
}
