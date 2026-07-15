// Shared blog card primitives — the bento-hub cards used by the /blog index
// (Batch 2.5) and the /blog/tag/:slug hub (Pillar 2). Extracted verbatim so
// both surfaces render identical cards from one source.

import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Clock, MessageCircle, Sparkles, ThumbsUp } from 'lucide-react';

import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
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

export function MetaRow({ card, className }: { card: BlogPublicCard; className?: string }) {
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

export function Badges({ card }: { card: BlogPublicCard }) {
  const { t } = useTranslation('blog');
  if (card.visibility !== 'teaser') return null;
  return (
    <span className="inline-flex items-center rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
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

/** Standard card. */
export function PostCard({ card }: { card: BlogPublicCard }) {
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

export function GridSkeleton() {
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
