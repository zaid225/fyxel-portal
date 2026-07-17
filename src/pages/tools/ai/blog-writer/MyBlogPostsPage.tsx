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

import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  CalendarClock,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  FileText,
  LayoutGrid,
  Loader2,
  PenLine,
  Plus,
  X,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { TruncateWithTooltip } from '@/components/blog/TruncateWithTooltip';
import { CoverArt } from '@/pages/blog/BlogCards';
import { listOwnBlogPosts, unscheduleBlogPost, type BlogOwnPostsPage } from './blog-api';
import type { BlogOwnPostProjection } from '@/lib/schemas/blog';

const WRITER_PATH = '/tools/ai/ai-blog-writer';
const PAGE_SIZE = 12;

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

  return (
    <article
      className="group relative flex flex-col overflow-hidden rounded-3xl border bg-card text-card-foreground shadow-sm transition-all duration-300 hover:-translate-y-1 hover:border-primary/40 hover:shadow-lg focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background"
      data-testid="blog-myposts-card"
    >
      <div className="relative aspect-[16/9] w-full [container-type:inline-size]">
        <CoverArt seed={post.slug || post.id} title={title} image={null} className="absolute inset-0 h-full w-full" />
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
        </div>
      </div>
    </article>
  );
}

// ── Calendar view ──────────────────────────────────────────────────────────────

/**
 * Localized short weekday names, Sunday-first (Jan 1 2023 was a Sunday).
 * The seed dates are UTC instants, so they MUST be formatted in UTC — without
 * `timeZone: 'UTC'` a runtime west of UTC renders Jan 1 00:00Z as Dec 31
 * locally, shifting the whole header to `[Sat, Sun, Mon, …]` while the grid
 * still aligns column 0 to the local Sunday (off-by-one header mislabel).
 */
function useWeekdayNames(lang: string): string[] {
  return useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) =>
        new Date(Date.UTC(2023, 0, 1 + i)).toLocaleDateString(lang, { weekday: 'short', timeZone: 'UTC' }),
      ),
    [lang],
  );
}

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

function CalendarView({ posts }: { posts: BlogOwnPostProjection[] }) {
  const { t, i18n } = useTranslation('tools');
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const weekdays = useWeekdayNames(i18n.language);
  const [viewMonth, setViewMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const unschedule = useMutation({
    mutationFn: (id: string) => unscheduleBlogPost(id),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['blog', 'posts', 'mine'] }),
  });

  const openPost = (post: BlogOwnPostProjection) => {
    if (postState(post) === 'published' && post.slug) navigate(`/blog/${post.slug}`);
    else navigate(`${WRITER_PATH}?post=${encodeURIComponent(post.id)}`);
  };

  const year = viewMonth.getFullYear();
  const month = viewMonth.getMonth();
  const firstWeekday = new Date(year, month, 1).getDay(); // 0 = Sunday
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayKey = (() => {
    const n = new Date();
    return `${n.getFullYear()}-${n.getMonth()}-${n.getDate()}`;
  })();

  // Bucket loaded posts by day-of-month within the viewed month.
  const byDay = useMemo(() => {
    const map = new Map<number, BlogOwnPostProjection[]>();
    for (const post of posts) {
      const d = calendarDate(post);
      if (!d || d.getFullYear() !== year || d.getMonth() !== month) continue;
      const arr = map.get(d.getDate());
      if (arr) arr.push(post);
      else map.set(d.getDate(), [post]);
    }
    return map;
  }, [posts, year, month]);

  // Upcoming: all scheduled posts (any month), soonest first.
  const upcoming = useMemo(
    () =>
      posts
        .filter((p) => postState(p) === 'scheduled' && p.scheduledAt)
        .sort((a, b) => new Date(a.scheduledAt as string).getTime() - new Date(b.scheduledAt as string).getTime()),
    [posts],
  );

  const cells: (number | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  const monthLabel = viewMonth.toLocaleDateString(i18n.language, { month: 'long', year: 'numeric' });

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border bg-card p-4 sm:p-6">
        {/* Month nav */}
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold tracking-tight" data-testid="blog-calendar-month">
            {monthLabel}
          </h2>
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8"
              onClick={() => setViewMonth(new Date(year, month - 1, 1))}
              aria-label={t('blog_writer.calendar_prev', { defaultValue: 'Previous month' })}
              data-testid="blog-calendar-prev"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="h-8"
              onClick={() => {
                const n = new Date();
                setViewMonth(new Date(n.getFullYear(), n.getMonth(), 1));
              }}
              data-testid="blog-calendar-today"
            >
              {t('blog_writer.calendar_today', { defaultValue: 'Today' })}
            </Button>
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8"
              onClick={() => setViewMonth(new Date(year, month + 1, 1))}
              aria-label={t('blog_writer.calendar_next', { defaultValue: 'Next month' })}
              data-testid="blog-calendar-next"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <div className="min-w-[34rem]">
            {/* Weekday header */}
            <div className="grid grid-cols-7 gap-1 pb-1">
              {weekdays.map((w) => (
                <div key={w} className="px-1 text-center text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {w}
                </div>
              ))}
            </div>
            {/* Day cells */}
            <div className="grid grid-cols-7 gap-1" data-testid="blog-calendar-grid">
              {cells.map((day, idx) => {
                if (day === null) return <div key={`blank-${idx}`} className="min-h-[4.5rem] rounded-lg" />;
                const dayPosts = byDay.get(day) ?? [];
                const isToday = `${year}-${month}-${day}` === todayKey;
                return (
                  <div
                    key={day}
                    className={`min-h-[4.5rem] rounded-lg border p-1 ${isToday ? 'border-primary/50 bg-primary/[0.04]' : 'border-border/60'}`}
                  >
                    <div className={`px-1 text-[11px] tabular-nums ${isToday ? 'font-bold text-primary' : 'text-muted-foreground'}`}>
                      {day}
                    </div>
                    <div className="mt-0.5 space-y-0.5">
                      {dayPosts.map((post) => (
                        <DayChip key={post.id} post={post} onOpen={openPost} />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Legend */}
        <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="h-3 w-3 rounded bg-primary" />
            {t('blog_writer.calendar_legend_published', { defaultValue: 'Published' })}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="h-3 w-3 rounded border border-primary/60" />
            {t('blog_writer.calendar_legend_scheduled', { defaultValue: 'Scheduled' })}
          </span>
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

// ── Page ─────────────────────────────────────────────────────────────────────

export default function MyBlogPostsPage() {
  const { t } = useTranslation('tools');
  const [view, setView] = useState<'list' | 'calendar'>('list');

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
          {/* List | Calendar view toggle */}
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
          </div>
          <Button asChild className="gap-2">
            <Link to={WRITER_PATH} data-testid="blog-myposts-new">
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t('blog_writer.myposts_new', { defaultValue: 'New post' })}
            </Link>
          </Button>
        </div>
      </div>

      {query.isPending ? (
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
        <CalendarView posts={posts} />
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
          ) : null}
        </>
      )}
    </div>
  );
}
