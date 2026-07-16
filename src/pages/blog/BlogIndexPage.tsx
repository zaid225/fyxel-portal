// /blog — public blog index (Track C §5; editorial feed upgrade).
//
// Chrome-free SPA route (outside Layout, like /blog/:slug). A real publishing
// feed: a masthead, a sticky "Latest" sub-header carrying tag-nav chips, a
// full-width LEAD story (large cover treatment), then a comfortable two-column
// card grid with a slim right rail on xl (popular tags + a write-a-post CTA).
// Keyset Load-more via GET /api/blog/public?after=. Imageless posts get a
// slug-derived typographic cover (see BlogCards).
//
// Degrades gracefully pre-Track-B: a 404/non-JSON list response renders the
// friendly empty state (no error wall). Tag chips + rail self-hide when the tag
// directory endpoint is absent.

import { Suspense, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Loader2, PenLine, Tag as TagIcon } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { backendFetch } from '@/lib/runners/backend-fetch';
import { parseBlogPublicCard, type BlogPublicCard } from '@/lib/schemas/blog';
import { NewsletterBox } from './engagement/NewsletterBox';
import { GridSkeleton, LeadCard, LeadSkeleton, PostCard } from './BlogCards';
import { TagChipRow, useBlogTags } from './BlogTagChips';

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

// ── Page ───────────────────────────────────────────────────────────────────────

export default function BlogIndexPage() {
  const { t } = useTranslation('blog');
  const tagsQuery = useBlogTags();
  const tags = tagsQuery.data ?? [];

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
          <Link to="/tools/ai/ai-blog-writer">
            <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
            {t('cta_short', { defaultValue: 'Write a post' })}
          </Link>
        </Button>
      </header>

      {/* Editorial hero */}
      <section className="relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-44 bg-gradient-to-b from-primary/10 to-transparent"
        />
        <div className="relative mx-auto w-full max-w-6xl px-4 py-12 md:py-16">
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="h-px w-10 bg-gradient-to-r from-primary to-transparent" />
            <span className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">
              {t('index_eyebrow', { defaultValue: 'The Fyxel Journal' })}
            </span>
          </div>
          <h1
            className="mt-4 text-balance text-5xl font-bold leading-[1.02] tracking-tight md:text-7xl"
            data-testid="blog-index-title"
          >
            {t('index_title', { defaultValue: 'Fyxel Blog' })}
          </h1>
          <p className="mt-5 max-w-[52ch] text-pretty text-lg text-muted-foreground md:text-xl">
            {t('index_tagline', {
              defaultValue: 'Ideas, guides, and field notes — written and published with Fyxel.',
            })}
          </p>
        </div>
      </section>

      {/* Sticky feed sub-header — context label + tag-nav chips. The chip row
          hides on xl where the right rail carries the tag list instead. */}
      <div className="sticky top-0 z-30 border-y bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
        <div className="mx-auto flex w-full max-w-6xl items-center gap-4 px-4 py-3">
          <span className="inline-flex shrink-0 items-center gap-2 text-sm font-semibold tracking-tight">
            <span aria-hidden="true" className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full rounded-full bg-primary/60 motion-safe:animate-ping" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-primary" />
            </span>
            {t('feed_latest', { defaultValue: 'Latest' })}
          </span>
          <TagChipRow tags={tags} className="min-w-0 xl:hidden" />
        </div>
      </div>

      <main className="mx-auto w-full max-w-6xl px-4 pb-20 pt-8">
        {query.isPending ? (
          <div className="space-y-8">
            <LeadSkeleton />
            <GridSkeleton />
          </div>
        ) : cards.length === 0 ? (
          <div
            className="flex flex-col items-center rounded-3xl border border-dashed bg-muted/20 px-6 py-20 text-center"
            data-testid="blog-index-empty"
          >
            <span
              aria-hidden="true"
              className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary ring-1 ring-inset ring-primary/20"
            >
              <PenLine className="h-6 w-6" />
            </span>
            <p className="mt-4 text-base font-medium">
              {t('index_empty', { defaultValue: 'No posts published yet — check back soon.' })}
            </p>
            <Button asChild variant="outline" size="sm" className="mt-5 gap-1.5">
              <Link to="/tools/ai/ai-blog-writer">
                <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
                {t('cta_short', { defaultValue: 'Write a post' })}
              </Link>
            </Button>
          </div>
        ) : (
          <>
            {/* Lead story — full container width for a clear top-of-feed hero. */}
            {feature ? (
              <div className="mb-10">
                <LeadCard card={feature} />
              </div>
            ) : null}

            {/* Feed + rail */}
            <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_18rem] xl:gap-10">
              <div>
                <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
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
              </div>

              {/* Slim right rail (xl+). Popular tags + a write-a-post CTA. */}
              <aside className="hidden xl:block">
                <div className="sticky top-20 flex flex-col gap-5">
                  {tags.length > 0 ? (
                    <div className="rounded-2xl border p-5">
                      <h2 className="flex items-center gap-2 text-sm font-semibold tracking-tight">
                        <TagIcon className="h-4 w-4 text-primary" aria-hidden="true" />
                        {t('rail_tags_heading', { defaultValue: 'Popular tags' })}
                      </h2>
                      <div className="mt-4 flex flex-wrap gap-2">
                        {tags.slice(0, 14).map((tag) => (
                          <Link
                            key={tag.slug}
                            to={`/blog/tag/${tag.slug}`}
                            className="inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                          >
                            {tag.name}
                          </Link>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  <div className="rounded-2xl border bg-gradient-to-br from-primary/10 to-primary/[0.03] p-5">
                    <h2 className="text-sm font-semibold tracking-tight">
                      {t('rail_write_title', { defaultValue: 'Write with Fyxel' })}
                    </h2>
                    <p className="mt-1.5 text-sm text-muted-foreground">
                      {t('rail_write_body', {
                        defaultValue: 'Turn any topic into a polished, published post in minutes.',
                      })}
                    </p>
                    <Button asChild size="sm" className="mt-4 w-full gap-1.5">
                      <Link to="/tools/ai/ai-blog-writer">
                        <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('cta_short', { defaultValue: 'Write a post' })}
                      </Link>
                    </Button>
                  </div>
                </div>
              </aside>
            </div>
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
              <Link to="/tools/ai/ai-blog-writer">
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
