// CommentsSection (Track C2) — public blog comments with one-level reply threads.
//
//   • Keyset infinite list (useBlogComments) with relative timestamps.
//   • Each top-level comment inlines its first ≤3 replies; "Show N more replies"
//     lazily expands the rest (useCommentReplies) with its own keyset load-more.
//   • Composer: signed-in → textarea + submit; signed-out → prompt with a
//     "Sign in" link + a "Comment as guest" button that opens GuestCommentDialog.
//   • Reply (top-level rows only): signed-in → inline mini-composer; anonymous →
//     the same guest dialog with the parentId wired through.
//   • Each comment carries a Report affordance → AlertDialog confirm → report.
//   • Whole surface hides (returns null) when the backend feature-detects as
//     missing (unavailable), so the reader never sees a broken comments block.

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth as useClerkAuth } from '@clerk/clerk-react';
import { Link } from 'react-router-dom';
import DOMPurify from 'dompurify';
import { ArrowBigDown, ArrowBigUp, ChevronDown, ChevronUp, Flag, Loader2, Reply, Send } from 'lucide-react';
import { toast } from 'sonner';

import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { identityColor } from '@/lib/avatar-color';
import { useAuthLinks } from '@/hooks/useAuthLinks';
import {
  useBlogComments,
  useCommentReplies,
  usePostBlogComment,
  useReportBlogComment,
  useVoteComment,
} from './useBlogEngagement';
import { BlogEngagementError, type BlogComment, type CommentSort } from './blog-engagement-api';
import { GuestCommentDialog, GUEST_BODY_MIN, GUEST_BODY_MAX } from './GuestCommentDialog';
import { formatRelativeTime } from './relativeTime';
import { useRealtimeComments } from './useRealtimeComments';

/** localStorage key for the reader's persisted Best/Newest comment sort. */
const COMMENT_SORT_KEY = 'fyxel.blog.commentSort';

// ── Signed-in composer ──────────────────────────────────────────────────────────

function AuthedComposer({ slug }: { slug: string }) {
  const { t } = useTranslation(['blog-community', 'errors']);
  const [value, setValue] = useState('');
  const post = usePostBlogComment(slug);

  const trimmed = value.trim();
  const tooShort = trimmed.length > 0 && trimmed.length < GUEST_BODY_MIN;
  const canSubmit = trimmed.length >= GUEST_BODY_MIN && trimmed.length <= GUEST_BODY_MAX && !post.isPending;

  function submit() {
    if (!canSubmit) return;
    post.mutate(
      { body: trimmed },
      {
        onSuccess: () => {
          toast.success(t('blog-community:comments.composer.success', { defaultValue: 'Comment posted.' }));
          setValue('');
        },
        onError: (err) => {
          const code = err instanceof BlogEngagementError ? err.code : 'UNKNOWN';
          toast.error(
            t(`errors:${code}`, {
              defaultValue: t('blog-community:comments.composer.error', {
                defaultValue: "Couldn't post your comment — please try again.",
              }),
            }),
          );
        },
      },
    );
  }

  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      data-testid="blog-comment-composer"
    >
      <Textarea
        value={value}
        onChange={(e) => setValue(e.target.value)}
        rows={3}
        maxLength={GUEST_BODY_MAX}
        placeholder={t('blog-community:comments.composer.placeholder', { defaultValue: 'Share your thoughts…' })}
        aria-label={t('blog-community:comments.composer.placeholder', { defaultValue: 'Share your thoughts…' })}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault();
            submit();
          }
        }}
        data-testid="blog-comment-input"
      />
      <div className="flex items-center justify-between gap-2">
        <span className={cn('text-xs tabular-nums', tooShort ? 'text-destructive' : 'text-muted-foreground')}>
          {tooShort
            ? t('blog-community:comments.composer.too_short', {
                min: GUEST_BODY_MIN,
                defaultValue: 'Write at least {min} characters.',
              })
            : `${trimmed.length} / ${GUEST_BODY_MAX}`}
        </span>
        <Button type="submit" size="sm" disabled={!canSubmit} className="gap-1.5" data-testid="blog-comment-submit">
          {post.isPending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {post.isPending
            ? t('blog-community:comments.composer.submitting', { defaultValue: 'Posting…' })
            : t('blog-community:comments.composer.submit', { defaultValue: 'Post comment' })}
        </Button>
      </div>
    </form>
  );
}

// ── Inline reply composer (signed-in) ────────────────────────────────────────────

function ReplyComposer({
  slug,
  parentId,
  composerId,
  onDone,
}: {
  slug: string;
  parentId: string;
  composerId: string;
  onDone: () => void;
}) {
  const { t } = useTranslation(['blog-community', 'errors']);
  const [value, setValue] = useState('');
  const post = usePostBlogComment(slug);

  const trimmed = value.trim();
  const tooShort = trimmed.length > 0 && trimmed.length < GUEST_BODY_MIN;
  const canSubmit = trimmed.length >= GUEST_BODY_MIN && trimmed.length <= GUEST_BODY_MAX && !post.isPending;
  const placeholder = t('blog-community:comments.reply.placeholder', { defaultValue: 'Write a reply…' });

  function submit() {
    if (!canSubmit) return;
    post.mutate(
      { body: trimmed, parentId },
      {
        onSuccess: () => {
          toast.success(t('blog-community:comments.composer.success', { defaultValue: 'Comment posted.' }));
          setValue('');
          onDone();
        },
        onError: (err) => {
          const code = err instanceof BlogEngagementError ? err.code : 'UNKNOWN';
          toast.error(
            t(`errors:${code}`, {
              defaultValue: t('blog-community:comments.reply.error', {
                defaultValue: "Couldn't post your reply — please try again.",
              }),
            }),
          );
        },
      },
    );
  }

  return (
    <form
      id={composerId}
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      data-testid="blog-reply-composer"
    >
      <Textarea
        value={value}
        onChange={(e) => setValue(e.target.value)}
        rows={2}
        maxLength={GUEST_BODY_MAX}
        placeholder={placeholder}
        aria-label={placeholder}
        autoFocus
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            onDone();
          }
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault();
            submit();
          }
        }}
        data-testid="blog-reply-input"
      />
      <div className="flex items-center justify-between gap-2">
        <span className={cn('text-xs tabular-nums', tooShort ? 'text-destructive' : 'text-muted-foreground')}>
          {tooShort
            ? t('blog-community:comments.composer.too_short', {
                min: GUEST_BODY_MIN,
                defaultValue: 'Write at least {min} characters.',
              })
            : `${trimmed.length} / ${GUEST_BODY_MAX}`}
        </span>
        <div className="flex items-center gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onDone} disabled={post.isPending}>
            {t('blog-community:comments.reply.cancel', { defaultValue: 'Cancel' })}
          </Button>
          <Button type="submit" size="sm" disabled={!canSubmit} className="gap-1.5" data-testid="blog-reply-submit">
            {post.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {post.isPending
              ? t('blog-community:comments.composer.submitting', { defaultValue: 'Posting…' })
              : t('blog-community:comments.reply.post', { defaultValue: 'Post reply' })}
          </Button>
        </div>
      </div>
    </form>
  );
}

// ── Vote control ─────────────────────────────────────────────────────────────────

function VoteControl({
  comment,
  isSignedIn,
  signInHref,
  linkState,
  onVote,
}: {
  comment: BlogComment;
  isSignedIn: boolean;
  signInHref: string;
  linkState: { from: string } | undefined;
  onVote: (id: string, value: -1 | 0 | 1) => void;
}) {
  const { t } = useTranslation('blog-community');
  const score = comment.upvotes - comment.downvotes;
  const upActive = comment.myVote === 1;
  const downActive = comment.myVote === -1;

  const upAria = t('comments.vote.up_aria', { defaultValue: 'Upvote this comment' });
  const downAria = t('comments.vote.down_aria', { defaultValue: 'Downvote this comment' });
  const signInAria = t('comments.vote.signin', { defaultValue: 'Sign in to vote' });

  // h-6 visual box, but a centered, layout-neutral 40x40 ::before overlay makes
  // the tap target meet WCAG 2.5.8 without changing the icon's visible size.
  const arrowBase =
    "relative inline-flex h-6 w-6 items-center justify-center rounded transition-colors before:absolute before:left-1/2 before:top-1/2 before:h-10 before:w-10 before:-translate-x-1/2 before:-translate-y-1/2 before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  // Anonymous: arrows route to OUR /login (deep-link preserved), never a modal.
  if (!isSignedIn) {
    return (
      <div className="flex items-center gap-1 text-muted-foreground" data-testid="blog-comment-votes">
        <Link
          to={signInHref}
          state={linkState}
          aria-label={signInAria}
          className={cn(arrowBase, 'hover:text-primary')}
          data-testid="blog-comment-vote-up"
        >
          <ArrowBigUp className="h-4 w-4" aria-hidden="true" />
        </Link>
        <span className="min-w-[1.5rem] text-center text-xs font-semibold tabular-nums" data-testid="blog-comment-score">
          {score}
        </span>
        <Link
          to={signInHref}
          state={linkState}
          aria-label={signInAria}
          className={cn(arrowBase, 'hover:text-destructive')}
          data-testid="blog-comment-vote-down"
        >
          <ArrowBigDown className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1 text-muted-foreground" data-testid="blog-comment-votes">
      <button
        type="button"
        onClick={() => onVote(comment.id, upActive ? 0 : 1)}
        aria-label={upAria}
        aria-pressed={upActive}
        className={cn(arrowBase, upActive ? 'text-primary' : 'hover:text-primary')}
        data-testid="blog-comment-vote-up"
      >
        <ArrowBigUp className={cn('h-4 w-4', upActive && 'fill-current')} aria-hidden="true" />
      </button>
      <span
        className={cn(
          'min-w-[1.5rem] text-center text-xs font-semibold tabular-nums',
          upActive && 'text-primary',
          downActive && 'text-destructive',
        )}
        data-testid="blog-comment-score"
      >
        {score}
      </span>
      <button
        type="button"
        onClick={() => onVote(comment.id, downActive ? 0 : -1)}
        aria-label={downAria}
        aria-pressed={downActive}
        className={cn(arrowBase, downActive ? 'text-destructive' : 'hover:text-destructive')}
        data-testid="blog-comment-vote-down"
      >
        <ArrowBigDown className={cn('h-4 w-4', downActive && 'fill-current')} aria-hidden="true" />
      </button>
    </div>
  );
}

// ── Comment row (shared by top-level comments AND replies) ────────────────────────

function CommentRow({
  comment,
  locale,
  reported,
  onReport,
  isSignedIn,
  signInHref,
  linkState,
  onVote,
  actions,
}: {
  comment: BlogComment;
  locale: string;
  reported: boolean;
  onReport: (id: string) => void;
  isSignedIn: boolean;
  signInHref: string;
  linkState: { from: string } | undefined;
  onVote: (id: string, value: -1 | 0 | 1) => void;
  /** Extra action(s) beside the vote control — the Reply button on top-level rows. */
  actions?: ReactNode;
}) {
  const { t } = useTranslation('blog-community');
  const author = comment.author;
  const name = author.kind === 'user' ? author.username : author.name;
  const initial = name.slice(0, 1).toUpperCase();
  const safeHtml = useMemo(() => DOMPurify.sanitize(comment.bodyHtml), [comment.bodyHtml]);
  const when = useMemo(() => formatRelativeTime(comment.createdAt, locale), [comment.createdAt, locale]);

  return (
    <div className="flex gap-3">
      {author.kind === 'user' && author.avatarUrl ? (
        <img src={author.avatarUrl} alt="" width={36} height={36} loading="lazy" className="h-9 w-9 rounded-full object-cover" />
      ) : (
        <span
          aria-hidden="true"
          style={identityColor(name)}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white"
        >
          {initial}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-sm font-semibold">{name}</span>
          {author.kind === 'guest' ? (
            <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
              {t('comments.guest_badge', { defaultValue: 'Guest' })}
            </span>
          ) : null}
          {when ? <time dateTime={comment.createdAt} className="text-xs text-muted-foreground">{when}</time> : null}
          {reported ? null : (
            <button
              type="button"
              onClick={() => onReport(comment.id)}
              className="relative ml-auto inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors before:absolute before:left-1/2 before:top-1/2 before:h-10 before:w-10 before:-translate-x-1/2 before:-translate-y-1/2 before:content-[''] hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label={t('comments.report.button_aria', { defaultValue: 'Report this comment' })}
              data-testid="blog-comment-report"
            >
              <Flag className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
        <div
          className="prose prose-sm mt-1 max-w-none break-words dark:prose-invert"
          // Sanitized with DOMPurify above (defense-in-depth over server render).
          dangerouslySetInnerHTML={{ __html: safeHtml }}
        />
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
          <VoteControl
            comment={comment}
            isSignedIn={isSignedIn}
            signInHref={signInHref}
            linkState={linkState}
            onVote={onVote}
          />
          {actions}
        </div>
      </div>
    </div>
  );
}

// ── Top-level comment (row + reply affordances + reply thread) ────────────────────

function TopLevelComment({
  comment,
  slug,
  locale,
  reportedIds,
  onReport,
  isSignedIn,
  signInHref,
  linkState,
  onVote,
  onGuestReply,
}: {
  comment: BlogComment;
  slug: string;
  locale: string;
  reportedIds: Set<string>;
  onReport: (id: string) => void;
  isSignedIn: boolean;
  signInHref: string;
  linkState: { from: string } | undefined;
  onVote: (id: string, value: -1 | 0 | 1) => void;
  onGuestReply: (parentId: string) => void;
}) {
  const { t } = useTranslation('blog-community');
  const [replyOpen, setReplyOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const repliesQuery = useCommentReplies(slug, comment.id, expanded);

  const composerId = `blog-reply-composer-${comment.id}`;
  const threadId = `blog-reply-thread-${comment.id}`;

  // Inline replies (≤3 from the list endpoint) merged with any expanded pages,
  // deduped by id, oldest-first order preserved. The expanded ASC page starts
  // with those same inline replies, so dedupe keeps a single clean sequence.
  const mergedReplies = useMemo(() => {
    const seen = new Set<string>();
    const out: BlogComment[] = [];
    const push = (r: BlogComment) => {
      if (!seen.has(r.id)) {
        seen.add(r.id);
        out.push(r);
      }
    };
    comment.replies.forEach(push);
    if (expanded) repliesQuery.replies.forEach(push);
    return out;
  }, [comment.replies, expanded, repliesQuery.replies]);

  const isLoadingReplies = expanded && (repliesQuery.isPending || repliesQuery.isFetchingNextPage);
  // Before expansion: more exist when the total exceeds the inlined ≤3. After:
  // driven by the keyset cursor (kept visible while a page is in flight).
  const canShowMore = expanded
    ? repliesQuery.hasNextPage || isLoadingReplies
    : comment.replyCount > comment.replies.length;
  const hiddenCount = Math.max(1, comment.replyCount - mergedReplies.length);
  const hasThread = mergedReplies.length > 0 || canShowMore || (expanded && repliesQuery.isError);

  const onReplyClick = () => {
    if (isSignedIn) setReplyOpen((v) => !v);
    else onGuestReply(comment.id);
  };

  const onShowMore = () => {
    if (!expanded) setExpanded(true);
    else if (repliesQuery.hasNextPage) repliesQuery.fetchNextPage();
  };

  return (
    <li className="py-4" data-testid="blog-comment">
      <CommentRow
        comment={comment}
        locale={locale}
        reported={reportedIds.has(comment.id)}
        onReport={onReport}
        isSignedIn={isSignedIn}
        signInHref={signInHref}
        linkState={linkState}
        onVote={onVote}
        actions={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            // h-7 visual, but a layout-neutral ::before extends the tap target to
            // ~40px tall (WCAG 2.5.8); inset-x-0 keeps it from overlapping the
            // vote control beside it.
            className="relative h-7 gap-1.5 px-2 text-xs text-muted-foreground before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-['']"
            onClick={onReplyClick}
            aria-expanded={isSignedIn ? replyOpen : undefined}
            aria-controls={isSignedIn && replyOpen ? composerId : undefined}
            data-testid="blog-comment-reply"
          >
            <Reply className="h-3.5 w-3.5" aria-hidden="true" />
            {t('comments.reply.cta', { defaultValue: 'Reply' })}
          </Button>
        }
      />

      {/* Signed-in inline reply composer (anonymous uses the guest dialog). */}
      {isSignedIn && replyOpen ? (
        <div className="ml-8 mt-3 sm:ml-12">
          <ReplyComposer slug={slug} parentId={comment.id} composerId={composerId} onDone={() => setReplyOpen(false)} />
        </div>
      ) : null}

      {/* Reply thread — indented with a left border. */}
      {hasThread ? (
        <div className="ml-8 mt-3 border-l border-border pl-4 sm:ml-12" id={threadId} data-testid="blog-comment-replies">
          {mergedReplies.length > 0 ? (
            <ul className="divide-y divide-border/60">
              {mergedReplies.map((reply) => (
                <li key={reply.id} className="py-3 first:pt-0" data-testid="blog-comment-reply">
                  <CommentRow
                    comment={reply}
                    locale={locale}
                    reported={reportedIds.has(reply.id)}
                    onReport={onReport}
                    isSignedIn={isSignedIn}
                    signInHref={signInHref}
                    linkState={linkState}
                    onVote={onVote}
                  />
                </li>
              ))}
            </ul>
          ) : null}

          {expanded && repliesQuery.isError ? (
            <div className="flex items-center gap-2 py-2 text-xs text-muted-foreground">
              <span>{t('comments.error', { defaultValue: "Couldn't load comments right now." })}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 px-2 text-xs"
                onClick={() => repliesQuery.refetch()}
              >
                {t('comments.retry', { defaultValue: 'Try again' })}
              </Button>
            </div>
          ) : null}

          {canShowMore || expanded ? (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {canShowMore ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 gap-1.5 px-2 text-xs"
                  onClick={onShowMore}
                  disabled={isLoadingReplies}
                  aria-expanded={expanded}
                  aria-controls={threadId}
                  data-testid="blog-comment-replies-more"
                >
                  {isLoadingReplies ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {t('comments.reply.show_more', {
                    count: hiddenCount,
                    defaultValue: '{count, plural, one {Show # more reply} other {Show # more replies}}',
                  })}
                </Button>
              ) : null}
              {expanded ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 gap-1.5 px-2 text-xs"
                  onClick={() => setExpanded(false)}
                  data-testid="blog-comment-replies-hide"
                >
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('comments.reply.hide', { defaultValue: 'Hide replies' })}
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

// ── Section ──────────────────────────────────────────────────────────────────────

export function CommentsSection({
  slug,
  totalCount,
  postId,
  onCommentCountChange,
}: {
  slug: string;
  totalCount?: number;
  /** Post uuid — enables the realtime channel; absent → plain fetch only. */
  postId?: string | null;
  /** Bubbles the reconciled headerCount up (e.g. to the page's floating pill). */
  onCommentCountChange?: (count: number) => void;
}) {
  const { t, i18n } = useTranslation(['blog-community', 'errors']);
  const { isSignedIn } = useClerkAuth();
  // Own /login (never the Clerk modal) WITH the return-to-article deep link, so
  // a commenter who signs in here lands back on this post — parity with the
  // members gate / FollowButton / FollowingFeed auth entry points.
  const { signInHref, linkState } = useAuthLinks();
  // Persist the reader's Best/Newest choice across posts + sessions (guarded for
  // SSR/jsdom). Read once on mount; each switch writes it back.
  const [sort, setSort] = useState<CommentSort>(() => {
    if (typeof window === 'undefined') return 'new';
    try {
      const saved = window.localStorage.getItem(COMMENT_SORT_KEY);
      return saved === 'best' || saved === 'new' ? saved : 'new';
    } catch {
      return 'new';
    }
  });
  const changeSort = (next: CommentSort) => {
    setSort(next);
    try {
      if (typeof window !== 'undefined') window.localStorage.setItem(COMMENT_SORT_KEY, next);
    } catch {
      // Storage unavailable (private mode) — the in-memory choice still applies.
    }
  };
  const list = useBlogComments(slug, sort);
  // Live comment delivery (fail-soft: no env / channel error → fetch-only).
  useRealtimeComments(slug, postId);
  const report = useReportBlogComment();
  const vote = useVoteComment(slug);

  // Guest composer dialog: `parentId === null` → top-level comment; a comment id
  // → a reply threaded under it. One dialog serves both entry points.
  const [guest, setGuest] = useState<{ open: boolean; parentId: string | null }>({ open: false, parentId: null });
  const [reportingId, setReportingId] = useState<string | null>(null);
  const [reportedIds, setReportedIds] = useState<Set<string>>(() => new Set());

  // Header count — never regress below the loaded reality. The server's
  // `totalCount` snapshot omits replies (and lags a just-posted comment), so
  // take the max of it and the loaded top-level rows PLUS their reply counts, so
  // threads are counted and a fresh reply/comment can only push the number up.
  const loadedCount = useMemo(
    () => list.comments.reduce((sum, c) => sum + 1 + Math.max(0, c.replyCount), 0),
    [list.comments],
  );
  const headerCount = Math.max(totalCount ?? 0, loadedCount);

  // Lift the reconciled total to any interested parent (the page's floating
  // pill), so it reflects a just-posted comment without re-reading the cached
  // post payload — mirrors ReactionsBar.onCountsChange.
  useEffect(() => {
    onCommentCountChange?.(headerCount);
  }, [headerCount, onCommentCountChange]);

  // Feature-detect: the whole surface hides when the backend isn't deployed.
  if (list.unavailable) return null;

  const onVote = (commentId: string, value: -1 | 0 | 1) => {
    vote.mutate(
      { commentId, value },
      {
        onError: (err) => {
          const code = err instanceof BlogEngagementError ? err.code : 'UNKNOWN';
          toast.error(
            t(`errors:${code}`, {
              defaultValue: t('blog-community:comments.vote.error', {
                defaultValue: "Couldn't save your vote — please try again.",
              }),
            }),
          );
        },
      },
    );
  };

  const confirmReport = () => {
    const id = reportingId;
    if (!id) return;
    report.mutate(
      { commentId: id },
      {
        onSuccess: () => {
          setReportedIds((prev) => new Set(prev).add(id));
          toast.success(t('blog-community:comments.report.success', {
            defaultValue: 'Thanks — our team will review this comment.',
          }));
        },
        onError: (err) => {
          const code = err instanceof BlogEngagementError ? err.code : 'UNKNOWN';
          toast.error(
            t(`errors:${code}`, {
              defaultValue: t('blog-community:comments.report.error', {
                defaultValue: "Couldn't send your report — please try again.",
              }),
            }),
          );
        },
        onSettled: () => setReportingId(null),
      },
    );
  };

  return (
    <section className="mx-auto mt-14 w-full max-w-[68ch] px-4" aria-labelledby="blog-comments-heading" data-testid="blog-comments-section">
      <h2 id="blog-comments-heading" className="text-lg font-semibold tracking-tight">
        {t('blog-community:comments.heading', { defaultValue: 'Comments' })}
        <span className="ml-2 text-sm font-normal text-muted-foreground">
          {t('blog-community:comments.count', {
            count: headerCount,
            defaultValue: '{count, plural, =0 {No comments yet} one {# comment} other {# comments}}',
          })}
        </span>
      </h2>

      {/* Composer */}
      <div className="mt-4">
        {isSignedIn ? (
          <AuthedComposer slug={slug} />
        ) : (
          <div
            className="flex flex-wrap items-center gap-3 rounded-md border border-dashed px-4 py-3 text-sm text-muted-foreground"
            data-testid="blog-comment-guest-prompt"
          >
            <span>
              {t('blog-community:comments.composer.guest_prompt', {
                defaultValue: 'Join the conversation — sign in, or comment as a guest.',
              })}
            </span>
            <span className="ml-auto flex items-center gap-2">
              <Button asChild variant="ghost" size="sm">
                <Link to={signInHref} state={linkState}>
                  {t('blog-community:comments.composer.sign_in', { defaultValue: 'Sign in' })}
                </Link>
              </Button>
              <Button size="sm" onClick={() => setGuest({ open: true, parentId: null })} data-testid="blog-comment-guest-open">
                {t('blog-community:comments.composer.comment_as_guest', { defaultValue: 'Comment as guest' })}
              </Button>
            </span>
          </div>
        )}
      </div>

      {/* Sort toggle — reset to page 1 on switch (sort-specific cursors). */}
      <div className="mt-4 flex items-center justify-end">
        <div
          className="inline-flex rounded-md border p-0.5"
          role="group"
          aria-label={t('blog-community:comments.sort.label', { defaultValue: 'Sort comments' })}
          data-testid="blog-comments-sort"
        >
          <Button
            type="button"
            size="sm"
            variant={sort === 'best' ? 'secondary' : 'ghost'}
            className="h-7 px-3 text-xs"
            aria-pressed={sort === 'best'}
            onClick={() => changeSort('best')}
            data-testid="blog-comments-sort-best"
          >
            {t('blog-community:comments.sort.best', { defaultValue: 'Best' })}
          </Button>
          <Button
            type="button"
            size="sm"
            variant={sort === 'new' ? 'secondary' : 'ghost'}
            className="h-7 px-3 text-xs"
            aria-pressed={sort === 'new'}
            onClick={() => changeSort('new')}
            data-testid="blog-comments-sort-newest"
          >
            {t('blog-community:comments.sort.newest', { defaultValue: 'Newest' })}
          </Button>
        </div>
      </div>

      {/* List */}
      <div className="mt-2">
        {list.isPending ? (
          <div className="space-y-4 py-4" data-testid="blog-comments-loading">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex gap-3">
                <Skeleton className="h-9 w-9 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3 w-1/3" />
                  <Skeleton className="h-3 w-full" />
                  <Skeleton className="h-3 w-4/5" />
                </div>
              </div>
            ))}
          </div>
        ) : list.isError ? (
          <div className="py-8 text-center">
            <p className="text-sm text-muted-foreground">
              {t('blog-community:comments.error', { defaultValue: "Couldn't load comments right now." })}
            </p>
            <Button variant="outline" size="sm" className="mt-3" onClick={list.refetch}>
              {t('blog-community:comments.retry', { defaultValue: 'Try again' })}
            </Button>
          </div>
        ) : list.comments.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground" data-testid="blog-comments-empty">
            {t('blog-community:comments.empty', {
              defaultValue: 'No comments yet — be the first to share your thoughts.',
            })}
          </p>
        ) : (
          <>
            <ul className="divide-y divide-border">
              {list.comments.map((c) => (
                <TopLevelComment
                  key={c.id}
                  comment={c}
                  slug={slug}
                  locale={i18n.language}
                  reportedIds={reportedIds}
                  onReport={setReportingId}
                  isSignedIn={Boolean(isSignedIn)}
                  signInHref={signInHref}
                  linkState={linkState}
                  onVote={onVote}
                  onGuestReply={(parentId) => setGuest({ open: true, parentId })}
                />
              ))}
            </ul>
            {list.hasNextPage ? (
              <div className="mt-4 flex justify-center">
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-2"
                  onClick={list.fetchNextPage}
                  disabled={list.isFetchingNextPage}
                  data-testid="blog-comments-load-more"
                >
                  {list.isFetchingNextPage ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  {list.isFetchingNextPage
                    ? t('blog-community:comments.loading', { defaultValue: 'Loading…' })
                    : t('blog-community:comments.load_more', { defaultValue: 'Load more comments' })}
                </Button>
              </div>
            ) : null}
          </>
        )}
      </div>

      {/* Guest composer dialog (serves both top-level + reply via parentId) */}
      <GuestCommentDialog
        open={guest.open}
        parentId={guest.parentId}
        onOpenChange={(o) => setGuest((s) => ({ ...s, open: o }))}
        slug={slug}
      />

      {/* Report confirm */}
      <AlertDialog open={reportingId !== null} onOpenChange={(o) => (!o ? setReportingId(null) : undefined)}>
        <AlertDialogContent data-testid="blog-comment-report-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('blog-community:comments.report.title', { defaultValue: 'Report this comment?' })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('blog-community:comments.report.body', {
                defaultValue:
                  'Our team will review this comment against our community guidelines. Report only content that is spam, abusive, or off-topic.',
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={report.isPending}>
              {t('blog-community:comments.report.cancel', { defaultValue: 'Cancel' })}
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                confirmReport();
              }}
              disabled={report.isPending}
              data-testid="blog-comment-report-confirm"
            >
              {report.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              {t('blog-community:comments.report.action', { defaultValue: 'Report comment' })}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
