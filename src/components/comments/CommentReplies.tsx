// CommentReplies — lazy-loaded reply thread for a single top-level comment.
//
// YouTube-style disclosure: a top-level comment ships an inline preview of its
// first ≤3 replies (CommentRecord.replies) plus a total `replyCount`. When
// replyCount > the inline preview, we show a "View all {n} replies" toggle.
// Clicking it enables a keyset/infinite `useCommentReplies` query against
// GET /api/comments/:id/replies and renders the full chronological list with
// its own "Load more replies" button.
//
// Dedupe contract: the first page of the replies endpoint overlaps the inline
// preview (both start at the chronological head). We render the loaded pages
// as the source of truth once expanded and drop the inline preview to avoid
// doubling the first 3. Before expansion we render only the inline preview.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronUp, Loader2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { CommentItem } from './CommentItem';
import { CommentComposer } from './CommentComposer';
import { useCommentReplies, type CommentRecord } from '@/hooks/useComments';

interface CommentRepliesProps {
  /** The parent top-level comment. */
  parent: CommentRecord;
  toolSlug: string;
  isSignedIn: boolean;
  currentUserId: string | null;
  onToggleLike: (commentId: string) => void;
  likePendingId: string | null;
  onReply: (parentId: string) => void;
  onEdit: (commentId: string) => void;
  onDelete: (commentId: string) => void;
  deletePendingId: string | null;
  /** Currently-open inline edit target (shared across the thread). */
  editingId: string | null;
  onEditDone: () => void;
}

/** Merge inline-preview replies with the lazily-loaded pages, de-duplicating
 *  by id (the loaded first page repeats the preview's head). Loaded rows win
 *  so edits/likes from the fresh fetch are reflected. */
function dedupeById(rows: CommentRecord[]): CommentRecord[] {
  const seen = new Set<string>();
  const out: CommentRecord[] = [];
  for (const r of rows) {
    if (seen.has(r.id)) continue;
    seen.add(r.id);
    out.push(r);
  }
  return out;
}

export function CommentReplies({
  parent,
  toolSlug,
  isSignedIn,
  currentUserId,
  onToggleLike,
  likePendingId,
  onReply,
  onEdit,
  onDelete,
  deletePendingId,
  editingId,
  onEditDone,
}: CommentRepliesProps) {
  const { t } = useTranslation('comments');
  const [expanded, setExpanded] = useState(false);

  const preview = parent.replies ?? [];
  const replyCount = parent.replyCount;

  const repliesQuery = useCommentReplies(parent.id, { enabled: expanded });
  const loaded = repliesQuery.data?.pages.flatMap((p) => p.data.comments) ?? [];

  // Before expansion → inline preview only. After expansion, once the first
  // page has resolved, the loaded list is the source of truth (it supersedes
  // and de-dupes the preview's head); while the first page is still loading we
  // keep showing the preview so the thread doesn't flash empty.
  const showLoaded = expanded && loaded.length > 0;
  const rows = showLoaded ? dedupeById(loaded) : preview;

  function renderReply(reply: CommentRecord) {
    return (
      <li key={reply.id}>
        <CommentItem
          comment={reply}
          isReply
          isSignedIn={isSignedIn}
          currentUserId={currentUserId}
          onToggleLike={onToggleLike}
          isLikePending={likePendingId === reply.id}
          onReply={onReply}
          onEdit={onEdit}
          onDelete={onDelete}
          isDeletePending={deletePendingId === reply.id}
        />
        {editingId === reply.id ? (
          <div className="mt-2 ml-8" data-testid="comment-edit-composer">
            <CommentComposer
              toolSlug={toolSlug}
              mode="edit"
              editCommentId={reply.id}
              initialValue={reply.bodyMd}
              autoFocus
              onDone={onEditDone}
            />
          </div>
        ) : null}
      </li>
    );
  }

  const hasMorePreview = replyCount > preview.length;

  return (
    <div data-testid={`comment-${parent.id}-replies-block`}>
      {rows.length > 0 ? (
        <ul className="mt-2 space-y-2" data-testid={`comment-${parent.id}-replies`}>
          {rows.map(renderReply)}
        </ul>
      ) : null}

      {/* "View all N replies" disclosure — only when there are more replies
          than the inline preview already shows. */}
      {!expanded && hasMorePreview ? (
        <Button
          variant="ghost"
          size="sm"
          className="mt-1 ml-8 h-7 gap-1.5 text-xs text-primary"
          onClick={() => setExpanded(true)}
          data-testid={`comment-${parent.id}-view-replies`}
        >
          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          {t('replies.view_all', {
            defaultValue: '{count, plural, one {View # reply} other {View all # replies}}',
            count: replyCount,
          })}
        </Button>
      ) : null}

      {/* Loading the first page of replies. */}
      {expanded && repliesQuery.isLoading ? (
        <div
          className="mt-1 ml-8 flex items-center gap-1.5 text-xs text-muted-foreground"
          data-testid={`comment-${parent.id}-replies-loading`}
        >
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          {t('replies.loading', { defaultValue: 'Loading replies…' })}
        </div>
      ) : null}

      {/* Error loading replies. */}
      {expanded && repliesQuery.isError ? (
        <div
          className="mt-1 ml-8 flex items-center gap-2 text-xs text-muted-foreground"
          data-testid={`comment-${parent.id}-replies-error`}
        >
          <span>{t('replies.error', { defaultValue: 'Could not load replies.' })}</span>
          <Button
            variant="outline"
            size="sm"
            className="h-6 text-xs"
            onClick={() => repliesQuery.refetch()}
          >
            {t('replies.retry', { defaultValue: 'Retry' })}
          </Button>
        </div>
      ) : null}

      {/* "Load more replies" for additional keyset pages. */}
      {expanded && repliesQuery.hasNextPage ? (
        <Button
          variant="ghost"
          size="sm"
          className="mt-1 ml-8 h-7 gap-1.5 text-xs text-primary"
          onClick={() => repliesQuery.fetchNextPage()}
          disabled={repliesQuery.isFetchingNextPage}
          data-testid={`comment-${parent.id}-load-more-replies`}
        >
          {repliesQuery.isFetchingNextPage ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {t('replies.load_more', { defaultValue: 'Load more replies' })}
        </Button>
      ) : null}

      {/* Collapse affordance once fully expanded with no further pages. */}
      {expanded && !repliesQuery.hasNextPage && !repliesQuery.isLoading && rows.length > 0 ? (
        <Button
          variant="ghost"
          size="sm"
          className="mt-1 ml-8 h-7 gap-1.5 text-xs text-muted-foreground"
          onClick={() => setExpanded(false)}
          data-testid={`comment-${parent.id}-collapse-replies`}
        >
          <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
          {t('replies.collapse', { defaultValue: 'Hide replies' })}
        </Button>
      ) : null}
    </div>
  );
}
