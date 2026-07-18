// Tag navigation chips shared by the /blog feed sub-header and the tag-hub
// header. Sourced from the tag directory (GET /api/blog/public/tags) via
// useBlogTags — a feature-detected read that degrades to nothing when the
// backend route is absent (the query simply errors → callers render null). The
// chips NAVIGATE to tag hubs (/blog/tag/:slug); they never filter in place (the
// list payload carries no per-card tags).

import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';

import { cn } from '@/lib/utils';
import { listBlogTags } from '@/pages/tools/ai/blog-writer/blog-api';
import type { BlogTag } from '@/lib/schemas/blog';

/** Cached tag directory read (5-min stale). Never retries — missing backend
 *  surfaces as an error state the caller treats as "no chips". */
export function useBlogTags(limit = 30) {
  return useQuery({
    queryKey: ['blog', 'public', 'tags', limit],
    queryFn: () => listBlogTags(limit),
    retry: false,
    staleTime: 300_000,
  });
}

function chipClass(active: boolean): string {
  return cn(
    'inline-flex shrink-0 items-center rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
    // Warm palette: inactive chips read tan bg / brown text / tan border; the
    // active (current) chip fills with the deep-brown accent (see index.css).
    active ? 'blog-chip-active' : 'blog-chip',
  );
}

/**
 * A horizontal, scrollable row of tag chips with an "All" chip that returns to
 * the full feed. `activeSlug` highlights the current tag on the tag hub.
 */
export function TagChipRow({
  tags,
  activeSlug,
  className,
}: {
  tags: BlogTag[];
  activeSlug?: string;
  className?: string;
}) {
  const { t } = useTranslation('blog');
  if (tags.length === 0) return null;
  return (
    <div
      className={cn('flex items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden', className)}
      data-testid="blog-tag-chips"
    >
      <Link to="/blog" className={chipClass(!activeSlug)}>
        {t('feed_all', { defaultValue: 'All' })}
      </Link>
      {tags.map((tag) => (
        <Link key={tag.slug} to={`/blog/tag/${tag.slug}`} className={chipClass(tag.slug === activeSlug)}>
          {tag.name}
        </Link>
      ))}
    </div>
  );
}
