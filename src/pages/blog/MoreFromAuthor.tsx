// Reader end-cap: "More from {author}". Reuses the public author endpoint
// (getBlogAuthorPage) to surface up to three OTHER published posts by the same
// author, rendered with the shared PostCard. Entirely fail-soft — no username,
// a missing/errored endpoint, or an author with no other posts renders nothing,
// so it never disturbs the article above it.

import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { UserRound } from 'lucide-react';

import { getBlogAuthorPage } from '@/pages/tools/ai/blog-writer/blog-api';
import { PostCard } from './BlogCards';

export function MoreFromAuthor({
  username,
  displayLabel,
  excludeSlug,
}: {
  /** The author's CLAIMED handle (fetch key + author-page URLs). */
  username: string | null;
  /** The post's display label ("Zaid Ansari") — preferred for the heading. */
  displayLabel?: string | null;
  excludeSlug: string;
}) {
  const { t } = useTranslation('blog');

  const query = useQuery({
    queryKey: ['blog', 'public', 'author-more', username],
    enabled: typeof username === 'string' && username.length > 0,
    queryFn: () => getBlogAuthorPage(username as string, null, 4),
    retry: false,
    staleTime: 60_000,
  });

  if (!username) return null;

  const items = (query.data?.items ?? []).filter((c) => c.slug !== excludeSlug).slice(0, 3);
  if (items.length === 0) return null;

  // The author API falls back to the handle when no display name is stored —
  // treat a handle-equal displayName as absent so the post's own label wins
  // ("More from Zaid Ansari", not "More from zaid786").
  const apiName = query.data?.author?.displayName?.trim() || null;
  const authorName =
    (apiName && apiName.toLowerCase() !== username.toLowerCase() ? apiName : null) ||
    displayLabel?.trim() ||
    `@${username}`;

  return (
    <section className="mx-auto mt-16 w-full max-w-5xl px-4" data-testid="blog-more-from-author">
      <div className="mb-5 flex items-center gap-3">
        <span
          aria-hidden="true"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary ring-1 ring-inset ring-primary/20"
        >
          <UserRound className="h-5 w-5" />
        </span>
        <h2 className="text-2xl font-semibold tracking-tight">
          {t('more_from_author', { author: authorName, defaultValue: 'More from {author}' })}
        </h2>
      </div>
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((card) => (
          <PostCard key={card.slug} card={card} />
        ))}
      </div>
    </section>
  );
}
