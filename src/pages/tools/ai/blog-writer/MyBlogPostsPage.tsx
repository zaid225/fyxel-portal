// /tools/ai/ai-blog-writer/posts — the author's own blog posts ("My posts").
//
// Authenticated route (protected + inside Layout). Header with counts
// (N posts · N published · N drafts) and a card grid of the user's posts that
// adopts the public feed's card language (rounded cover, generated typographic
// cover art via CoverArt, hover-lift) while keeping the management affordances a
// public card lacks: a status chip, a "View" link for published posts, and a
// resume/edit action. Keyset "Load more". Each card resumes the draft in the
// writer (?post= deep-link) or opens the published post.
//
// Degrades before the backend ships GET /api/blog/posts: a
// BlogApiUnavailableError renders the empty state (no error wall).

import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Clock, ExternalLink, FileText, Loader2, PenLine, Plus } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { TruncateWithTooltip } from '@/components/blog/TruncateWithTooltip';
import { CoverArt } from '@/pages/blog/BlogCards';
import { listOwnBlogPosts, type BlogOwnPostsPage } from './blog-api';
import type { BlogOwnPostProjection } from '@/lib/schemas/blog';

const WRITER_PATH = '/tools/ai/ai-blog-writer';
const PAGE_SIZE = 12;

/** Read time: prefer the projection's readMinutes, else derive from wordCount. */
function readMinutes(post: BlogOwnPostProjection): number | null {
  if (typeof post.readMinutes === 'number' && post.readMinutes > 0) return post.readMinutes;
  if (typeof post.wordCount === 'number' && post.wordCount > 0) return Math.max(1, Math.ceil(post.wordCount / 225));
  return null;
}

function StatusChip({ status }: { status: string }) {
  const { t } = useTranslation('tools');
  const published = status === 'published';
  return (
    <Badge variant={published ? 'default' : 'secondary'} className="shrink-0" data-testid="blog-myposts-status">
      {published
        ? t('blog_writer.myposts_status_published', { defaultValue: 'Published' })
        : t('blog_writer.myposts_status_draft', { defaultValue: 'Draft' })}
    </Badge>
  );
}

function PostRow({ post }: { post: BlogOwnPostProjection }) {
  const { t, i18n } = useTranslation('tools');
  const navigate = useNavigate();
  const published = post.status === 'published' && !!post.slug;
  const title = post.title?.trim() || t('blog_writer.myposts_untitled', { defaultValue: 'Untitled draft' });
  const mins = readMinutes(post);
  const updated = post.updatedAt ? new Date(post.updatedAt) : null;
  const updatedLabel =
    updated && !Number.isNaN(updated.getTime())
      ? updated.toLocaleDateString(i18n.language, { year: 'numeric', month: 'short', day: 'numeric' })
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
          <StatusChip status={post.status} />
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

export default function MyBlogPostsPage() {
  const { t } = useTranslation('tools');

  const query = useInfiniteQuery<BlogOwnPostsPage, Error>({
    queryKey: ['blog', 'posts', 'mine'],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => listOwnBlogPosts(pageParam as string | null, PAGE_SIZE),
    getNextPageParam: (last) => last.nextCursor,
    retry: false,
    staleTime: 30_000,
  });

  const posts = useMemo(() => (query.data ? query.data.pages.flatMap((p) => p.items) : []), [query.data]);
  const counts = query.data?.pages[0]?.counts ?? { total: 0, published: 0, drafts: 0 };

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
        <Button asChild className="gap-2">
          <Link to={WRITER_PATH} data-testid="blog-myposts-new">
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t('blog_writer.myposts_new', { defaultValue: 'New post' })}
          </Link>
        </Button>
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
