// /blog/author/:username — public author page (Pillar 2 §4).
//
// Chrome-free SPA route (outside Layout, like /blog + /blog/:slug): a strong
// author identity header — a hue-accented banner (keyed off the username so it
// matches the generated covers) with an overlapping avatar/monogram, display
// name, and "N published posts" — then the shared card grid. Unknown username →
// a friendly 404 state (not a redirect, so the URL stays shareable). Degrades
// before the backend ships the route: a BlogApiUnavailableError renders the
// empty state.

import { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Loader2, PenLine, UserRound } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { BlogApiError, BlogApiUnavailableError, getBlogAuthorPage, type BlogAuthorPage as AuthorPageData } from '@/pages/tools/ai/blog-writer/blog-api';
import { coverGradient, GridSkeleton, PostCard } from './BlogCards';
import { FollowButton } from './FollowButton';
import { useFollow } from './useFollow';
import { useBlogWindowScrollbar } from './useBlogHubPersonalization';

const PAGE_SIZE = 12;

export default function BlogAuthorPage() {
  const { username } = useParams<{ username: string }>();
  const { t } = useTranslation('blog');
  useBlogWindowScrollbar();

  const query = useInfiniteQuery<AuthorPageData, Error>({
    queryKey: ['blog', 'public', 'author', username],
    enabled: typeof username === 'string' && username.length > 0,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => getBlogAuthorPage(username as string, pageParam as string | null, PAGE_SIZE),
    getNextPageParam: (last) => last.nextCursor,
    retry: false,
    staleTime: 60_000,
  });

  const author = query.data?.pages[0]?.author ?? null;
  const cards = useMemo(() => (query.data ? query.data.pages.flatMap((p) => p.items) : []), [query.data]);

  // Follow relationship (shared cache with the header's <FollowButton>). Counts
  // self-hide when the follow routes aren't live (feature-detected).
  const follow = useFollow(username);

  // A deployed-but-unknown username surfaces as BlogApiError('NOT_FOUND'); a
  // missing route surfaces as BlogApiUnavailableError (→ empty state below).
  const notFound = query.isError && query.error instanceof BlogApiError && query.error.status === 404;
  const unavailable = query.isError && query.error instanceof BlogApiUnavailableError;

  const displayName = author?.displayName?.trim() || (username ? `@${username}` : '');
  const initial = (displayName || '?').replace(/^@/, '').slice(0, 1).toUpperCase();

  return (
    <div className="min-h-screen bg-background text-foreground" data-blog-surface="">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 pb-2 pt-6">
        <Link to="/blog" className="text-sm font-semibold tracking-tight hover:text-primary">
          {t('brand', { defaultValue: 'Fyxel Blog' })}
        </Link>
        <Link to="/blog" className="text-xs text-muted-foreground underline-offset-4 hover:underline">
          {t('back_to_blog', { defaultValue: 'All posts' })}
        </Link>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 pb-20">
        {query.isPending ? (
          <div className="py-8">
            <Skeleton className="h-28 w-full rounded-3xl" />
            <div className="-mt-10 mb-10 flex items-end gap-4 px-2 sm:px-6">
              <Skeleton className="h-20 w-20 rounded-full ring-4 ring-background" />
              <div className="space-y-2 pb-2">
                <Skeleton className="h-6 w-40" />
                <Skeleton className="h-4 w-24" />
              </div>
            </div>
            <GridSkeleton />
          </div>
        ) : notFound ? (
          <div
            className="mx-auto mt-10 max-w-md rounded-3xl border border-dashed bg-muted/20 px-6 py-20 text-center"
            data-testid="blog-author-404"
          >
            <span
              aria-hidden="true"
              className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-muted text-muted-foreground"
            >
              <UserRound className="h-6 w-6" />
            </span>
            <p className="mt-4 text-base font-medium">
              {t('author.not_found_title', { defaultValue: 'Author not found' })}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {t('author.not_found_hint', { defaultValue: 'This author does not exist or has no published posts.' })}
            </p>
            <Button asChild variant="outline" size="sm" className="mt-5">
              <Link to="/blog">{t('author.browse_all', { defaultValue: 'Browse all posts' })}</Link>
            </Button>
          </div>
        ) : (
          <>
            {/* Author identity header — hue banner + overlapping avatar. */}
            <section className="pt-4">
              <div
                aria-hidden="true"
                className="h-28 w-full rounded-3xl ring-1 ring-inset ring-black/10 md:h-36"
                style={username ? coverGradient(username) : undefined}
              />
              <div className="-mt-10 flex flex-wrap items-end gap-4 px-2 sm:px-6">
                {author?.avatarUrl ? (
                  <img
                    src={author.avatarUrl}
                    alt=""
                    width={80}
                    height={80}
                    loading="lazy"
                    className="h-20 w-20 rounded-full object-cover ring-4 ring-background"
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    className="flex h-20 w-20 items-center justify-center rounded-full bg-primary/15 text-2xl font-semibold text-primary ring-4 ring-background"
                  >
                    {initial}
                  </span>
                )}
                <div className="flex flex-1 flex-wrap items-end justify-between gap-3 pb-1">
                  <div className="min-w-0">
                    <h1 className="text-2xl font-bold tracking-tight md:text-3xl" data-testid="blog-author-name">
                      {displayName}
                    </h1>
                    <p
                      className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground"
                      data-testid="blog-author-count"
                    >
                      <span>
                        {t('author.published_count', {
                          count: author?.publishedCount ?? cards.length,
                          defaultValue: '{count, plural, one {# published post} other {# published posts}}',
                        })}
                      </span>
                      {!follow.unavailable && !follow.isLoading ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span data-testid="blog-author-followers">
                            {t('follow.followers', {
                              count: follow.followerCount,
                              defaultValue: '{count, plural, one {# follower} other {# followers}}',
                            })}
                          </span>
                          {typeof follow.followingCount === 'number' ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span data-testid="blog-author-following">
                                {t('follow.following_count', {
                                  count: follow.followingCount,
                                  defaultValue: '{count} following',
                                })}
                              </span>
                            </>
                          ) : null}
                        </>
                      ) : null}
                    </p>
                  </div>
                  <FollowButton username={username} size="default" />
                </div>
              </div>
            </section>

            {cards.length === 0 ? (
              <div
                className="mt-10 rounded-3xl border border-dashed bg-muted/20 px-6 py-20 text-center"
                data-testid="blog-author-empty"
              >
                <p className="text-base font-medium">
                  {unavailable
                    ? t('index_empty', { defaultValue: 'No posts published yet — check back soon.' })
                    : t('author.empty', { defaultValue: 'This author has not published any posts yet.' })}
                </p>
              </div>
            ) : (
              <>
                <div className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                  {cards.map((card) => (
                    <PostCard key={card.slug} card={card} />
                  ))}
                </div>
                {query.hasNextPage ? (
                  <div className="mt-10 flex justify-center">
                    <Button
                      variant="outline"
                      className="gap-2"
                      onClick={() => void query.fetchNextPage()}
                      disabled={query.isFetchingNextPage}
                      data-testid="blog-author-load-more"
                    >
                      {query.isFetchingNextPage ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                      {query.isFetchingNextPage
                        ? t('loading_more', { defaultValue: 'Loading…' })
                        : t('load_more', { defaultValue: 'Load more' })}
                    </Button>
                  </div>
                ) : null}
              </>
            )}
          </>
        )}
      </main>

      <footer className="border-t bg-muted/30">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-8">
          <p className="text-sm text-muted-foreground">{t('powered_by', { defaultValue: 'Powered by Fyxel' })}</p>
          <Button asChild variant="outline" size="sm" className="gap-2">
            <Link to="/tools/ai/ai-blog-writer">
              <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
              {t('cta', { defaultValue: 'Write your own with the Fyxel AI Blog Writer' })}
            </Link>
          </Button>
        </div>
      </footer>
    </div>
  );
}
