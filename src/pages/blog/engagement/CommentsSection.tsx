// CommentsSection (Track C2) — public blog comments.
//
//   • Keyset infinite list (useBlogComments) with relative timestamps.
//   • Composer: signed-in → textarea + submit; signed-out → prompt with a
//     "Sign in" link + a "Comment as guest" button that opens GuestCommentDialog.
//   • Each comment carries a Report affordance → AlertDialog confirm → report.
//   • Whole surface hides (returns null) when the backend feature-detects as
//     missing (unavailable), so the reader never sees a broken comments block.

import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth as useClerkAuth } from '@clerk/clerk-react';
import { Link } from 'react-router-dom';
import DOMPurify from 'dompurify';
import { ArrowBigDown, ArrowBigUp, Flag, Loader2, Send } from 'lucide-react';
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
  usePostBlogComment,
  useReportBlogComment,
  useVoteComment,
} from './useBlogEngagement';
import { BlogEngagementError, type BlogComment, type CommentSort } from './blog-engagement-api';
import { GuestCommentDialog, GUEST_BODY_MIN, GUEST_BODY_MAX } from './GuestCommentDialog';
import { formatRelativeTime } from './relativeTime';
import { useRealtimeComments } from './useRealtimeComments';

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

  const arrowBase =
    'inline-flex h-6 w-6 items-center justify-center rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

  // Anonymous: arrows route to OUR /login (deep-link preserved), never a modal.
  if (!isSignedIn) {
    return (
      <div className="mt-2 flex items-center gap-1 text-muted-foreground" data-testid="blog-comment-votes">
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
    <div className="mt-2 flex items-center gap-1 text-muted-foreground" data-testid="blog-comment-votes">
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

// ── Comment row ──────────────────────────────────────────────────────────────────

function CommentRow({
  comment,
  locale,
  reported,
  onReport,
  isSignedIn,
  signInHref,
  linkState,
  onVote,
}: {
  comment: BlogComment;
  locale: string;
  reported: boolean;
  onReport: (id: string) => void;
  isSignedIn: boolean;
  signInHref: string;
  linkState: { from: string } | undefined;
  onVote: (id: string, value: -1 | 0 | 1) => void;
}) {
  const { t } = useTranslation('blog-community');
  const author = comment.author;
  const name = author.kind === 'user' ? author.username : author.name;
  const initial = name.slice(0, 1).toUpperCase();
  const safeHtml = useMemo(() => DOMPurify.sanitize(comment.bodyHtml), [comment.bodyHtml]);
  const when = useMemo(() => formatRelativeTime(comment.createdAt, locale), [comment.createdAt, locale]);

  return (
    <li className="flex gap-3 py-4" data-testid="blog-comment">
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
              className="ml-auto inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
        <VoteControl
          comment={comment}
          isSignedIn={isSignedIn}
          signInHref={signInHref}
          linkState={linkState}
          onVote={onVote}
        />
      </div>
    </li>
  );
}

// ── Section ──────────────────────────────────────────────────────────────────────

export function CommentsSection({
  slug,
  totalCount,
  postId,
}: {
  slug: string;
  totalCount?: number;
  /** Post uuid — enables the realtime channel; absent → plain fetch only. */
  postId?: string | null;
}) {
  const { t, i18n } = useTranslation(['blog-community', 'errors']);
  const { isSignedIn } = useClerkAuth();
  // Own /login (never the Clerk modal) WITH the return-to-article deep link, so
  // a commenter who signs in here lands back on this post — parity with the
  // members gate / FollowButton / FollowingFeed auth entry points.
  const { signInHref, linkState } = useAuthLinks();
  const [sort, setSort] = useState<CommentSort>('new');
  const list = useBlogComments(slug, sort);
  // Live comment delivery (fail-soft: no env / channel error → fetch-only).
  useRealtimeComments(slug, postId);
  const report = useReportBlogComment();
  const vote = useVoteComment(slug);

  const [guestOpen, setGuestOpen] = useState(false);
  const [reportingId, setReportingId] = useState<string | null>(null);
  const [reportedIds, setReportedIds] = useState<Set<string>>(() => new Set());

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
            count: Math.max(totalCount ?? 0, list.comments.length),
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
              <Button size="sm" onClick={() => setGuestOpen(true)} data-testid="blog-comment-guest-open">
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
            onClick={() => setSort('best')}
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
            onClick={() => setSort('new')}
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
                <CommentRow
                  key={c.id}
                  comment={c}
                  locale={i18n.language}
                  reported={reportedIds.has(c.id)}
                  onReport={setReportingId}
                  isSignedIn={Boolean(isSignedIn)}
                  signInHref={signInHref}
                  linkState={linkState}
                  onVote={onVote}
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

      {/* Guest composer dialog */}
      <GuestCommentDialog open={guestOpen} onOpenChange={setGuestOpen} slug={slug} />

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
