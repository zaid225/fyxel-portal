// /blog/tag/:slug — public tag hub (Pillar 2). Chrome-free editorial route
// (like /blog): a bento grid of the posts sharing one tag, keyset-paginated via
// GET /api/blog/public/tag/:slug?after=. Reuses the shared bento cards.
//
// Degrades gracefully pre-P2-A: a 404 / non-JSON list renders the friendly
// empty state (no error wall), so the SPA route is safe to ship ahead of the
// Worker endpoints.

import { Suspense, useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useInfiniteQuery } from '@tanstack/react-query';
import { ArrowLeft, Loader2, PenLine, Tag as TagIcon } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { backendFetch } from '@/lib/runners/backend-fetch';
import { isValidTagSlug, parseBlogPublicCard, type BlogPublicCard } from '@/lib/schemas/blog';
import { NewsletterBox } from './engagement/NewsletterBox';
import { FeatureCard, GridSkeleton, PostCard } from './BlogCards';

const PAGE_SIZE = 12;

interface TagPage {
  items: BlogPublicCard[];
  nextCursor: string | null;
  /** Friendly tag name from the backend, when present. */
  tagName: string | null;
}

async function fetchTagPosts(slug: string, after: string | null): Promise<TagPage> {
  const qs = new URLSearchParams({ limit: String(PAGE_SIZE) });
  if (after) qs.set('after', after);
  let res: Response;
  try {
    res = await backendFetch(`/api/blog/public/tag/${encodeURIComponent(slug)}?${qs.toString()}`, {
      method: 'GET',
    });
  } catch {
    return { items: [], nextCursor: null, tagName: null };
  }
  const ct = res.headers.get('content-type') ?? '';
  // Endpoint not deployed (404 / SPA HTML fallback) → empty hub, no error wall.
  if (res.status === 404 || !ct.includes('application/json') || !res.ok) {
    return { items: [], nextCursor: null, tagName: null };
  }
  const body = (await res.json()) as { data?: unknown; items?: unknown; nextCursor?: unknown; tag?: unknown };
  const payload = (body.data ?? body) as { items?: unknown; nextCursor?: unknown; tag?: unknown };
  const rawItems = Array.isArray(payload.items) ? payload.items : [];
  const tag = payload.tag as { name?: unknown } | undefined;
  return {
    items: rawItems.map(parseBlogPublicCard).filter((c): c is BlogPublicCard => c !== null),
    nextCursor: typeof payload.nextCursor === 'string' && payload.nextCursor !== '' ? payload.nextCursor : null,
    tagName: tag && typeof tag.name === 'string' ? tag.name : null,
  };
}

export default function BlogTagHubPage() {
  const { t } = useTranslation('blog');
  const { slug = '' } = useParams<{ slug: string }>();
  const validSlug = isValidTagSlug(slug);

  const query = useInfiniteQuery({
    queryKey: ['blog', 'public', 'tag', slug],
    enabled: validSlug,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => fetchTagPosts(slug, pageParam),
    getNextPageParam: (last) => last.nextCursor,
    retry: false,
    staleTime: 60_000,
  });

  const cards = useMemo(() => (query.data ? query.data.pages.flatMap((p) => p.items) : []), [query.data]);
  const tagName = query.data?.pages.find((p) => p.tagName)?.tagName ?? slug;
  const [feature, ...rest] = cards;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 pb-2 pt-6">
        <Button asChild variant="ghost" size="sm" className="gap-1.5">
          <Link to="/blog">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            {t('back_to_blog', { defaultValue: 'All posts' })}
          </Link>
        </Button>
        <Button asChild variant="ghost" size="sm" className="gap-1.5">
          <Link to="/tools/ai/ai-blog-writer">
            <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
            {t('cta_short', { defaultValue: 'Write a post' })}
          </Link>
        </Button>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 pb-20">
        <section className="py-10 md:py-14">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            <TagIcon className="h-3.5 w-3.5" aria-hidden="true" />
            {t('tag_hub.eyebrow', { defaultValue: 'Tag' })}
          </span>
          <h1
            className="mt-3 text-balance text-4xl font-semibold tracking-tight md:text-6xl"
            data-testid="blog-tag-hub-title"
          >
            {t('tag_hub.title', { tag: tagName, defaultValue: 'Posts tagged “{tag}”' })}
          </h1>
        </section>

        {!validSlug ? (
          <div className="rounded-2xl border border-dashed px-6 py-20 text-center" data-testid="blog-tag-hub-invalid">
            <p className="text-sm text-muted-foreground">
              {t('tag_hub.invalid', { defaultValue: 'That tag doesn’t look right.' })}
            </p>
            <Button asChild variant="outline" size="sm" className="mt-4">
              <Link to="/blog">{t('back_to_blog', { defaultValue: 'All posts' })}</Link>
            </Button>
          </div>
        ) : query.isPending ? (
          <GridSkeleton />
        ) : cards.length === 0 ? (
          <div className="rounded-2xl border border-dashed px-6 py-20 text-center" data-testid="blog-tag-hub-empty">
            <p className="text-sm text-muted-foreground">
              {t('tag_hub.empty', { tag: tagName, defaultValue: 'No posts tagged “{tag}” yet — check back soon.' })}
            </p>
            <Button asChild variant="outline" size="sm" className="mt-4">
              <Link to="/blog">{t('tag_hub.browse_all', { defaultValue: 'Browse all posts' })}</Link>
            </Button>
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
                  data-testid="blog-tag-hub-load-more"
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
