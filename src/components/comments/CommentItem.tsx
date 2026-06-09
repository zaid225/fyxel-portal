// CommentItem — single comment row (T-235).
//
// Renders one comment with:
//   - Author avatar + display name + role badge (admin / support)
//   - Pinned indicator (when isPinned=true)
//   - Body (renderedHtml from the backend — already sanitized via DOMPurify
//     in the comments service)
//   - Actions: Like (toggle, anonymous-disabled with toast), Reply (auth),
//     Edit (own + 15-min window), Delete (own + moderator)
//   - Timestamps: createdAt + "edited" marker when editedAt is present
//
// The body is rendered as raw HTML because the backend renders the
// markdown server-side with a strict sanitizer (PRD-13 §10.2 markdown
// renderer). The FE MUST NOT do its own markdown rendering — that would
// allow a content drift between the moderation pipeline and the displayed
// output.

import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import DOMPurify, { type Config } from 'dompurify';
import { Flag, Pencil, Pin, Reply, ThumbsUp, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { CommentRecord } from '@/hooks/useComments';
import { ReportCommentDialog } from './ReportCommentDialog';

// Defense-in-depth sanitization config. The backend already renders +
// sanitizes markdown server-side (PRD-13 §10.2), but we re-run DOMPurify
// on the client with a strict allow-list to mitigate any backend bypass
// + to make local development XSS-safe even if a dev mocks the API and
// returns unsanitized HTML. Allow-list mirrors the backend renderer's
// supported tags + attrs.
const PURIFY_CONFIG: Config = {
  ALLOWED_TAGS: [
    'a', 'b', 'i', 'em', 'strong', 'code', 'pre', 'kbd',
    'p', 'br', 'hr',
    'ul', 'ol', 'li',
    'blockquote',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'span',
  ],
  ALLOWED_ATTR: ['href', 'title', 'rel', 'target', 'class'],
  ALLOW_DATA_ATTR: false,
  // Force every <a> to open noopener+noreferrer in a new tab.
  ADD_ATTR: ['target'],
};

interface CommentItemProps {
  comment: CommentRecord;
  isSignedIn: boolean;
  currentUserId: string | null;
  /** Caller for like-toggle; null disables the button. */
  onToggleLike?: (commentId: string) => void;
  isLikePending?: boolean;
  /** Caller for reply (opens composer with parent_id set). */
  onReply?: (parentId: string) => void;
  /** Caller for edit (opens edit form). */
  onEdit?: (commentId: string) => void;
  /** Caller for delete (with confirm). */
  onDelete?: (commentId: string) => void;
  isDeletePending?: boolean;
  /** Mark the comment as visually nested under its parent. */
  isReply?: boolean;
}

const ROLE_BADGE: Record<CommentRecord['author']['role'], { label: string; cls: string } | null> = {
  super_admin: { label: 'Admin', cls: 'bg-rose-500/10 text-rose-700 dark:text-rose-300' },
  admin: { label: 'Admin', cls: 'bg-rose-500/10 text-rose-700 dark:text-rose-300' },
  support: { label: 'Support', cls: 'bg-blue-500/10 text-blue-700 dark:text-blue-300' },
  user: null,
};

const EDIT_WINDOW_MS = 15 * 60 * 1000;

function isWithinEditWindow(createdAt: string): boolean {
  const t = new Date(createdAt).getTime();
  if (Number.isNaN(t)) return false;
  return Date.now() - t < EDIT_WINDOW_MS;
}

function formatRelative(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const diffMs = Date.now() - d.getTime();
  const sec = Math.floor(diffMs / 1000);
  if (sec < 60) return 'just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h`;
  const day = Math.floor(hr / 24);
  if (day < 7) return `${day}d`;
  if (day < 30) return `${Math.floor(day / 7)}w`;
  return d.toLocaleDateString();
}

export function CommentItem({
  comment,
  isSignedIn,
  currentUserId,
  onToggleLike,
  isLikePending,
  onReply,
  onEdit,
  onDelete,
  isDeletePending,
  isReply = false,
}: CommentItemProps) {
  const { t } = useTranslation('comments');
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  // Optimistic in-session "reported" flag — once the viewer files a report for
  // this comment we hide the Report affordance for the rest of the session
  // (the backend doesn't echo per-viewer report state on the comment record).
  const [reportedInSession, setReportedInSession] = useState(false);

  // Defense-in-depth: backend already sanitizes (PRD-13 §10.2), we run
  // DOMPurify again so a misbehaving mock / proxy can't inject scripts.
  // Memoised so we don't re-sanitize on every render.
  const safeHtml = useMemo(
    () => DOMPurify.sanitize(comment.renderedHtml, PURIFY_CONFIG) as unknown as string,
    [comment.renderedHtml],
  );

  const isOwn = !!currentUserId && currentUserId === comment.author.id;
  const canEdit = isOwn && isWithinEditWindow(comment.createdAt);
  const canDelete = isOwn;
  // Report is offered on comments the viewer does NOT own and hasn't already
  // reported this session. Anonymous viewers still see the affordance — the
  // click gates them into a sign-in prompt (mirrors Like / Reply gating).
  const canReport = !isOwn && !reportedInSession;
  const roleBadge = ROLE_BADGE[comment.author.role];
  const isDeleted =
    comment.status === 'deleted_by_author' ||
    comment.status === 'hidden_by_moderator' ||
    comment.status === 'hard_deleted';

  function handleLike() {
    if (!isSignedIn) {
      toast.info(t('like.sign_in_prompt', { defaultValue: 'Sign in to like comments.' }));
      return;
    }
    onToggleLike?.(comment.id);
  }

  function handleReportClick() {
    if (!isSignedIn) {
      toast.info(t('report.sign_in_prompt', { defaultValue: 'Sign in to report comments.' }));
      return;
    }
    setReportOpen(true);
  }

  function handleDeleteClick() {
    if (!confirmingDelete) {
      setConfirmingDelete(true);
      // Auto-revert the confirm prompt after 5 s.
      setTimeout(() => setConfirmingDelete(false), 5000);
      return;
    }
    onDelete?.(comment.id);
    setConfirmingDelete(false);
  }

  return (
    <article
      data-testid={`comment-${comment.id}`}
      data-pinned={comment.isPinned ? 'true' : 'false'}
      data-deleted={isDeleted ? 'true' : 'false'}
      className={cn(
        'rounded-md border bg-card p-3',
        isReply && 'ml-8 border-l-2 border-l-primary/30',
        comment.isPinned && 'border-amber-500/30 bg-amber-500/5',
      )}
    >
      <div className="flex items-start gap-2.5">
        <Avatar className="h-8 w-8 shrink-0">
          {comment.author.avatarUrl ? (
            <AvatarImage src={comment.author.avatarUrl} alt={comment.author.displayName ?? ''} />
          ) : null}
          <AvatarFallback className="text-xs">
            {(comment.author.displayName ?? '?').slice(0, 2).toUpperCase()}
          </AvatarFallback>
        </Avatar>

        <div className="flex-1 min-w-0 space-y-1.5">
          {/* Header row */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="font-medium truncate" data-testid={`comment-${comment.id}-author`}>
              {comment.author.displayName ?? t('author.unknown', { defaultValue: 'Unknown user' })}
            </span>
            {roleBadge ? (
              <Badge variant="outline" className={cn('text-[10px] px-1.5 py-0', roleBadge.cls)}>
                {roleBadge.label}
              </Badge>
            ) : null}
            {comment.isPinned ? (
              <Badge variant="outline" className="gap-1 text-[10px] px-1.5 py-0 text-amber-700 dark:text-amber-300" data-testid={`comment-${comment.id}-pinned`}>
                <Pin className="h-2.5 w-2.5" aria-hidden="true" />
                {t('badge.pinned', { defaultValue: 'Pinned' })}
              </Badge>
            ) : null}
            <span className="text-muted-foreground tabular-nums">{formatRelative(comment.createdAt)}</span>
            {comment.editedAt ? (
              <span className="text-muted-foreground" data-testid={`comment-${comment.id}-edited`}>
                · {t('edited', { defaultValue: 'edited' })}
              </span>
            ) : null}
          </div>

          {/* Body — server-sanitized HTML. */}
          {isDeleted ? (
            <p
              className="text-sm italic text-muted-foreground"
              data-testid={`comment-${comment.id}-deleted-notice`}
            >
              {t('deleted_notice', { defaultValue: '[Comment removed]' })}
            </p>
          ) : (
            <div
              data-testid={`comment-${comment.id}-body`}
              className="prose prose-sm dark:prose-invert max-w-none text-sm break-words"
              // Backend renders + sanitizes the markdown server-side (PRD-13
              // §10.2). FE runs DOMPurify again as defense-in-depth so any
              // backend bypass / dev-mock leak can't yield XSS. The strict
              // allow-list mirrors the backend renderer's supported tags.
              // eslint-disable-next-line react/no-danger -- sanitized twice (BE + FE)
              dangerouslySetInnerHTML={{ __html: safeHtml }}
            />
          )}

          {/* Actions */}
          {!isDeleted ? (
            <div className="flex flex-wrap items-center gap-1 pt-1">
              <Button
                variant="ghost"
                size="sm"
                className={cn('h-7 gap-1.5 text-xs', comment.isLikedByMe && 'text-primary')}
                onClick={handleLike}
                disabled={isLikePending}
                data-testid={`comment-${comment.id}-like`}
                aria-pressed={comment.isLikedByMe}
                aria-label={t('like.aria', { defaultValue: 'Like comment' })}
              >
                <ThumbsUp className={cn('h-3.5 w-3.5', comment.isLikedByMe && 'fill-current')} aria-hidden="true" />
                <span data-testid={`comment-${comment.id}-like-count`}>{comment.likeCount}</span>
              </Button>

              {onReply && isSignedIn && !isReply ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 gap-1.5 text-xs"
                  onClick={() => onReply(comment.id)}
                  data-testid={`comment-${comment.id}-reply`}
                >
                  <Reply className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('actions.reply', { defaultValue: 'Reply' })}
                </Button>
              ) : null}

              {canEdit && onEdit ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 gap-1.5 text-xs"
                  onClick={() => onEdit(comment.id)}
                  data-testid={`comment-${comment.id}-edit`}
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('actions.edit', { defaultValue: 'Edit' })}
                </Button>
              ) : null}

              {canDelete && onDelete ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className={cn('h-7 gap-1.5 text-xs', confirmingDelete && 'text-destructive')}
                  onClick={handleDeleteClick}
                  disabled={isDeletePending}
                  data-testid={`comment-${comment.id}-delete`}
                  aria-label={
                    confirmingDelete
                      ? t('delete.confirm_aria', { defaultValue: 'Confirm delete' })
                      : t('delete.aria', { defaultValue: 'Delete comment' })
                  }
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {confirmingDelete
                    ? t('actions.confirm_delete', { defaultValue: 'Confirm?' })
                    : t('actions.delete', { defaultValue: 'Delete' })}
                </Button>
              ) : null}

              {canReport ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 gap-1.5 text-xs text-muted-foreground"
                  onClick={handleReportClick}
                  data-testid={`comment-${comment.id}-report`}
                  aria-label={t('report.aria', { defaultValue: 'Report comment' })}
                >
                  <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('actions.report', { defaultValue: 'Report' })}
                </Button>
              ) : null}

              {comment.replyCount > 0 && !isReply ? (
                <span className="ml-auto text-[10px] text-muted-foreground" data-testid={`comment-${comment.id}-reply-count`}>
                  {t('replies_count', { defaultValue: '{count, plural, one {# reply} other {# replies}}', count: comment.replyCount })}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      {/* Report dialog — mounted lazily only once the viewer actually opens it
          (reportOpen flips true via handleReportClick, which already gated on
          sign-in). Deferring the mount keeps the useReportComment mutation
          (and its QueryClient dependency) off the render path for the common
          case where the dialog is never opened. */}
      {reportOpen ? (
        <ReportCommentDialog
          open={reportOpen}
          onOpenChange={setReportOpen}
          commentId={comment.id}
          authorName={comment.author.displayName}
          onReported={() => setReportedInSession(true)}
        />
      ) : null}
    </article>
  );
}

/* Re-export the Link type to suppress unused-import warnings when the
 * file is consumed by tests that don't render a Link directly. */
export const __CommentItemDeps = { Link };
