// /tools/ai/ai-blog-writer/posts — the author's own blog posts ("My posts").
//
// Authenticated route (protected + inside Layout). A publishing workflow map:
// toggle between a card LIST and a month CALENDAR that plots published + scheduled
// posts on the days they go live, so an author can SEE their pipeline at a glance.
//
//   • List — card grid adopting the public feed's language (rounded cover,
//     generated CoverArt, hover-lift) plus management affordances a public card
//     lacks: a status chip (Published / Scheduled / Draft), the scheduled
//     datetime, a "View" link for published posts, and a resume/edit action.
//   • Calendar — a dependency-free month grid (CSS grid + plain Date math):
//     solid accent chips for published posts, outlined chips for scheduled ones,
//     month prev/next, and a compact "Upcoming" list with unschedule shortcuts.
//
// Keyset "Load more". Degrades before the backend ships GET /api/blog/posts: a
// BlogApiUnavailableError renders the empty state (no error wall).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { DayButtonProps } from 'react-day-picker';
import {
  CalendarClock,
  CalendarDays,
  Clock,
  ExternalLink,
  FileText,
  GripVertical,
  LayoutGrid,
  Loader2,
  PenLine,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Skeleton } from '@/components/ui/skeleton';
import { TruncateWithTooltip } from '@/components/blog/TruncateWithTooltip';
import { CoverArt, coverOf } from '@/pages/blog/BlogCards';
import { syncAvatarOnce } from '@/lib/avatar-sync';
import { toast } from 'sonner';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import {
  deleteBlogPost,
  listOwnBlogPosts,
  restoreBlogPost,
  scheduleBlogPost,
  unscheduleBlogPost,
  type BlogOwnPostsPage,
} from './blog-api';
import { isValidBlogSlug, slugifyBlogTitle, type BlogOwnPostProjection } from '@/lib/schemas/blog';
import { useMediaQuery } from '@/hooks/useMediaQuery';

const WRITER_PATH = '/tools/ai/ai-blog-writer';
const PAGE_SIZE = 12;

/** Default local time-of-day a drag-to-schedule assigns (09:00). */
const SCHEDULE_HOUR = 9;

/** Midnight (local) of the given date — for calendar-day comparisons. */
function startOfLocalDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** True only for calendar days strictly AFTER today (drag/pick targets). */
function isFutureDay(d: Date): boolean {
  return startOfLocalDay(d).getTime() > startOfLocalDay(new Date()).getTime();
}

/**
 * The slug a schedule will publish under: a live/prior slug when present, else
 * one derived from the title. Empty when the draft has no usable title yet — the
 * schedule action then prompts the author to add one (the Worker needs a slug).
 */
function deriveScheduleSlug(post: BlogOwnPostProjection): string {
  const existing = post.slug?.trim();
  if (existing) return existing;
  return slugifyBlogTitle(post.title ?? '');
}

type PostState = 'published' | 'scheduled' | 'draft';

/** The lifecycle state a projection is in (drives chips + calendar placement). */
function postState(post: BlogOwnPostProjection): PostState {
  if (post.status === 'published' && post.slug) return 'published';
  if (post.scheduledAt) return 'scheduled';
  return 'draft';
}

/** The date a post occupies on the calendar (null = drafts, which don't plot). */
function calendarDate(post: BlogOwnPostProjection): Date | null {
  const state = postState(post);
  if (state === 'scheduled' && post.scheduledAt) {
    const d = new Date(post.scheduledAt);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (state === 'published') {
    const iso = post.publishedAt ?? post.updatedAt;
    if (!iso) return null;
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

/** Read time: prefer the projection's readMinutes, else derive from wordCount. */
function readMinutes(post: BlogOwnPostProjection): number | null {
  if (typeof post.readMinutes === 'number' && post.readMinutes > 0) return post.readMinutes;
  if (typeof post.wordCount === 'number' && post.wordCount > 0) return Math.max(1, Math.ceil(post.wordCount / 225));
  return null;
}

function StatusChip({ state }: { state: PostState }) {
  const { t } = useTranslation('tools');
  const label =
    state === 'published'
      ? t('blog_writer.myposts_status_published', { defaultValue: 'Published' })
      : state === 'scheduled'
        ? t('blog_writer.myposts_status_scheduled', { defaultValue: 'Scheduled' })
        : t('blog_writer.myposts_status_draft', { defaultValue: 'Draft' });
  return (
    <Badge
      variant={state === 'published' ? 'default' : state === 'scheduled' ? 'outline' : 'secondary'}
      className="shrink-0 gap-1"
      data-testid="blog-myposts-status"
      data-state={state}
    >
      {state === 'scheduled' ? <CalendarClock className="h-3 w-3" aria-hidden="true" /> : null}
      {label}
    </Badge>
  );
}

function PostRow({ post }: { post: BlogOwnPostProjection }) {
  const { t, i18n } = useTranslation('tools');
  const navigate = useNavigate();
  const state = postState(post);
  const published = state === 'published';
  const title = post.title?.trim() || t('blog_writer.myposts_untitled', { defaultValue: 'Untitled draft' });
  const mins = readMinutes(post);
  const updated = post.updatedAt ? new Date(post.updatedAt) : null;
  const updatedLabel =
    updated && !Number.isNaN(updated.getTime())
      ? updated.toLocaleDateString(i18n.language, { year: 'numeric', month: 'short', day: 'numeric' })
      : null;
  const scheduledLabel =
    state === 'scheduled' && post.scheduledAt
      ? new Date(post.scheduledAt).toLocaleString(i18n.language, { dateStyle: 'medium', timeStyle: 'short' })
      : null;

  const resume = () => navigate(`${WRITER_PATH}?post=${encodeURIComponent(post.id)}`);

  // Delete (soft — backend archives; a published URL starts serving 410).
  // shadcn AlertDialog confirm, never a native confirm().
  const queryClient = useQueryClient();
  const del = useMutation({
    mutationFn: () => deleteBlogPost(post.id),
    onSuccess: () => {
      toast.success(t('blog_writer.myposts_deleted', { defaultValue: 'Post deleted.' }));
      // The post leaves Drafts/Published and enters the trash — refresh both the
      // active list and the archived (trash) list so it moves without a reload,
      // matching Restore's dual invalidation.
      void queryClient.invalidateQueries({ queryKey: ['blog', 'posts', 'mine'] });
      void queryClient.invalidateQueries({ queryKey: ['blog', 'posts', 'mine', 'archived'] });
    },
    onError: () =>
      toast.error(
        t('blog_writer.myposts_delete_failed', { defaultValue: "Couldn't delete the post — please try again." }),
      ),
  });

  return (
    <article
      className="group relative flex flex-col overflow-hidden rounded-3xl border bg-card text-card-foreground shadow-sm transition-all duration-300 hover:-translate-y-1 hover:border-primary/40 hover:shadow-lg focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background"
      data-testid="blog-myposts-card"
    >
      <div className="relative aspect-[16/9] w-full [container-type:inline-size]">
        <CoverArt
          seed={post.slug || post.id}
          title={title}
          image={coverOf(post.images)}
          className="absolute inset-0 h-full w-full"
        />
        <div className="absolute left-3 top-3">
          <StatusChip state={state} />
        </div>
        {published && post.slug ? (
          <Button
            asChild
            variant="outline"
            size="sm"
            className="absolute right-3 top-3 h-7 gap-1 border-white/40 bg-background/85 px-2 text-xs backdrop-blur hover:bg-background"
          >
            <Link to={`/blog/${post.slug}`} data-testid="blog-myposts-view">
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              {t('blog_writer.myposts_view', { defaultValue: 'View' })}
            </Link>
          </Button>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col gap-2 p-5">
        <button
          type="button"
          onClick={resume}
          className="rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          data-testid="blog-myposts-resume"
        >
          <TruncateWithTooltip
            as="h2"
            lines={2}
            className="text-base font-semibold leading-snug tracking-tight transition-colors group-hover:text-primary"
            text={title}
          />
        </button>

        {scheduledLabel ? (
          <p
            className="inline-flex items-center gap-1.5 text-xs font-medium text-primary"
            data-testid="blog-myposts-scheduled-at"
          >
            <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
            {t('blog_writer.myposts_scheduled_for', { datetime: scheduledLabel, defaultValue: 'Goes live {datetime}' })}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs text-muted-foreground">
          {updatedLabel ? (
            <span>{t('blog_writer.myposts_updated', { date: updatedLabel, defaultValue: 'Updated {date}' })}</span>
          ) : null}
          {mins ? (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                {t('blog_writer.myposts_read_time', { count: mins, defaultValue: '{count} min read' })}
              </span>
            </>
          ) : null}
          {typeof post.wordCount === 'number' && post.wordCount > 0 ? (
            <>
              <span aria-hidden="true">·</span>
              <span>{t('blog_writer.myposts_words', { count: post.wordCount, defaultValue: '{count} words' })}</span>
            </>
          ) : null}
        </div>

        <div className="mt-auto flex items-center gap-2 pt-2">
          <Button variant="outline" size="sm" className="gap-1.5" onClick={resume} data-testid="blog-myposts-edit">
            <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
            {published
              ? t('blog_writer.myposts_edit', { defaultValue: 'Edit' })
              : t('blog_writer.myposts_resume', { defaultValue: 'Resume editing' })}
          </Button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="ml-auto gap-1.5 text-muted-foreground hover:text-destructive"
                disabled={del.isPending}
                aria-label={t('blog_writer.myposts_delete_aria', { defaultValue: 'Delete this post' })}
                data-testid="blog-myposts-delete"
              >
                {del.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {t('blog_writer.myposts_delete', { defaultValue: 'Delete' })}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {t('blog_writer.myposts_delete_title', { defaultValue: 'Delete this post?' })}
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {published
                    ? t('blog_writer.myposts_delete_body_published', {
                        defaultValue:
                          'The public page stops working immediately and the post moves out of your list. This cannot be undone from here.',
                      })
                    : t('blog_writer.myposts_delete_body_draft', {
                        defaultValue: 'The draft and its sections are removed from your list. This cannot be undone from here.',
                      })}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>
                  {t('blog_writer.myposts_delete_cancel', { defaultValue: 'Keep post' })}
                </AlertDialogCancel>
                <AlertDialogAction
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  onClick={() => del.mutate()}
                  data-testid="blog-myposts-delete-confirm"
                >
                  {t('blog_writer.myposts_delete_confirm', { defaultValue: 'Delete post' })}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>
    </article>
  );
}

// ── Calendar view ──────────────────────────────────────────────────────────────


function DayChip({ post, onOpen }: { post: BlogOwnPostProjection; onOpen: (p: BlogOwnPostProjection) => void }) {
  const { t } = useTranslation('tools');
  const state = postState(post);
  const title = post.title?.trim() || t('blog_writer.myposts_untitled', { defaultValue: 'Untitled draft' });
  return (
    <button
      type="button"
      onClick={() => onOpen(post)}
      title={title}
      className={`block w-full truncate rounded px-1.5 py-0.5 text-left text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
        state === 'published'
          ? 'bg-primary text-primary-foreground hover:bg-primary/90'
          : 'border border-primary/40 text-primary hover:bg-primary/10'
      }`}
      data-testid="blog-calendar-chip"
      data-state={state}
    >
      {title}
    </button>
  );
}

/**
 * A draggable/tappable draft chip in the calendar's "Unscheduled drafts" strip.
 * On a fine pointer it is HTML5-draggable onto a calendar day; everywhere
 * (touch, keyboard, mouse) a click enters "pick a day" mode — so the schedule
 * action is fully operable without drag. ≥40px tall for a comfortable target.
 */
function DraftChip({
  post,
  coarse,
  active,
  disabled,
  onPick,
  onDragStart,
  onDragEnd,
}: {
  post: BlogOwnPostProjection;
  coarse: boolean;
  active: boolean;
  disabled: boolean;
  onPick: (p: BlogOwnPostProjection) => void;
  onDragStart: (p: BlogOwnPostProjection, e: React.DragEvent) => void;
  onDragEnd: () => void;
}) {
  const { t } = useTranslation('tools');
  const title = post.title?.trim() || t('blog_writer.myposts_untitled', { defaultValue: 'Untitled draft' });
  return (
    <button
      type="button"
      draggable={!coarse && !disabled}
      onClick={() => onPick(post)}
      onDragStart={!coarse ? (e) => onDragStart(post, e) : undefined}
      onDragEnd={!coarse ? onDragEnd : undefined}
      disabled={disabled}
      aria-pressed={active}
      title={title}
      aria-label={t('blog_writer.calendar_draft_chip_aria', { title, defaultValue: 'Schedule draft “{title}”' })}
      className={`inline-flex min-h-[40px] max-w-full items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 ${
        active
          ? 'border-primary bg-primary/10 text-foreground'
          : 'bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground'
      } ${coarse ? '' : 'cursor-grab active:cursor-grabbing'}`}
      data-testid="blog-draft-chip"
      data-state={active ? 'picking' : undefined}
    >
      <GripVertical className="h-3.5 w-3.5 shrink-0 opacity-60" aria-hidden="true" />
      <span className="max-w-[11rem] truncate">{title}</span>
    </button>
  );
}

function CalendarView({ posts, capped = false }: { posts: BlogOwnPostProjection[]; capped?: boolean }) {
  const { t, i18n } = useTranslation('tools');
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [viewMonth, setViewMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDay, setSelectedDay] = useState<Date | undefined>(undefined);

  // Touch/pen (no hover drag) → tap-to-pick instead of drag-and-drop.
  const coarse = useMediaQuery('(pointer: coarse)');

  // Drag payload lives in a ref (read synchronously by the day drop handler);
  // `draggingId` mirrors it into state ONLY to drive the droppable-day highlight.
  // The day cell component stays referentially stable so a re-render never
  // remounts it mid-drag (which would cancel the drag).
  const draggingRef = useRef<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  // "Pick a day" mode — the draft awaiting a day tap (touch/keyboard path).
  const [pickPost, setPickPost] = useState<BlogOwnPostProjection | null>(null);

  const unschedule = useMutation({
    mutationFn: (id: string) => unscheduleBlogPost(id),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['blog', 'posts', 'mine'] }),
  });

  // Drag/tap → schedule. Reuses the same scheduleBlogPost mutation PublishPanel
  // calls, and invalidates the same queries so the calendar + lists refresh.
  const scheduleMutation = useMutation({
    mutationFn: (vars: { id: string; slug: string; iso: string; title: string }) =>
      scheduleBlogPost(vars.id, vars.slug, vars.iso),
    onSuccess: (res, vars) => {
      const when = new Date(res.scheduledAt).toLocaleDateString(i18n.language, { dateStyle: 'medium' });
      toast.success(
        t('blog_writer.calendar_scheduled_toast', {
          title: vars.title,
          datetime: when,
          defaultValue: 'Scheduled “{title}” for {datetime}.',
        }),
      );
      void queryClient.invalidateQueries({ queryKey: ['blog', 'posts', 'mine'] });
      void queryClient.invalidateQueries({ queryKey: ['blog', 'posts', 'monthly-quota'] });
    },
    onError: () =>
      toast.error(
        t('blog_writer.calendar_schedule_failed', {
          defaultValue: "Couldn't schedule the post — please try again.",
        }),
      ),
  });

  const drafts = useMemo(() => posts.filter((p) => postState(p) === 'draft'), [posts]);
  const activePick = pickPost !== null || draggingId !== null;

  const beginDrag = (post: BlogOwnPostProjection, e: React.DragEvent) => {
    draggingRef.current = post.id;
    setDraggingId(post.id);
    try {
      e.dataTransfer.setData('text/plain', post.id);
      e.dataTransfer.effectAllowed = 'move';
    } catch {
      // Some environments restrict dataTransfer writes — the ref still carries it.
    }
  };
  const endDrag = () => {
    draggingRef.current = null;
    setDraggingId(null);
  };
  const handlePick = (post: BlogOwnPostProjection) =>
    setPickPost((cur) => (cur?.id === post.id ? null : post));

  // Validate + schedule a draft onto a day. Past/today → reject with a toast;
  // a titleless draft (no derivable slug) → prompt for a title. Default 09:00.
  const attemptSchedule = (post: BlogOwnPostProjection, day: Date) => {
    if (!isFutureDay(day)) {
      toast.error(
        t('blog_writer.calendar_schedule_past', {
          defaultValue: 'You can only schedule posts on a future day.',
        }),
      );
      return;
    }
    const slug = deriveScheduleSlug(post);
    if (!isValidBlogSlug(slug)) {
      toast.error(
        t('blog_writer.calendar_schedule_need_title', {
          defaultValue: 'Add a title to this draft before scheduling it.',
        }),
      );
      return;
    }
    const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), SCHEDULE_HOUR, 0, 0, 0);
    const title = post.title?.trim() || t('blog_writer.myposts_untitled', { defaultValue: 'Untitled draft' });
    scheduleMutation.mutate({ id: post.id, slug, iso: at.toISOString(), title });
  };

  // Reassigned each render so it always sees the latest posts/handlers; the
  // stable day-cell component below reads it through the ref.
  const dropHandlerRef = useRef<(date: Date) => void>(() => {});
  dropHandlerRef.current = (date: Date) => {
    const id = draggingRef.current;
    endDrag();
    if (!id) return;
    const post = posts.find((p) => p.id === id);
    if (post) attemptSchedule(post, date);
  };

  // Tapping a day while in pick mode schedules the picked draft there.
  const handleDayClick = (day: Date) => {
    if (!pickPost) return;
    const target = pickPost;
    setPickPost(null);
    attemptSchedule(target, day);
  };

  // Referentially STABLE day-cell override (empty deps): adds drop handling to
  // each day while forwarding react-day-picker's own button props (selection,
  // aria, the day number). Reads live drag state through refs, so it never
  // remounts on a state change.
  const DayButton = useMemo(() => {
    return function ScheduleDayButton({ day, modifiers, ...buttonProps }: DayButtonProps) {
      void modifiers; // omit from the DOM spread; state comes via refs
      const date = day.date;
      return (
        <button
          {...buttonProps}
          onDragOver={(e) => {
            if (draggingRef.current && isFutureDay(date)) {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
            }
          }}
          onDrop={(e) => {
            e.preventDefault();
            dropHandlerRef.current(date);
          }}
        />
      );
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cancelPick = useCallback(() => setPickPost(null), []);

  const openPost = (post: BlogOwnPostProjection) => {
    if (postState(post) === 'published' && post.slug) navigate(`/blog/${post.slug}`);
    else navigate(`${WRITER_PATH}?post=${encodeURIComponent(post.id)}`);
  };

  // A stable local-day key so a post lands on the day the author SEES it
  // (local time), consistent with the datetime shown elsewhere.
  const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

  // Bucket every loaded post by its local day, and collect the day Dates that
  // carry a published / scheduled post to drive the calendar's modifiers.
  const { byDayKey, publishedDays, scheduledDays } = useMemo(() => {
    const map = new Map<string, BlogOwnPostProjection[]>();
    const published: Date[] = [];
    const scheduled: Date[] = [];
    const seenPub = new Set<string>();
    const seenSch = new Set<string>();
    for (const post of posts) {
      const d = calendarDate(post);
      if (!d) continue;
      const k = dayKey(d);
      const arr = map.get(k);
      if (arr) arr.push(post);
      else map.set(k, [post]);
      const dayDate = new Date(d.getFullYear(), d.getMonth(), d.getDate());
      if (postState(post) === 'scheduled') {
        if (!seenSch.has(k)) { seenSch.add(k); scheduled.push(dayDate); }
      } else if (!seenPub.has(k)) {
        seenPub.add(k);
        published.push(dayDate);
      }
    }
    return { byDayKey: map, publishedDays: published, scheduledDays: scheduled };
  }, [posts]);

  // Upcoming: all scheduled posts (any month), soonest first.
  const upcoming = useMemo(
    () =>
      posts
        .filter((p) => postState(p) === 'scheduled' && p.scheduledAt)
        .sort((a, b) => new Date(a.scheduledAt as string).getTime() - new Date(b.scheduledAt as string).getTime()),
    [posts],
  );

  const selectedPosts = selectedDay ? (byDayKey.get(dayKey(selectedDay)) ?? []) : [];

  return (
    <div className="space-y-6">
      {/* Auto-drain stops at the 10-page (~120-post) runaway guard — tell the
          author the calendar isn't plotting posts beyond that window. */}
      {capped ? (
        <p className="text-center text-sm text-muted-foreground" data-testid="blog-calendar-capped">
          {t('blog_writer.calendar_capped', { defaultValue: 'Calendar shows your most recent 120 posts.' })}
        </p>
      ) : null}

      {/* Unscheduled drafts — drag onto a future day (fine pointer), or tap to
          enter pick-a-day mode (touch/keyboard). Hidden when there are none. */}
      {drafts.length > 0 ? (
        <div className="rounded-3xl border bg-card p-4 sm:p-6" data-testid="blog-drafts-strip">
          <div className="mb-1 flex items-center gap-2">
            <FileText className="h-4 w-4 text-primary" aria-hidden="true" />
            <h2 className="text-sm font-semibold tracking-tight">
              {t('blog_writer.calendar_drafts_heading', { defaultValue: 'Unscheduled drafts' })}
            </h2>
          </div>
          <p className="mb-3 text-xs text-muted-foreground">
            {coarse
              ? t('blog_writer.calendar_tap_hint', {
                  defaultValue: 'Tap a draft, then tap a future day to schedule it.',
                })
              : t('blog_writer.calendar_drag_hint', {
                  defaultValue: 'Drag a draft onto a future day — or tap it, then tap a day — to schedule it.',
                })}
          </p>
          <div className="flex flex-wrap gap-2">
            {drafts.map((post) => (
              <DraftChip
                key={post.id}
                post={post}
                coarse={coarse}
                active={pickPost?.id === post.id}
                disabled={scheduleMutation.isPending}
                onPick={handlePick}
                onDragStart={beginDrag}
                onDragEnd={endDrag}
              />
            ))}
          </div>
        </div>
      ) : null}

      {/* Pick-a-day mode indicator — visible target + a way out. */}
      {pickPost ? (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/40 bg-primary/[0.06] px-4 py-3"
          role="status"
          data-testid="blog-calendar-pick-banner"
        >
          <p className="inline-flex items-center gap-2 text-sm font-medium">
            <CalendarClock className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            {t('blog_writer.calendar_pick_active', {
              title: pickPost.title?.trim() || t('blog_writer.myposts_untitled', { defaultValue: 'Untitled draft' }),
              defaultValue: 'Scheduling “{title}” — pick a future day.',
            })}
          </p>
          <Button
            variant="ghost"
            size="sm"
            className="min-h-[40px] gap-1.5"
            onClick={cancelPick}
            data-testid="blog-calendar-pick-cancel"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            {t('blog_writer.calendar_pick_cancel', { defaultValue: 'Cancel' })}
          </Button>
        </div>
      ) : null}

      <div className="rounded-3xl border bg-card p-4 sm:p-6">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
          {/* Themed shadcn calendar (react-day-picker) — published/scheduled
              days carry a modifier dot; picking a day lists its posts. */}
          <div className="mx-auto lg:mx-0">
            <Calendar
              mode="single"
              month={viewMonth}
              onMonthChange={setViewMonth}
              selected={selectedDay}
              onSelect={setSelectedDay}
              onDayClick={handleDayClick}
              showOutsideDays={false}
              components={{ DayButton }}
              modifiers={{
                published: publishedDays,
                scheduled: scheduledDays,
                // While dragging/picking, mark future days as valid targets.
                ...(activePick ? { schedulable: (d: Date) => isFutureDay(d) } : {}),
              }}
              modifiersClassNames={{
                published:
                  "font-semibold text-primary after:absolute after:bottom-1 after:left-1/2 after:h-1 after:w-1 after:-translate-x-1/2 after:rounded-full after:bg-primary after:content-['']",
                scheduled:
                  "font-semibold after:absolute after:bottom-1 after:left-1/2 after:h-1 after:w-1 after:-translate-x-1/2 after:rounded-full after:border after:border-primary after:content-['']",
                schedulable: 'rounded-md ring-1 ring-inset ring-primary/50',
              }}
              className="rounded-2xl border p-3"
              data-testid="blog-calendar"
            />
          </div>

          {/* Selected-day posts + legend */}
          <div className="min-w-0 flex-1">
            <div className="mb-3 flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-primary" />
                {t('blog_writer.calendar_legend_published', { defaultValue: 'Published' })}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full border border-primary" />
                {t('blog_writer.calendar_legend_scheduled', { defaultValue: 'Scheduled' })}
              </span>
            </div>
            {selectedDay ? (
              <div data-testid="blog-calendar-day-posts">
                <h3 className="text-sm font-semibold tracking-tight">
                  {selectedDay.toLocaleDateString(i18n.language, { dateStyle: 'full' })}
                </h3>
                {selectedPosts.length > 0 ? (
                  <div className="mt-2 space-y-1.5">
                    {selectedPosts.map((post) => (
                      <DayChip key={post.id} post={post} onOpen={openPost} />
                    ))}
                  </div>
                ) : (
                  <p className="mt-2 text-sm text-muted-foreground">
                    {t('blog_writer.calendar_day_empty', { defaultValue: 'No posts on this day.' })}
                  </p>
                )}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                {t('blog_writer.calendar_pick_hint', {
                  defaultValue: 'Pick a day to see its posts. Dotted days have posts.',
                })}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Upcoming scheduled posts + unschedule shortcuts */}
      {upcoming.length > 0 ? (
        <div className="rounded-3xl border bg-card p-4 sm:p-6" data-testid="blog-upcoming">
          <h2 className="flex items-center gap-2 text-sm font-semibold tracking-tight">
            <CalendarClock className="h-4 w-4 text-primary" aria-hidden="true" />
            {t('blog_writer.calendar_upcoming_heading', { defaultValue: 'Upcoming' })}
          </h2>
          <ul className="mt-3 divide-y">
            {upcoming.map((post) => {
              const title = post.title?.trim() || t('blog_writer.myposts_untitled', { defaultValue: 'Untitled draft' });
              const when = new Date(post.scheduledAt as string).toLocaleString(i18n.language, {
                dateStyle: 'medium',
                timeStyle: 'short',
              });
              return (
                <li key={post.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <button
                    type="button"
                    onClick={() => openPost(post)}
                    className="min-w-0 flex-1 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="block truncate text-sm font-medium">{title}</span>
                    <span className="text-xs text-muted-foreground">{when}</span>
                  </button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="gap-1.5"
                    onClick={() => unschedule.mutate(post.id)}
                    disabled={unschedule.isPending}
                    data-testid="blog-upcoming-unschedule"
                  >
                    {unschedule.isPending && unschedule.variables === post.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <X className="h-3.5 w-3.5" />
                    )}
                    {t('blog_writer.unschedule', { defaultValue: 'Cancel schedule' })}
                  </Button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

// ── Deleted (trash) view ────────────────────────────────────────────────────

/**
 * A soft-deleted post card. Shares PostRow's shell for visual continuity, but
 * de-emphasized (dimmed cover, muted title) and stripped of navigation: the
 * public URL is gone (410) so the title is NON-clickable, and the only action
 * is Restore — which returns the post to Drafts. No Edit, no Delete here.
 */
function DeletedPostRow({ post }: { post: BlogOwnPostProjection }) {
  const { t, i18n } = useTranslation('tools');
  const queryClient = useQueryClient();
  const title = post.title?.trim() || t('blog_writer.myposts_untitled', { defaultValue: 'Untitled draft' });
  const mins = readMinutes(post);
  const updated = post.updatedAt ? new Date(post.updatedAt) : null;
  const updatedLabel =
    updated && !Number.isNaN(updated.getTime())
      ? updated.toLocaleDateString(i18n.language, { year: 'numeric', month: 'short', day: 'numeric' })
      : null;

  const restore = useMutation({
    mutationFn: () => restoreBlogPost(post.id),
    onSuccess: () => {
      toast.success(t('blog_writer.myposts_restored', { defaultValue: 'Post restored as a draft.' }));
      // The post leaves the trash and rejoins the drafts list — refresh both so
      // it disappears here and reappears there without a manual reload.
      void queryClient.invalidateQueries({ queryKey: ['blog', 'posts', 'mine'] });
      void queryClient.invalidateQueries({ queryKey: ['blog', 'posts', 'mine', 'archived'] });
    },
    onError: () =>
      toast.error(
        t('blog_writer.myposts_restore_failed', {
          defaultValue: "Couldn't restore the post — please try again.",
        }),
      ),
  });

  return (
    <article
      className="relative flex flex-col overflow-hidden rounded-3xl border bg-card text-card-foreground shadow-sm focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background"
      data-testid="blog-myposts-deleted-card"
    >
      <div className="relative aspect-[16/9] w-full opacity-70 [container-type:inline-size]">
        <CoverArt
          seed={post.slug || post.id}
          title={title}
          image={coverOf(post.images)}
          className="absolute inset-0 h-full w-full"
        />
        <div className="absolute left-3 top-3">
          <Badge variant="secondary" className="shrink-0 gap-1" data-testid="blog-myposts-deleted-badge">
            <Trash2 className="h-3 w-3" aria-hidden="true" />
            {t('blog_writer.myposts_deleted_tab', { defaultValue: 'Deleted' })}
          </Badge>
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-2 p-5">
        {/* Non-navigable title — the public page is gone (410), so it is a plain
            heading, never a link. */}
        <TruncateWithTooltip
          as="h2"
          lines={2}
          className="text-base font-semibold leading-snug tracking-tight text-muted-foreground"
          text={title}
        />

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs text-muted-foreground">
          {updatedLabel ? (
            <span>{t('blog_writer.myposts_updated', { date: updatedLabel, defaultValue: 'Updated {date}' })}</span>
          ) : null}
          {mins ? (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                {t('blog_writer.myposts_read_time', { count: mins, defaultValue: '{count} min read' })}
              </span>
            </>
          ) : null}
          {typeof post.wordCount === 'number' && post.wordCount > 0 ? (
            <>
              <span aria-hidden="true">·</span>
              <span>{t('blog_writer.myposts_words', { count: post.wordCount, defaultValue: '{count} words' })}</span>
            </>
          ) : null}
        </div>

        <div className="mt-auto flex items-center pt-2">
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={() => restore.mutate()}
            disabled={restore.isPending}
            data-testid="blog-myposts-restore"
          >
            {restore.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {t('blog_writer.myposts_restore', { defaultValue: 'Restore' })}
          </Button>
        </div>
      </div>
    </article>
  );
}

/**
 * The trash tab body. Owns its OWN keyset query (`…,'archived'`) so archived
 * posts only load when the tab is opened, and mirrors the page's degrade
 * philosophy: a missing/erroring backend (retry:false) simply shows the empty
 * "Nothing in the trash." state rather than an error wall.
 */
function DeletedView() {
  const { t } = useTranslation('tools');
  const query = useInfiniteQuery<BlogOwnPostsPage, Error>({
    queryKey: ['blog', 'posts', 'mine', 'archived'],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => listOwnBlogPosts(pageParam as string | null, PAGE_SIZE, 'archived'),
    getNextPageParam: (last) => last.nextCursor,
    retry: false,
    staleTime: 30_000,
  });

  const posts = useMemo(() => (query.data ? query.data.pages.flatMap((p) => p.items) : []), [query.data]);

  if (query.isPending) {
    return (
      <div
        className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3"
        data-testid="blog-myposts-deleted-skeleton"
      >
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-72 rounded-3xl" />
        ))}
      </div>
    );
  }

  if (posts.length === 0) {
    return (
      <div
        className="flex flex-col items-center rounded-3xl border border-dashed bg-muted/20 px-6 py-20 text-center"
        data-testid="blog-myposts-deleted-empty"
      >
        <span
          aria-hidden="true"
          className="flex h-12 w-12 items-center justify-center rounded-2xl bg-muted text-muted-foreground ring-1 ring-inset ring-border"
        >
          <Trash2 className="h-6 w-6" />
        </span>
        <p className="mt-4 text-base font-medium">
          {t('blog_writer.myposts_deleted_empty', { defaultValue: 'Nothing in the trash.' })}
        </p>
      </div>
    );
  }

  return (
    <>
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {posts.map((post) => (
          <DeletedPostRow key={post.id} post={post} />
        ))}
      </div>
      {query.hasNextPage ? (
        <div className="mt-8 flex justify-center">
          <Button
            variant="outline"
            className="gap-2"
            onClick={() => void query.fetchNextPage()}
            disabled={query.isFetchingNextPage}
            data-testid="blog-myposts-deleted-load-more"
          >
            {query.isFetchingNextPage ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {query.isFetchingNextPage
              ? t('blog_writer.myposts_loading', { defaultValue: 'Loading…' })
              : t('blog_writer.myposts_load_more', { defaultValue: 'Load more' })}
          </Button>
        </div>
      ) : (
        <p className="mt-8 text-center text-sm text-muted-foreground" data-testid="blog-myposts-deleted-end">
          {t('blog_writer.myposts_end', { defaultValue: "You've reached the end of your posts." })}
        </p>
      )}
    </>
  );
}

// ── Page ─────────────────────────────────────────────────────────────────────

export default function MyBlogPostsPage() {
  const { t } = useTranslation('tools');
  const [view, setView] = useState<'list' | 'calendar' | 'deleted'>('list');

  // Self-healing avatar sync (Clerk Backend API → users.avatar_url): pull the
  // caller's CURRENT Clerk photo so every blog surface (author page, comments)
  // serves it. Shared session-gated helper so bouncing between My Posts and the
  // author page doesn't double-POST (fires once per ~10 min). Fire-and-forget.
  useEffect(() => {
    void syncAvatarOnce();
  }, []);

  const query = useInfiniteQuery<BlogOwnPostsPage, Error>({
    queryKey: ['blog', 'posts', 'mine'],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => listOwnBlogPosts(pageParam as string | null, PAGE_SIZE),
    getNextPageParam: (last) => last.nextCursor,
    retry: false,
    staleTime: 30_000,
  });

  const posts = useMemo(() => (query.data ? query.data.pages.flatMap((p) => p.items) : []), [query.data]);
  const counts = query.data?.pages[0]?.counts ?? { total: 0, published: 0, drafts: 0, monthly: null };

  // Calendar completeness: the month grid plots only LOADED posts, so an
  // author with more pages than they'd clicked through saw an incomplete
  // calendar with no hint. When the Calendar view opens, auto-drain the
  // remaining keyset pages (capped at 10 pages ≈ 120 posts as a runaway guard;
  // beyond that a month-scoped query is the right tool).
  const pageCount = query.data?.pages.length ?? 0;
  useEffect(() => {
    if (view !== 'calendar') return;
    if (!query.hasNextPage || query.isFetchingNextPage) return;
    if (pageCount >= 10) return;
    void query.fetchNextPage();
  }, [view, query, pageCount]);

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {t('blog_writer.myposts_heading', { defaultValue: 'My posts' })}
          </h1>
          {query.isSuccess ? (
            <p className="mt-1 text-sm text-muted-foreground" data-testid="blog-myposts-counts">
              {t('blog_writer.myposts_counts', {
                total: counts.total,
                published: counts.published,
                drafts: counts.drafts,
                defaultValue: '{total} posts · {published} published · {drafts} drafts',
              })}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* List | Calendar | Deleted view toggle */}
          <div
            className="inline-flex rounded-lg border bg-muted/40 p-0.5"
            role="group"
            aria-label={t('blog_writer.myposts_view_label', { defaultValue: 'View' })}
            data-testid="blog-myposts-view-toggle"
          >
            <button
              type="button"
              onClick={() => setView('list')}
              aria-pressed={view === 'list'}
              className={`inline-flex items-center gap-1.5 rounded-[0.4rem] px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                view === 'list' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
              }`}
              data-testid="blog-myposts-view-list"
            >
              <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
              {t('blog_writer.myposts_view_list', { defaultValue: 'List' })}
            </button>
            <button
              type="button"
              onClick={() => setView('calendar')}
              aria-pressed={view === 'calendar'}
              className={`inline-flex items-center gap-1.5 rounded-[0.4rem] px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                view === 'calendar' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
              }`}
              data-testid="blog-myposts-view-calendar"
            >
              <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
              {t('blog_writer.myposts_view_calendar', { defaultValue: 'Calendar' })}
            </button>
            <button
              type="button"
              onClick={() => setView('deleted')}
              aria-pressed={view === 'deleted'}
              className={`inline-flex items-center gap-1.5 rounded-[0.4rem] px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                view === 'deleted' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
              }`}
              data-testid="blog-myposts-view-deleted"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              {t('blog_writer.myposts_deleted_tab', { defaultValue: 'Deleted' })}
            </button>
          </div>
          <Button asChild className="gap-2">
            <Link to={WRITER_PATH} data-testid="blog-myposts-new">
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t('blog_writer.myposts_new', { defaultValue: 'New post' })}
            </Link>
          </Button>
        </div>
      </div>

      {view === 'deleted' ? (
        <DeletedView />
      ) : query.isPending ? (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3" data-testid="blog-myposts-skeleton">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-72 rounded-3xl" />
          ))}
        </div>
      ) : posts.length === 0 ? (
        <div
          className="flex flex-col items-center rounded-3xl border border-dashed bg-muted/20 px-6 py-20 text-center"
          data-testid="blog-myposts-empty"
        >
          <span
            aria-hidden="true"
            className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary ring-1 ring-inset ring-primary/20"
          >
            <FileText className="h-6 w-6" />
          </span>
          <p className="mt-4 text-base font-medium">
            {t('blog_writer.myposts_empty_title', { defaultValue: 'No posts yet' })}
          </p>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            {t('blog_writer.myposts_empty_hint', { defaultValue: 'Write your first post with the AI Blog Writer.' })}
          </p>
          <Button asChild variant="outline" size="sm" className="mt-5 gap-1.5">
            <Link to={WRITER_PATH}>
              <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
              {t('blog_writer.myposts_new', { defaultValue: 'New post' })}
            </Link>
          </Button>
        </div>
      ) : view === 'calendar' ? (
        <CalendarView posts={posts} capped={pageCount >= 10 && query.hasNextPage} />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {posts.map((post) => (
              <PostRow key={post.id} post={post} />
            ))}
          </div>
          {query.hasNextPage ? (
            <div className="mt-8 flex justify-center">
              <Button
                variant="outline"
                className="gap-2"
                onClick={() => void query.fetchNextPage()}
                disabled={query.isFetchingNextPage}
                data-testid="blog-myposts-load-more"
              >
                {query.isFetchingNextPage ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {query.isFetchingNextPage
                  ? t('blog_writer.myposts_loading', { defaultValue: 'Loading…' })
                  : t('blog_writer.myposts_load_more', { defaultValue: 'Load more' })}
              </Button>
            </div>
          ) : (
            <p className="mt-8 text-center text-sm text-muted-foreground" data-testid="blog-myposts-end">
              {t('blog_writer.myposts_end', { defaultValue: "You've reached the end of your posts." })}
            </p>
          )}
        </>
      )}
    </div>
  );
}
