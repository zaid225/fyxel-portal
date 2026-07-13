// /blog — public blog index (Track C §5).
//
// Chrome-free SPA route (outside Layout, like /blog/:slug). Distinctive
// bento-ish card grid: the newest post takes a double-width feature cell on
// large screens, the rest flow as standard cards with a hover lift. Cover
// thumbs paint a dominant-color placeholder tint from `images[0].color`
// while the photo loads. Keyset Load-more via GET /api/blog/public?after=.
//
// Degrades gracefully pre-Track-B: a 404/non-JSON list response renders the
// friendly empty state (no error wall).

import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Loader2, MessageCircle, PenLine, ThumbsUp } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { backendFetch } from '@/lib/runners/backend-fetch';
import { parseBlogPublicCard, type BlogPublicCard } from '@/lib/schemas/blog';

const PAGE_SIZE = 12;

interface BlogListPage {
  items: BlogPublicCard[];
  nextCursor: string | null;
}

async function fetchPublicList(after: string | null): Promise<BlogListPage> {
  const qs = new URLSearchParams({ limit: String(PAGE_SIZE) });
  if (after) qs.set('after', after);
  let res: Response;
  try {
    res = await backendFetch(`/api/blog/public?${qs.toString()}`, { method: 'GET' });
  } catch {
    return { items: [], nextCursor: null };
  }
  const ct = res.headers.get('content-type') ?? '';
  // Track B not deployed (404 / SPA HTML fallback) → empty index, no error.
  if (res.status === 404 || !ct.includes('application/json') || !res.ok) {
    return { items: [], nextCursor: null };
  }
  const body = (await res.json()) as { data?: unknown; items?: unknown; nextCursor?: unknown };
  const payload = (body.data ?? body) as { items?: unknown; nextCursor?: unknown };
  const rawItems = Array.isArray(payload.items) ? payload.items : [];
  return {
    items: rawItems.map(parseBlogPublicCard).filter((c): c is BlogPublicCard => c !== null),
    nextCursor: typeof payload.nextCursor === 'string' && payload.nextCursor !== '' ? payload.nextCursor : null,
  };
}

// ── Card ───────────────────────────────────────────────────────────────────

function CardCover({ card, featured }: { card: BlogPublicCard; featured: boolean }) {
  const cover = card.images[0] ?? null;
  const tint = cover?.color ?? null;
  return (
    <div
      className={`w-full overflow-hidden ${featured ? 'aspect-[16/8]' : 'aspect-[16/9]'}`}
      style={tint ? { backgroundColor: tint } : undefined}
    >
      {cover ? (
        <img
          src={cover.thumbUrl ?? cover.url}
          alt=""
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      ) : (
        <div aria-hidden="true" className="h-full w-full bg-gradient-to-br from-primary/15 via-muted to-muted" />
      )}
    </div>
  );
}

function PostCard({ card, featured }: { card: BlogPublicCard; featured: boolean }) {
  const { t, i18n } = useTranslation('blog');
  const authorName = card.author?.username?.trim() || t('anonymous', { defaultValue: 'Anonymous' });
  const date = card.publishedAt ? new Date(card.publishedAt) : null;
  const dateLabel =
    date && !Number.isNaN(date.getTime())
      ? date.toLocaleDateString(i18n.language, { year: 'numeric', month: 'short', day: 'numeric' })
      : null;
  return (
    <Link
      to={`/blog/${card.slug}`}
      className={`group flex flex-col overflow-hidden rounded-xl border bg-card text-card-foreground shadow-sm transition-all duration-200 hover:-translate-y-1 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
        featured ? 'sm:col-span-2' : ''
      }`}
      data-testid="blog-index-card"
    >
      <CardCover card={card} featured={featured} />
      <div className="flex flex-1 flex-col gap-2 p-5">
        <h2 className={`text-balance font-semibold leading-snug tracking-tight ${featured ? 'text-2xl' : 'text-lg'}`}>
          {card.title}
        </h2>
        {card.excerpt ? (
          <p className={`text-pretty text-sm text-muted-foreground ${featured ? 'line-clamp-3' : 'line-clamp-2'}`}>
            {card.excerpt}
          </p>
        ) : null}
        <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-3 text-xs text-muted-foreground">
          <span className="font-medium text-foreground/80">{authorName}</span>
          {dateLabel ? (
            <>
              <span aria-hidden="true">·</span>
              <time dateTime={card.publishedAt ?? undefined}>{dateLabel}</time>
            </>
          ) : null}
          <span className="ml-auto inline-flex items-center gap-3">
            <span
              className="inline-flex items-center gap-1"
              aria-label={t('aria_likes', { count: card.counts.likes, defaultValue: '{count} likes' })}
            >
              <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="tabular-nums">{card.counts.likes}</span>
            </span>
            <span
              className="inline-flex items-center gap-1"
              aria-label={t('aria_comments', { count: card.counts.comments, defaultValue: '{count} comments' })}
            >
              <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="tabular-nums">{card.counts.comments}</span>
            </span>
          </span>
        </div>
      </div>
    </Link>
  );
}

function GridSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3" data-testid="blog-index-skeleton">
      <Skeleton className="h-72 rounded-xl sm:col-span-2" />
      <Skeleton className="h-72 rounded-xl" />
      <Skeleton className="h-64 rounded-xl" />
      <Skeleton className="h-64 rounded-xl" />
      <Skeleton className="h-64 rounded-xl" />
    </div>
  );
}

// ── Page ───────────────────────────────────────────────────────────────────

export default function BlogIndexPage() {
  const { t } = useTranslation('blog');

  const query = useInfiniteQuery({
    queryKey: ['blog', 'public', 'index'],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => fetchPublicList(pageParam),
    getNextPageParam: (last) => last.nextCursor,
    retry: false,
    staleTime: 60_000,
  });

  const cards = useMemo(() => (query.data ? query.data.pages.flatMap((p) => p.items) : []), [query.data]);

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Minimal masthead (chrome-free route — no app Layout) */}
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 pb-2 pt-6">
        <p className="text-sm font-semibold tracking-tight">{t('brand', { defaultValue: 'Fyxel Blog' })}</p>
        <Button asChild variant="ghost" size="sm" className="gap-1.5">
          <Link to="/tools/ai/blog-writer">
            <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
            {t('cta_short', { defaultValue: 'Write a post' })}
          </Link>
        </Button>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 pb-20">
        <section className="py-10 md:py-14">
          <h1 className="text-balance text-4xl font-semibold tracking-tight md:text-5xl" data-testid="blog-index-title">
            {t('index_title', { defaultValue: 'Fyxel Blog' })}
          </h1>
          <p className="mt-3 max-w-[60ch] text-pretty text-muted-foreground">
            {t('index_subtitle', { defaultValue: 'Stories and guides published with the Fyxel blog writer.' })}
          </p>
        </section>

        {query.isPending ? (
          <GridSkeleton />
        ) : cards.length === 0 ? (
          <div className="rounded-xl border border-dashed px-6 py-20 text-center" data-testid="blog-index-empty">
            <p className="text-sm text-muted-foreground">
              {t('index_empty', { defaultValue: 'No posts published yet — check back soon.' })}
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3" data-testid="blog-index-grid">
              {cards.map((card, i) => (
                <PostCard key={card.slug} card={card} featured={i === 0} />
              ))}
            </div>
            {query.hasNextPage ? (
              <div className="mt-10 flex justify-center">
                <Button
                  variant="outline"
                  className="gap-2"
                  onClick={() => void query.fetchNextPage()}
                  disabled={query.isFetchingNextPage}
                  data-testid="blog-index-load-more"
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
      </main>

      <footer className="border-t bg-muted/30">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-8">
          <p className="text-sm text-muted-foreground">{t('powered_by', { defaultValue: 'Powered by Fyxel' })}</p>
          <Button asChild variant="outline" size="sm" className="gap-2">
            <Link to="/tools/ai/blog-writer">
              <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
              {t('cta', { defaultValue: 'Write your own with the Fyxel AI Blog Writer' })}
            </Link>
          </Button>
        </div>
      </footer>
    </div>
  );
}
