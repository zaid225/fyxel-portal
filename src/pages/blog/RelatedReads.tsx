// Reader end-cap: "Related reads". Given the post's tags, fetches published
// posts for the FIRST tag that yields results (via the same public tag endpoint
// the tag hub uses), excludes the current post, and shows up to three cards
// with the shared PostCard. Entirely fail-soft — no tags, an unavailable/errored
// endpoint, or zero results renders nothing, so it never disturbs the article.
//
// Cheap by design: the fetch is deferred until the block scrolls near the
// viewport (IntersectionObserver, 200px rootMargin) — or immediately when
// IntersectionObserver is unavailable (older browsers / jsdom), so the reader
// still gets the block when they reach the end of the article.

import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';

import { backendFetch } from '@/lib/runners/backend-fetch';
import {
  isValidTagSlug,
  parseBlogPublicCard,
  unwrapBlogList,
  type BlogPublicCard,
  type BlogTag,
} from '@/lib/schemas/blog';
import { PostCard } from './BlogCards';

interface RelatedResult {
  tagName: string;
  items: BlogPublicCard[];
}

/**
 * Fetch cards for the first tag that returns usable results. Mirrors the tag
 * hub's fetch shape (backendFetch → unwrapBlogList → parseBlogPublicCard) and
 * is fully fail-soft per tag: a throw / 404 / non-JSON / empty page just moves
 * on to the next candidate, and an all-miss returns null (the block hides). The
 * candidate list is capped so a heavily-tagged post never fans out unbounded.
 */
async function fetchRelated(tags: BlogTag[], excludeSlug: string): Promise<RelatedResult | null> {
  for (const tag of tags) {
    let res: Response;
    try {
      res = await backendFetch(`/api/blog/public/tag/${encodeURIComponent(tag.slug)}?limit=6`, {
        method: 'GET',
      });
    } catch {
      continue;
    }
    const ct = res.headers.get('content-type') ?? '';
    if (res.status === 404 || !ct.includes('application/json') || !res.ok) continue;
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      continue;
    }
    const { items: raw } = unwrapBlogList(body);
    const items = raw
      .map(parseBlogPublicCard)
      .filter((c): c is BlogPublicCard => c !== null)
      .filter((c) => c.slug !== excludeSlug)
      .slice(0, 3);
    if (items.length > 0) return { tagName: tag.name, items };
  }
  return null;
}

/** Ref + a one-shot "has entered the viewport" flag (fail-open without IO). */
function useInViewOnce(): [React.RefObject<HTMLDivElement | null>, boolean] {
  const ref = useRef<HTMLDivElement | null>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    if (inView) return;
    if (typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const el = ref.current;
    if (!el) {
      setInView(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          io.disconnect();
        }
      },
      { rootMargin: '200px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [inView]);
  return [ref, inView];
}

export function RelatedReads({ tags, excludeSlug }: { tags: BlogTag[]; excludeSlug: string }) {
  const { t } = useTranslation('blog');
  const [sentinelRef, inView] = useInViewOnce();

  // Only well-formed tag slugs are fetchable; cap the fan-out at four candidates.
  const candidates = useMemo(
    () => tags.filter((tag) => isValidTagSlug(tag.slug)).slice(0, 4),
    [tags],
  );

  const query = useQuery({
    queryKey: ['blog', 'public', 'related', excludeSlug, candidates.map((c) => c.slug).join(',')],
    enabled: inView && candidates.length > 0,
    queryFn: () => fetchRelated(candidates, excludeSlug),
    retry: false,
    staleTime: 300_000,
  });

  // No fetchable tags → nothing to observe or render.
  if (candidates.length === 0) return null;

  const data = query.data;
  // Until we have results, render only the (invisible) sentinel so scrolling
  // near the end triggers the deferred fetch. A resolved-empty result keeps the
  // sentinel — the block simply never appears (no empty state).
  if (!data) {
    return <div ref={sentinelRef} aria-hidden="true" data-testid="blog-related-sentinel" />;
  }

  return (
    <section className="mx-auto mt-16 w-full max-w-5xl px-4" data-testid="blog-related-reads">
      <div className="mb-5 flex items-center gap-3">
        <span
          aria-hidden="true"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary ring-1 ring-inset ring-primary/20"
        >
          <Sparkles className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h2 className="text-2xl font-semibold tracking-tight">
            {t('related_heading', { defaultValue: 'Related reads' })}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t('related_more_on_tag', { tag: data.tagName, defaultValue: 'More on {tag}' })}
          </p>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {data.items.map((card) => (
          <PostCard key={card.slug} card={card} />
        ))}
      </div>
    </section>
  );
}
