// /blog/author/:username — public author page (Pillar 2 §4).
//
// Chrome-free SPA route (outside Layout, like /blog + /blog/:slug): a cohesive
// author-profile CARD (gradient banner + overlapping avatar, @handle, a stat bar
// with emphasized numbers, follow / owner affordances) matching the reader's
// card design language, then the shared post grid. Unknown username → a friendly
// 404 (URL stays shareable); missing route → empty state.
//
// Avatar resolution (has_image contract): the backend snapshot
// (`author.avatarUrl`) is the source for OTHER viewers. When the viewer is the
// author, we prefer Clerk's live signal — `hasImage ? imageUrl : null` — so an
// owner sees their real uploaded photo even before the webhook syncs the DB, and
// a NON-uploader always falls back to the initials monogram (never a Clerk
// auto-generated default). <UserAvatar> renders that monogram.

import { useEffect, useMemo, useRef } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useUser } from '@clerk/clerk-react';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { backendFetch } from '@/lib/runners/backend-fetch';
import { Loader2, PenLine, UserRound } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { getInitials } from '@/components/avatar/getInitials';
import { BlogApiError, BlogApiUnavailableError, getBlogAuthorPage, type BlogAuthorPage as AuthorPageData } from '@/pages/tools/ai/blog-writer/blog-api';
import { coverGradient, coverSolid, GridSkeleton, PostCard } from './BlogCards';
import { FollowButton } from './FollowButton';
import { useFollow } from './useFollow';
import { useMyUsername } from './engagement/useBlogEngagement';
import { useBlogWindowScrollbar } from './useBlogHubPersonalization';

const PAGE_SIZE = 12;

/** One stat: a bold, tabular number + a muted noun. */
function Stat({ value, noun }: { value: number; noun: string }) {
  return (
    <span className="inline-flex items-baseline gap-1.5">
      <span className="text-base font-semibold tabular-nums text-foreground">{value}</span>
      <span className="text-sm text-muted-foreground">{noun}</span>
    </span>
  );
}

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

  // Self-healing avatar sync (Clerk Backend API): when the OWNER views their own
  // page, ask the backend to pull the current Clerk photo into users.avatar_url
  // (covers dev where the Clerk webhook isn't wired). Fire-and-forget, once per
  // mount; on success refetch so the synced photo paints for everyone.
  const queryClient = useQueryClient();
  const syncedRef = useRef(false);
  useEffect(() => {
    if (!isOwner || syncedRef.current) return;
    syncedRef.current = true;
    void backendFetch('/api/me/profile/avatar-sync', { method: 'POST' })
      .then((res) => {
        if (res.ok) void queryClient.invalidateQueries({ queryKey: ['blog', 'public', 'author'] });
      })
      .catch(() => {
        // fail-soft — the initials fallback stays
      });
  }, [isOwner, queryClient]);

  // A deployed-but-unknown username surfaces as BlogApiError('NOT_FOUND'); a
  // missing route surfaces as BlogApiUnavailableError (→ empty state below).
  const notFound = query.isError && query.error instanceof BlogApiError && query.error.status === 404;
  const unavailable = query.isError && query.error instanceof BlogApiUnavailableError;

  const displayName = author?.displayName?.trim() || (username ? username : '');
  const handle = username ? `@${username}` : '';
  const postCount = author?.publishedCount ?? cards.length;
  const showStats = !follow.unavailable && !follow.isLoading;

  // has_image contract: for the owner, trust Clerk's live signal (only a real
  // upload, never the auto-generated default); otherwise the backend snapshot.
  // Clerk imageUrl ALWAYS (uploaded photo OR Clerk's generated avatar) —
  // user directive 2026-07-23, mirrors the header chip.
  const clerkAvatar = clerkUser?.imageUrl ?? null;
  const rawAvatar = isOwner ? clerkAvatar : author?.avatarUrl;
  const avatarSrc = rawAvatar && rawAvatar.trim() !== '' ? rawAvatar : null;
  const initials = getInitials(displayName || username, null);

  return (
    <div className="min-h-screen bg-background text-foreground" data-blog-surface="">
      {/* Sticky masthead — a persistent way back on a long author feed. */}
      <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-3">
          <Link to="/blog" className="text-sm font-semibold tracking-tight hover:text-primary">
            {t('brand', { defaultValue: 'Fyxel Blog' })}
          </Link>
          <Link to="/blog" className="text-xs text-muted-foreground underline-offset-4 hover:underline">
            {t('back_to_blog', { defaultValue: 'All posts' })}
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 pb-20">
        {query.isPending ? (
          <div className="pt-8">
            <div className="overflow-hidden rounded-3xl border bg-card shadow-sm">
              <Skeleton className="h-20 w-full rounded-none sm:h-24" />
              <div className="px-5 pb-6 sm:px-8">
                <div className="-mt-12 flex items-end gap-4">
                  <Skeleton className="h-24 w-24 rounded-full ring-4 ring-card" />
                  <div className="space-y-2 pb-2">
                    <Skeleton className="h-7 w-48" />
                    <Skeleton className="h-4 w-28" />
                  </div>
                </div>
                <Skeleton className="mt-5 h-5 w-64" />
              </div>
            </div>
            <div className="mt-10">
              <GridSkeleton />
            </div>
          </div>
        ) : notFound ? (
          <div
            className="mx-auto mt-16 max-w-md rounded-3xl border border-dashed bg-muted/20 px-6 py-20 text-center"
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
            {/* Author identity — a cohesive profile card (banner + avatar + meta). */}
            <section className="pt-8">
              <div className="overflow-hidden rounded-3xl border bg-card text-card-foreground shadow-sm">
                {/* Compact banner — a tall empty gradient slab read as dead space on
                    wide screens; keep it a slim accent ribbon with a soft radial
                    highlight for depth. */}
                <div
                  aria-hidden="true"
                  className="relative h-20 w-full sm:h-24"
                  // ':banner' salt — the avatar disc (identityColor(username)) and
                  // this gradient hashed the SAME seed, landing on the SAME hue, so
                  // the disc's overlapping half camouflaged into the banner. A
                  // salted seed puts the banner on a different hue family, so the
                  // identity disc always reads as a distinct object on it.
                  style={username ? coverGradient(`${username}:banner`) : undefined}
                >
                  <span className="absolute inset-0 bg-[radial-gradient(120%_120%_at_15%_0%,rgba(255,255,255,0.28),transparent_55%)]" />
                  <span className="absolute inset-0 bg-gradient-to-t from-black/20 to-transparent" />
                </div>

                <div className="px-5 pb-6 sm:px-8">
                  <div className="pt-3 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                    <div className="flex items-end gap-4">
                      {/* Monogram: a SOLID disc in the banner's hue family (cohesive
                          but distinct from the gradient, so it never camouflages)
                          with a thick card-colored ring + shadow so it reads as a
                          crisp disc over the banner. Real photo wins when present.
                          ONLY the avatar carries the negative margin — the name
                          block stays fully on the card (it previously rode the
                          pulled-up row and its top clipped into the banner). */}
                      {avatarSrc ? (
                        <img
                          src={avatarSrc}
                          alt={displayName}
                          width={112}
                          height={112}
                          loading="lazy"
                          className="-mt-13 h-20 w-20 shrink-0 rounded-full object-cover shadow-lg ring-4 ring-card sm:-mt-15 sm:h-24 sm:w-24"
                        />
                      ) : (
                        <span
                          aria-hidden="true"
                          className="-mt-13 flex h-20 w-20 shrink-0 items-center justify-center rounded-full text-2xl font-bold text-white shadow-lg ring-4 ring-card sm:-mt-15 sm:h-24 sm:w-24"
                          style={username ? coverSolid(username) : undefined}
                        >
                          {initials}
                        </span>
                      )}
                      <div className="min-w-0 pb-1">
                        <h1
                          className="truncate text-2xl font-bold tracking-tight md:text-3xl"
                          data-testid="blog-author-name"
                        >
                          {displayName}
                        </h1>
                        {/* Handle shown only when it adds information (a real
                            display name differs from the @username). */}
                        {username && displayName.toLowerCase() !== username.toLowerCase() ? (
                          <p className="text-sm text-muted-foreground" data-testid="blog-author-handle">
                            {handle}
                          </p>
                        ) : null}
                      </div>
                    </div>

                    {/* Owner sees a "this is you" chip + write CTA; others, follow. */}
                    <div className="flex shrink-0 items-center gap-2 pb-1">
                      {isOwner ? (
                        <>
                          <span
                            className="inline-flex items-center rounded-full border border-primary/30 bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary"
                            data-testid="blog-author-you"
                          >
                            {t('author.you', { defaultValue: 'This is you' })}
                          </span>
                          <Button asChild size="default" className="gap-1.5">
                            <Link to="/tools/ai/ai-blog-writer">
                              <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
                              {t('author.write_new', { defaultValue: 'Write' })}
                            </Link>
                          </Button>
                        </>
                      ) : (
                        <FollowButton username={username} size="default" />
                      )}
                    </div>
                  </div>

                  {/* Stat bar — emphasized numbers, dot separators. */}
                  {showStats ? (
                    <div
                      className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 border-t pt-4"
                      data-testid="blog-author-stats"
                    >
                      <Stat
                        value={postCount}
                        noun={t('author.stat_posts', {
                          count: postCount,
                          defaultValue: '{count, plural, one {post} other {posts}}',
                        })}
                      />
                      <span aria-hidden="true" className="h-4 w-px bg-border" />
                      <span data-testid="blog-author-followers">
                        <Stat
                          value={follow.followerCount}
                          noun={t('author.stat_followers', {
                            count: follow.followerCount,
                            defaultValue: '{count, plural, one {follower} other {followers}}',
                          })}
                        />
                      </span>
                      {typeof follow.followingCount === 'number' ? (
                        <>
                          <span aria-hidden="true" className="h-4 w-px bg-border" />
                          <span data-testid="blog-author-following">
                            <Stat
                              value={follow.followingCount}
                              noun={t('author.stat_following', { defaultValue: 'following' })}
                            />
                          </span>
                        </>
                      ) : null}
                    </div>
                  ) : (
                    /* Follow routes not live — still show the post count alone. */
                    <div className="mt-5 border-t pt-4" data-testid="blog-author-count">
                      <Stat
                        value={postCount}
                        noun={t('author.stat_posts', {
                          count: postCount,
                          defaultValue: '{count, plural, one {post} other {posts}}',
                        })}
                      />
                    </div>
                  )}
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
                <div className="mt-12 mb-6 flex items-center gap-3">
                  <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                    {t('author.posts_heading', { defaultValue: 'Published posts' })}
                  </h2>
                  <span className="h-px flex-1 bg-border" aria-hidden="true" />
                </div>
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
                ) : cards.length > 0 ? (
                  <p className="mt-10 text-center text-sm text-muted-foreground" data-testid="blog-author-end">
                    {t('end_of_list', { defaultValue: "You're all caught up." })}
                  </p>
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
