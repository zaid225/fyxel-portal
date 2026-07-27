// SavedFeed — the /blog "Saved" tab body: posts the signed-in viewer bookmarked
// (GET /api/me/blog/bookmarks, keyset). Same card grid as the public hub. States:
//   • Empty (or backend not live yet) → "Tap Save on any post…" (no CTA — the
//     hint IS the affordance).
//   • Populated → the shared PostCard grid + keyset Load-more.
//
// The tab is signed-in-only (the hub derives feed='latest' when anonymous), so a
// direct anonymous render is dead — this returns null defensively rather than
// carrying a redundant sign-in prompt.

import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useAuth } from '@clerk/clerk-react';
import { Bookmark, Loader2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { BlogApiUnavailableError, fetchMyBookmarks } from './bookmark-api';
import { GridSkeleton, PostCard } from './BlogCards';

export function SavedFeed() {
  const { t } = useTranslation('blog');
  const { isSignedIn } = useAuth();

  const query = useInfiniteQuery({
    queryKey: ['blog', 'bookmarks', 'me'],
    enabled: Boolean(isSignedIn),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => fetchMyBookmarks(pageParam, signal),
    getNextPageParam: (last) => last.nextCursor,
    retry: false,
    staleTime: 60_000,
  });

  const cards = useMemo(() => (query.data ? query.data.pages.flatMap((p) => p.items) : []), [query.data]);
  // A missing backend degrades to the same friendly empty state (never an error).
  const unavailable = query.isError && query.error instanceof BlogApiUnavailableError;

  // Anonymous direct render — the hub never routes here signed-out, so hide.
  if (!isSignedIn) return null;

  if (query.isPending) return <GridSkeleton />;

  // ── Empty (nothing saved yet, or backend not live) ─────────────────────────
  if (unavailable || cards.length === 0) {
    return (
      <div
        className="flex flex-col items-center rounded-3xl border border-dashed bg-muted/20 px-6 py-20 text-center"
        data-testid="blog-saved-empty"
      >
        <span
          aria-hidden="true"
          className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary ring-1 ring-inset ring-primary/20"
        >
          <Bookmark className="h-6 w-6" />
        </span>
        <p className="mt-4 text-base font-medium">
          {t('saved.empty_title', { defaultValue: 'No saved posts yet' })}
        </p>
        <p className="mt-1 max-w-sm text-sm text-muted-foreground">
          {t('saved.empty_body', { defaultValue: 'Tap Save on any post to keep it here for later.' })}
        </p>
      </div>
    );
  }

  // ── Populated feed ─────────────────────────────────────────────────────────
  return (
    <div data-testid="blog-saved-feed">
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
            data-testid="blog-saved-load-more"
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
