// /blog — public blog index (Track C §5, editorial upgrade Track C2).
//
// Chrome-free SPA route (outside Layout, like /blog/:slug). Distinctive
// editorial bento grid: the newest post takes a tall double-cell feature on
// large screens with an overlaid title on its cover; the rest flow as cards
// with a dominant-color placeholder tint, author chip, read-time + teaser
// badges, engagement counts, and a hover lift. A newsletter box anchors the
// footer next to the "Powered by Fyxel" CTA. Keyset Load-more via
// GET /api/blog/public?after=.
//
// Degrades gracefully pre-Track-B: a 404/non-JSON list response renders the
// friendly empty state (no error wall).

import { Suspense, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Clock, Loader2, MessageCircle, PenLine, Sparkles, ThumbsUp } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { backendFetch } from '@/lib/runners/backend-fetch';
import { parseBlogPublicCard, type BlogPublicCard } from '@/lib/schemas/blog';
import { NewsletterBox } from './engagement/NewsletterBox';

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

// ── Small pieces ─────────────────────────────────────────────────────────────

function CountChips({ card }: { card: BlogPublicCard }) {
  const { t } = useTranslation('blog');
  return (
    <span className="inline-flex items-center gap-3">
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
  );
}

function MetaRow({ card, className }: { card: BlogPublicCard; className?: string }) {
  const { t, i18n } = useTranslation('blog');
  const authorName = card.author?.username?.trim() || t('anonymous', { defaultValue: 'Anonymous' });
  const date = card.publishedAt ? new Date(card.publishedAt) : null;
  const dateLabel =
    date && !Number.isNaN(date.getTime())
      ? date.toLocaleDateString(i18n.language, { year: 'numeric', month: 'short', day: 'numeric' })
      : null;
  return (
    <div className={cn('flex flex-wrap items-center gap-x-3 gap-y-1 text-xs', className)}>
      <span className="font-medium">{authorName}</span>
      {dateLabel ? (
        <>
          <span aria-hidden="true">·</span>
          <time dateTime={card.publishedAt ?? undefined}>{dateLabel}</time>
        </>
      ) : null}
      {typeof card.readMinutes === 'number' && card.readMinutes > 0 ? (
        <>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            {t('read_time', { count: card.readMinutes, defaultValue: '{count} min read' })}
          </span>
        </>
      ) : null}
    </div>
  );
}

function Badges({ card }: { card: BlogPublicCard }) {
  const { t } = useTranslation('blog');
  if (card.visibility !== 'teaser') return null;
  return (
    <span className="inline-flex items-center rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
      {t('teaser_badge', { defaultValue: 'Teaser' })}
    </span>
  );
}

// ── Feature card (overlaid title on the cover) ─────────────────────────────────

function FeatureCard({ card }: { card: BlogPublicCard }) {
  const { t } = useTranslation('blog');
  const cover = card.images[0] ?? null;
  const tint = cover?.color ?? null;
  return (
    <Link
      to={`/blog/${card.slug}`}
      className="group relative flex min-h-[20rem] flex-col justify-end overflow-hidden rounded-2xl border shadow-sm transition-all duration-200 hover:-translate-y-1 hover:shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:col-span-2 lg:row-span-2"
      style={tint ? { backgroundColor: tint } : undefined}
      data-testid="blog-index-card"
    >
      {cover ? (
        <img
          src={cover.url}
          alt=""
          loading="eager"
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
        />
      ) : (
        <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-br from-primary/25 via-muted to-background" />
      )}
      {/* Legibility scrim */}
      <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
      <div className="relative z-10 flex flex-col gap-3 p-6 text-white">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide backdrop-blur">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            {t('featured_badge', { defaultValue: 'Featured' })}
          </span>
          <Badges card={card} />
        </div>
        <h2 className="text-balance text-2xl font-semibold leading-tight tracking-tight md:text-3xl">
          {card.title}
        </h2>
        {card.excerpt ? (
          <p className="line-clamp-2 max-w-2xl text-pretty text-sm text-white/80">{card.excerpt}</p>
        ) : null}
        <div className="flex items-center justify-between gap-3 text-white/85">
          <MetaRow card={card} />
          <span className="text-white/85">
            <CountChips card={card} />
          </span>
        </div>
      </div>
    </Link>
  );
}

// ── Standard card ──────────────────────────────────────────────────────────────

function PostCard({ card }: { card: BlogPublicCard }) {
  const cover = card.images[0] ?? null;
  const tint = cover?.color ?? null;
  return (
    <Link
      to={`/blog/${card.slug}`}
      className="group flex flex-col overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-sm transition-all duration-200 hover:-translate-y-1 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      data-testid="blog-index-card"
    >
      <div className="aspect-[16/9] w-full overflow-hidden" style={tint ? { backgroundColor: tint } : undefined}>
        {cover ? (
          <img
            src={cover.thumbUrl ?? cover.url}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
          />
        ) : (
          <div aria-hidden="true" className="h-full w-full bg-gradient-to-br from-primary/15 via-muted to-muted" />
        )}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-5">
        <div className="flex items-center gap-2">
          <Badges card={card} />
        </div>
        <h2 className="text-balance text-lg font-semibold leading-snug tracking-tight">{card.title}</h2>
        {card.excerpt ? (
          <p className="line-clamp-2 text-pretty text-sm text-muted-foreground">{card.excerpt}</p>
        ) : null}
        <div className="mt-auto flex items-center justify-between gap-3 pt-3 text-muted-foreground">
          <MetaRow card={card} />
          <CountChips card={card} />
        </div>
      </div>
    </Link>
  );
}

function GridSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3" data-testid="blog-index-skeleton">
      <Skeleton className="h-80 rounded-2xl sm:col-span-2 lg:row-span-2" />
      <Skeleton className="h-64 rounded-2xl" />
      <Skeleton className="h-64 rounded-2xl" />
      <Skeleton className="h-64 rounded-2xl" />
      <Skeleton className="h-64 rounded-2xl" />
    </div>
  );
}

// ── Page ───────────────────────────────────────────────────────────────────────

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
  const [feature, ...rest] = cards;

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
          <h1 className="text-balance text-4xl font-semibold tracking-tight md:text-6xl" data-testid="blog-index-title">
            {t('index_title', { defaultValue: 'Fyxel Blog' })}
          </h1>
          <p className="mt-4 max-w-[60ch] text-pretty text-lg text-muted-foreground">
            {t('index_tagline', {
              defaultValue: 'Ideas, guides, and field notes — written and published with Fyxel.',
            })}
          </p>
        </section>

        {query.isPending ? (
          <GridSkeleton />
        ) : cards.length === 0 ? (
          <div className="rounded-2xl border border-dashed px-6 py-20 text-center" data-testid="blog-index-empty">
            <p className="text-sm text-muted-foreground">
              {t('index_empty', { defaultValue: 'No posts published yet — check back soon.' })}
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {feature ? <FeatureCard card={feature} /> : null}
              {rest.map((card) => (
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
        <div className="mx-auto grid w-full max-w-6xl gap-8 px-4 py-12 md:grid-cols-2 md:items-center">
          {/* Newsletter — route-lazy 'blog-community' namespace, own Suspense. */}
          <Suspense fallback={<Skeleton className="h-32 rounded-xl" />}>
            <NewsletterBox />
          </Suspense>
          <div className="flex flex-col items-start gap-3 md:items-end">
            <p className="text-sm text-muted-foreground">{t('powered_by', { defaultValue: 'Powered by Fyxel' })}</p>
            <Button asChild variant="outline" size="sm" className="gap-2">
              <Link to="/tools/ai/blog-writer">
                <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
                {t('cta', { defaultValue: 'Write your own with the Fyxel AI Blog Writer' })}
              </Link>
            </Button>
          </div>
        </div>
      </footer>
    </div>
  );
}
