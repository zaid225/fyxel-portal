// FollowingFeed — the /blog "Following" tab body: posts from the authors the
// signed-in viewer follows (GET /api/blog/following/feed, keyset). Same card
// grid as the public hub. Three states beyond the feed itself:
//   • Anonymous → a sign-in prompt (the tab is signed-in-only, but this guards
//     a direct render).
//   • Empty (or backend not live yet) → "Follow authors to build your feed".
//   • Populated → the shared PostCard grid + keyset Load-more.

import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useAuth } from '@clerk/clerk-react';
import { Compass, Loader2, UserRoundPlus } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { useAuthLinks } from '@/hooks/useAuthLinks';
import { BlogApiUnavailableError, fetchFollowingFeed } from './follow-api';
import { GridSkeleton, PostCard } from './BlogCards';

export function FollowingFeed() {
  const { t } = useTranslation('blog');
  const { isSignedIn } = useAuth();
  const { signInHref, linkState } = useAuthLinks();

  const query = useInfiniteQuery({
    queryKey: ['blog', 'following', 'feed'],
    enabled: Boolean(isSignedIn),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => fetchFollowingFeed(pageParam, signal),
    getNextPageParam: (last) => last.nextCursor,
    retry: false,
    staleTime: 60_000,
  });

  const cards = useMemo(() => (query.data ? query.data.pages.flatMap((p) => p.items) : []), [query.data]);
  // A missing backend degrades to the same friendly empty state (never an error).
  const unavailable = query.isError && query.error instanceof BlogApiUnavailableError;

  // ── Anonymous — sign-in prompt ─────────────────────────────────────────────
  if (!isSignedIn) {
    return (
      <div
        className="flex flex-col items-center rounded-3xl border border-dashed bg-muted/20 px-6 py-20 text-center"
        data-testid="blog-following-signin"
      >
        <span
          aria-hidden="true"
          className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary ring-1 ring-inset ring-primary/20"
        >
          <UserRoundPlus className="h-6 w-6" />
        </span>
        <p className="mt-4 text-base font-medium">
          {t('following.signin_title', { defaultValue: 'Follow your favorite authors' })}
        </p>
        <p className="mt-1 max-w-sm text-sm text-muted-foreground">
          {t('following.signin_body', {
            defaultValue: 'Sign in to build a feed from the writers you follow.',
          })}
        </p>
        <Button asChild size="sm" className="mt-5">
          <Link to={signInHref} state={linkState}>
            {t('following.signin_cta', { defaultValue: 'Sign in' })}
          </Link>
        </Button>
      </div>
    );
  }

  if (query.isPending) return <GridSkeleton />;

  // ── Empty (no follows yet, or backend not live) ────────────────────────────
  if (unavailable || cards.length === 0) {
    return (
      <div
        className="flex flex-col items-center rounded-3xl border border-dashed bg-muted/20 px-6 py-20 text-center"
        data-testid="blog-following-empty"
      >
        <span
          aria-hidden="true"
          className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary ring-1 ring-inset ring-primary/20"
        >
          <UserRoundPlus className="h-6 w-6" />
        </span>
        <p className="mt-4 text-base font-medium">
          {t('following.empty_title', { defaultValue: 'Your feed is empty' })}
        </p>
        <p className="mt-1 max-w-sm text-sm text-muted-foreground">
          {t('following.empty_body', { defaultValue: 'Follow authors to build your feed.' })}
        </p>
        <Button asChild size="sm" variant="outline" className="mt-5 gap-1.5">
          <Link to="/blog">
            <Compass className="h-3.5 w-3.5" aria-hidden="true" />
            {t('following.empty_cta', { defaultValue: 'Discover posts' })}
          </Link>
        </Button>
      </div>
    );
  }

  // ── Populated feed ─────────────────────────────────────────────────────────
  return (
    <div data-testid="blog-following-feed">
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
            data-testid="blog-following-load-more"
          >
            {query.isFetchingNextPage ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {query.isFetchingNextPage
              ? t('loading_more', { defaultValue: 'Loading…' })
              : t('load_more', { defaultValue: 'Load more' })}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
