// Shared blog card primitives — the bento-hub cards used by the /blog index
// (Batch 2.5) and the /blog/tag/:slug hub (Pillar 2). Extracted verbatim so
// both surfaces render identical cards from one source.

import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight, Clock, MessageCircle, Sparkles, ThumbsUp } from 'lucide-react';

import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { TruncateWithTooltip } from '@/components/blog/TruncateWithTooltip';
import type { BlogPublicCard } from '@/lib/schemas/blog';

export function CountChips({ card }: { card: BlogPublicCard }) {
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

export function MetaRow({
  card,
  className,
  onDark = false,
}: {
  card: BlogPublicCard;
  className?: string;
  /** Feature card overlays a photo — style the author link for legibility. */
  onDark?: boolean;
}) {
  const { t, i18n } = useTranslation('blog');
  // Prefer the explicit authorUsername (links to the author page); fall back to
  // the embedded author.username for the display name.
  const username = card.authorUsername?.trim() || card.author?.username?.trim() || null;
  const authorName = card.author?.username?.trim() || username || t('anonymous', { defaultValue: 'Anonymous' });
  const postCount = card.authorPostCount;
  const date = card.publishedAt ? new Date(card.publishedAt) : null;
  const dateLabel =
    date && !Number.isNaN(date.getTime())
      ? date.toLocaleDateString(i18n.language, { year: 'numeric', month: 'short', day: 'numeric' })
      : null;
  return (
    <div className={cn('flex flex-wrap items-center gap-x-3 gap-y-1 text-xs', className)}>
      {/* Author chip → author page. `relative z-20` lifts it above the card's
          stretched overlay link so its own click wins (nested-link safe). */}
      {card.authorUsername ? (
        <Link
          to={`/blog/author/${card.authorUsername}`}
          className={cn(
            'relative z-20 inline-flex items-center gap-1.5 font-medium underline-offset-2 hover:underline',
            onDark ? 'text-white' : 'hover:text-primary',
          )}
          data-testid="blog-card-author"
        >
          <span>{authorName}</span>
          {typeof postCount === 'number' && postCount > 0 ? (
            <span
              className={cn(
                'rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums',
                onDark ? 'bg-white/15 ring-1 ring-inset ring-white/25' : 'bg-primary/10 text-primary',
              )}
            >
              {t('author_post_count', { count: postCount, defaultValue: '{count, plural, one {# post} other {# posts}}' })}
            </span>
          ) : null}
        </Link>
      ) : (
        <span className="font-medium">{authorName}</span>
      )}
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

/**
 * Teaser badge. On a card surface it uses the brand accent-chip motif (theme
 * tokens); the `onImage` variant switches to the glass treatment the sibling
 * "Featured" badge uses so it stays legible over a cover photo in any theme.
 */
export function Badges({ card, onImage = false }: { card: BlogPublicCard; onImage?: boolean }) {
  const { t } = useTranslation('blog');
  if (card.visibility !== 'teaser') return null;
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide',
        onImage
          ? 'bg-white/15 text-white ring-1 ring-inset ring-white/25 backdrop-blur'
          : 'bg-primary/10 text-primary ring-1 ring-inset ring-primary/20',
      )}
    >
      {t('teaser_badge', { defaultValue: 'Teaser' })}
    </span>
  );
}

/** Feature card — overlaid title on the cover (the newest / hero post). */
export function FeatureCard({ card }: { card: BlogPublicCard }) {
  const { t } = useTranslation('blog');
  const cover = card.images[0] ?? null;
  const tint = cover?.color ?? null;
  return (
    <div
      className="group relative flex min-h-[22rem] flex-col justify-end overflow-hidden rounded-3xl border shadow-sm transition-all duration-300 hover:-translate-y-1.5 hover:shadow-2xl focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background sm:col-span-2 lg:row-span-2"
      style={tint ? { backgroundColor: tint } : undefined}
      data-testid="blog-index-card"
    >
      {/* Stretched overlay link — whole card navigates to the post; nested
          interactive children (author chip) opt out via a higher z-index. */}
      <Link to={`/blog/${card.slug}`} className="absolute inset-0 z-10 focus:outline-none" aria-label={card.title}>
        <span className="sr-only">{card.title}</span>
      </Link>
      {cover ? (
        <img
          src={cover.url}
          alt=""
          loading="eager"
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
        />
      ) : (
        <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-br from-primary/30 via-muted to-background" />
      )}
      <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
      {/* Micro-interaction: a glass "open" affordance that lifts in on hover. */}
      <span
        aria-hidden="true"
        className="absolute right-5 top-5 z-10 flex h-10 w-10 translate-y-1 items-center justify-center rounded-full bg-white/15 text-white opacity-0 ring-1 ring-inset ring-white/25 backdrop-blur transition-all duration-300 group-hover:translate-y-0 group-hover:opacity-100"
      >
        <ArrowUpRight className="h-5 w-5" />
      </span>
      <div className="relative z-10 flex flex-col gap-3 p-6 text-white md:p-7">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ring-1 ring-inset ring-white/25 backdrop-blur">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            {t('featured_badge', { defaultValue: 'Featured' })}
          </span>
          <Badges card={card} onImage />
        </div>
        <h2 className="text-balance text-2xl font-bold leading-tight tracking-tight md:text-4xl">
          {card.title}
        </h2>
        {card.excerpt ? (
          <p className="line-clamp-2 max-w-2xl text-pretty text-sm text-white/80">{card.excerpt}</p>
        ) : null}
        <div className="flex items-center justify-between gap-3 text-white/85">
          <MetaRow card={card} onDark />
          <span className="text-white/85">
            <CountChips card={card} />
          </span>
        </div>
      </div>
    </div>
  );
}

/** Standard card. */
export function PostCard({ card }: { card: BlogPublicCard }) {
  const cover = card.images[0] ?? null;
  const tint = cover?.color ?? null;
  return (
    <div
      className="group relative flex flex-col overflow-hidden rounded-3xl border bg-card text-card-foreground shadow-sm transition-all duration-300 hover:-translate-y-1.5 hover:border-primary/30 hover:shadow-lg focus-within:ring-2 focus-within:ring-ring"
      data-testid="blog-index-card"
    >
      {/* Stretched overlay link (see FeatureCard). */}
      <Link to={`/blog/${card.slug}`} className="absolute inset-0 z-10 focus:outline-none" aria-label={card.title}>
        <span className="sr-only">{card.title}</span>
      </Link>
      <div className="relative aspect-[16/9] w-full overflow-hidden" style={tint ? { backgroundColor: tint } : undefined}>
        {cover ? (
          <img
            src={cover.thumbUrl ?? cover.url}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.05]"
          />
        ) : (
          <div aria-hidden="true" className="h-full w-full bg-gradient-to-br from-primary/20 via-muted to-muted" />
        )}
        {card.visibility === 'teaser' ? (
          <div className="absolute left-3 top-3">
            <Badges card={card} onImage={Boolean(cover)} />
          </div>
        ) : null}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-5">
        <h2 className="flex items-start justify-between gap-2 text-balance text-lg font-semibold leading-snug tracking-tight transition-colors group-hover:text-primary">
          <TruncateWithTooltip as="span" lines={2} className="min-w-0" text={card.title} />
          <ArrowUpRight
            className="mt-0.5 h-4 w-4 shrink-0 -translate-x-1 text-primary opacity-0 transition-all duration-300 group-hover:translate-x-0 group-hover:opacity-100"
            aria-hidden="true"
          />
        </h2>
        {card.excerpt ? (
          <p className="line-clamp-2 text-pretty text-sm text-muted-foreground">{card.excerpt}</p>
        ) : null}
        <div className="mt-auto flex items-center justify-between gap-3 pt-3 text-muted-foreground">
          <MetaRow card={card} />
          <CountChips card={card} />
        </div>
      </div>
    </div>
  );
}

export function GridSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3" data-testid="blog-index-skeleton">
      <Skeleton className="h-[22rem] rounded-3xl sm:col-span-2 lg:row-span-2" />
      <Skeleton className="h-64 rounded-3xl" />
      <Skeleton className="h-64 rounded-3xl" />
      <Skeleton className="h-64 rounded-3xl" />
      <Skeleton className="h-64 rounded-3xl" />
    </div>
  );
}
