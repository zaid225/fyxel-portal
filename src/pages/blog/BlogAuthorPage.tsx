// /blog/author/:username — public author page (Pillar 2 §4).
//
// Chrome-free SPA route (outside Layout, like /blog + /blog/:slug): a strong
// author identity header — a hue-accented banner (keyed off the username so it
// matches the generated covers) with an overlapping avatar, display name,
// @handle, and post/follower stats — then the shared card grid. Unknown
// username → a friendly 404 (URL stays shareable); missing route → empty state.
//
// Avatar resolution (has_image contract): the backend snapshot
// (`author.avatarUrl`) is the source for OTHER viewers. When the viewer is the
// author themselves, we prefer Clerk's live signal — `hasImage ? imageUrl : null`
// — so an owner sees their real uploaded photo even before the webhook syncs the
// DB, and a NON-uploader always falls back to the initials monogram (never a
// Clerk auto-generated default). <UserAvatar> renders the initials fallback.

import { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useUser } from '@clerk/clerk-react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Loader2, PenLine, UserRound } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { UserAvatar } from '@/components/avatar/UserAvatar';
import { BlogApiError, BlogApiUnavailableError, getBlogAuthorPage, type BlogAuthorPage as AuthorPageData } from '@/pages/tools/ai/blog-writer/blog-api';
import { coverGradient, GridSkeleton, PostCard } from './BlogCards';
import { FollowButton } from './FollowButton';
import { useFollow } from './useFollow';
import { useMyUsername } from './engagement/useBlogEngagement';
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

  // Owner detection — the signed-in viewer's own handle matches this page's.
  const myUsername = useMyUsername();
  const { user: clerkUser } = useUser();
  const isOwner =
    !!myUsername.username && !!username && myUsername.username.toLowerCase() === username.toLowerCase();

  // A deployed-but-unknown username surfaces as BlogApiError('NOT_FOUND'); a
  // missing route surfaces as BlogApiUnavailableError (→ empty state below).
  const notFound = query.isError && query.error instanceof BlogApiError && query.error.status === 404;
  const unavailable = query.isError && query.error instanceof BlogApiUnavailableError;

  const displayName = author?.displayName?.trim() || (username ? username : '');
  const handle = username ? `@${username}` : '';

  // has_image contract: for the owner, trust Clerk's live signal (only a real
  // upload, never the auto-generated default); otherwise the backend snapshot.
  // Empty/whitespace URLs collapse to null so UserAvatar shows the monogram.
  const clerkAvatar = clerkUser?.hasImage ? clerkUser.imageUrl : null;
  const rawAvatar = isOwner ? clerkAvatar : author?.avatarUrl;
  const avatarSrc = rawAvatar && rawAvatar.trim() !== '' ? rawAvatar : null;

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
            <Skeleton className="h-32 w-full rounded-3xl md:h-40" />
            <div className="-mt-12 mb-10 flex items-end gap-4 px-2 sm:px-6">
              <Skeleton className="h-24 w-24 rounded-full ring-4 ring-background" />
              <div className="space-y-2 pb-2">
                <Skeleton className="h-7 w-48" />
                <Skeleton className="h-4 w-28" />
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
            {/* Author identity header — hue banner + overlapping avatar card. */}
            <section className="pt-4">
              <div
                aria-hidden="true"
                className="h-32 w-full rounded-3xl ring-1 ring-inset ring-foreground/10 md:h-40"
                style={username ? coverGradient(username) : undefined}
              />
              <div className="-mt-12 flex flex-col gap-4 px-2 sm:flex-row sm:items-end sm:px-6">
                <UserAvatar
                  name={displayName || username || null}
                  src={avatarSrc}
                  size="xl"
                  className="h-24 w-24 text-2xl shadow-sm ring-4 ring-background"
                />
                <div className="flex flex-1 flex-wrap items-end justify-between gap-3 pb-1">
                  <div className="min-w-0">
                    <h1 className="text-2xl font-bold tracking-tight md:text-3xl" data-testid="blog-author-name">
                      {displayName}
                    </h1>
                    {handle && handle !== displayName ? (
                      <p className="text-sm text-muted-foreground" data-testid="blog-author-handle">
                        {handle}
                      </p>
                    ) : null}
                    <p
                      className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground"
                      data-testid="blog-author-count"
                    >
                      <span className="font-medium text-foreground">
                        {t('author.published_count', {
                          count: author?.publishedCount ?? cards.length,
                          defaultValue: '{count, plural, one {# published post} other {# published posts}}',
                        })}
                      </span>
                      {!follow.unavailable && !follow.isLoading ? (
                        <>
                          <span aria-hidden="true" className="text-muted-foreground/50">·</span>
                          <span data-testid="blog-author-followers">
                            {t('follow.followers', {
                              count: follow.followerCount,
                              defaultValue: '{count, plural, one {# follower} other {# followers}}',
                            })}
                          </span>
                          {typeof follow.followingCount === 'number' ? (
                            <>
                              <span aria-hidden="true" className="text-muted-foreground/50">·</span>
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
                  {/* Self-guarded: FollowButton renders nothing on your own handle. */}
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
                    : isOwner
                      ? t('author.empty_self', { defaultValue: 'You have not published any posts yet.' })
                      : t('author.empty', { defaultValue: 'This author has not published any posts yet.' })}
                </p>
                {isOwner ? (
                  <Button asChild size="sm" className="mt-5 gap-2">
                    <Link to="/tools/ai/ai-blog-writer">
                      <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('author.write_first', { defaultValue: 'Write your first post' })}
                    </Link>
                  </Button>
                ) : null}
              </div>
            ) : (
              <>
                <h2 className="mt-12 mb-6 text-sm font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  {t('author.posts_heading', { defaultValue: 'Published posts' })}
                </h2>
                <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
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
