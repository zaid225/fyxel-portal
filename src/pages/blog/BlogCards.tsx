// Shared blog card primitives — the editorial feed cards used by the /blog
// index, the /blog/tag/:slug hub, the /blog/author/:username page, and (via the
// CoverArt primitive) the author's "My posts" management view. Extracted so
// every surface renders one card system from a single source.
//
// Signature element: a slug-derived TYPOGRAPHIC COVER. Posts published without a
// cover image get a deterministic gradient keyed off the slug/title plus a large
// monogram — a dev.to-style generated cover that keeps an imageless feed looking
// intentional instead of empty. Cards are single stretched-link targets; the one
// nested interactive child (the author chip) opts out with a higher z-index.

import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight, Clock, MessageCircle, Sparkles, ThumbsUp, type LucideIcon } from 'lucide-react';

import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { hashSeed, identityColor } from '@/lib/avatar-color';
import { TruncateWithTooltip } from '@/components/blog/TruncateWithTooltip';
import type { BlogPublicCard } from '@/lib/schemas/blog';

// ── Typographic cover (imageless fallback) ──────────────────────────────────

/** A minimal cover image shape the card + management surfaces both satisfy. */
export interface CoverImageLike {
  url: string;
  thumbUrl?: string | null;
  color?: string | null;
  alt?: string;
}

/**
 * A deterministic two-stop gradient derived from a post's slug/title. Hue is the
 * only variable — saturation/lightness are fixed so every generated cover reads
 * as part of one family and stays legible under a white monogram in any theme
 * (it is decorative colored art, same spirit as the Unsplash `color` tint).
 */
export function coverGradient(seed: string): { backgroundImage: string } {
  const h = hashSeed(seed || 'fyxel') % 360;
  const h2 = (h + 42) % 360;
  return { backgroundImage: `linear-gradient(135deg, hsl(${h} 58% 48%), hsl(${h2} 64% 38%))` };
}

/**
 * A SOLID fill for an avatar disc that overlaps a coverGradient banner (author
 * page): cohesive (same hue family) yet distinct (flat + notably darker than the
 * banner's 48%→38% L) so it never camouflages into the gradient, with white
 * initials legible on it in any theme.
 *
 * Delegates to the shared {@link identityColor} so the author-page disc is the
 * SAME identity system as every other initials fallback (header chip, comments,
 * writer preview). Kept as a named export for the author-page call site.
 */
export function coverSolid(seed: string): { backgroundColor: string } {
  return identityColor(seed);
}

/** First grapheme of the title, uppercased — the generated-cover monogram. */
function monogramOf(title: string): string {
  return (Array.from(title.trim())[0] ?? '·').toUpperCase();
}

/**
 * Pick a post's cover image: the HERO (sectionId null) when present, else the
 * first stored image, else null.
 *
 * Mirrors the Worker's own `coverUrlOf` so a card and its published page agree
 * on which photo represents the post — picking `images[0]` blindly shows a
 * mid-article image whenever the hero is not stored first.
 */
export function coverOf(images: readonly CoverImageLike[] | null | undefined): CoverImageLike | null {
  if (!images || images.length === 0) return null;
  return images.find((i) => (i as { sectionId?: string | null }).sectionId == null) ?? images[0] ?? null;
}

/**
 * Cover art for a card: the post's image when present, otherwise a generated
 * typographic cover (gradient + monogram). Always decorative (empty alt / aria
 * hidden) — the title is the accessible label via the card's stretched link.
 */
export function CoverArt({
  seed,
  title,
  image,
  eager = false,
  className,
}: {
  seed: string;
  title: string;
  image: CoverImageLike | null;
  eager?: boolean;
  className?: string;
}) {
  if (image) {
    return (
      <div
        className={cn('overflow-hidden', className)}
        style={image.color ? { backgroundColor: image.color } : undefined}
      >
        <img
          src={image.thumbUrl ?? image.url}
          alt=""
          loading={eager ? 'eager' : 'lazy'}
          className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]"
        />
      </div>
    );
  }
  return (
    <div
      aria-hidden="true"
      className={cn('relative flex items-center justify-center overflow-hidden', className)}
      style={coverGradient(seed)}
    >
      {/* Soft radial highlight so the flat gradient gains depth. */}
      <span className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_120%_at_20%_0%,rgba(255,255,255,0.28),transparent_55%)]" />
      <span className="select-none font-black leading-none text-white/90 drop-shadow-sm [font-size:clamp(3rem,18cqw,7rem)]">
        {monogramOf(title)}
      </span>
      <Sparkles className="absolute bottom-3 right-3 h-4 w-4 text-white/60" />
    </div>
  );
}

// ── Meta pieces ─────────────────────────────────────────────────────────────

export function CountChips({ card }: { card: BlogPublicCard }) {
  const { t } = useTranslation('blog');
  if (card.counts.likes <= 0 && card.counts.comments <= 0) return null;
  return (
    <span className="inline-flex items-center gap-3">
      {card.counts.likes > 0 ? (
        <span
          className="inline-flex items-center gap-1"
          aria-label={t('aria_likes', { count: card.counts.likes, defaultValue: '{count} likes' })}
        >
          <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="tabular-nums">{card.counts.likes}</span>
        </span>
      ) : null}
      {card.counts.comments > 0 ? (
        <span
          className="inline-flex items-center gap-1"
          aria-label={t('aria_comments', { count: card.counts.comments, defaultValue: '{count} comments' })}
        >
          <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="tabular-nums">{card.counts.comments}</span>
        </span>
      ) : null}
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
  /** Lead card overlays a photo — style the author link for legibility. */
  onDark?: boolean;
}) {
  const { t, i18n } = useTranslation('blog');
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
          {/* Author avatar (users.avatar_url ← Clerk image_url via sync/webhook);
              identity-color disc fallback while no Clerk URL is stored yet. */}
          {card.author?.avatarUrl ? (
            <img
              src={card.author.avatarUrl}
              alt=""
              width={18}
              height={18}
              loading="lazy"
              className="h-[18px] w-[18px] shrink-0 rounded-full object-cover"
            />
          ) : (
            <span
              aria-hidden="true"
              style={identityColor(card.authorUsername)}
              className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full text-[9px] font-bold text-white"
            >
              {(authorName || '?').slice(0, 1).toUpperCase()}
            </span>
          )}
          <span>{authorName}</span>
          {typeof postCount === 'number' && postCount > 0 ? (
            <span
              className={cn(
                'rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums',
                onDark ? 'bg-white/15 ring-1 ring-inset ring-white/25' : 'blog-chip',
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
 * tokens); the `onImage` variant switches to the glass treatment so it stays
 * legible over a cover (photo or generated gradient) in any theme.
 */
export function Badges({ card, onImage = false }: { card: BlogPublicCard; onImage?: boolean }) {
  const { t } = useTranslation('blog');
  if (card.visibility !== 'teaser') return null;
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide',
        onImage
          ? 'bg-black/35 text-white ring-1 ring-inset ring-white/25 backdrop-blur'
          : 'bg-primary/10 text-primary ring-1 ring-inset ring-primary/20',
      )}
    >
      {t('teaser_badge', { defaultValue: 'Teaser' })}
    </span>
  );
}

// ── Section heading ─────────────────────────────────────────────────────────

/**
 * A section divider heading — a small uppercase label with a trailing hairline
 * rule (matching the author page's "Published posts" divider). The one shared
 * section-header treatment for the blog surfaces so every feed/rail section
 * reads as part of the same system. Renders a real <h2>; pass an optional accent
 * `icon`.
 */
export function SectionHeading({
  children,
  icon: Icon,
  className,
}: {
  children: ReactNode;
  icon?: LucideIcon;
  className?: string;
}) {
  return (
    <div className={cn('flex items-center gap-3', className)}>
      {Icon ? <Icon className="blog-accent-icon h-4 w-4 shrink-0" aria-hidden="true" /> : null}
      <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-muted-foreground">{children}</h2>
      <span className="h-px flex-1 bg-border" aria-hidden="true" />
    </div>
  );
}

// ── Cards ───────────────────────────────────────────────────────────────────

/**
 * Lead card — the prominent latest/featured post at the top of a feed. A
 * full-width band: cover on one side, editorial content on the other (stacks on
 * mobile). Reused by the index hub and the tag hub so the "lead story" reads the
 * same everywhere.
 */
export function LeadCard({ card }: { card: BlogPublicCard }) {
  const { t } = useTranslation('blog');
  const cover = coverOf(card.images);
  return (
    <div
      className="blog-card-hover group relative grid overflow-hidden rounded-3xl border bg-card text-card-foreground shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-xl focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background md:grid-cols-2"
      data-testid="blog-index-card"
    >
      {/* Stretched overlay link — whole card navigates; nested author chip opts
          out via a higher z-index (see MetaRow). */}
      <Link to={`/blog/${card.slug}`} className="absolute inset-0 z-10 focus:outline-none" aria-label={card.title}>
        <span className="sr-only">{card.title}</span>
      </Link>
      <div className="relative aspect-[16/10] w-full [container-type:inline-size] md:aspect-auto md:min-h-[21rem]">
        <CoverArt seed={card.slug} title={card.title} image={cover} eager className="absolute inset-0 h-full w-full" />
        <div className="absolute left-4 top-4 flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-black/40 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white ring-1 ring-inset ring-white/25 backdrop-blur">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            {t('featured_badge', { defaultValue: 'Featured' })}
          </span>
          <Badges card={card} onImage />
        </div>
        {/* Hover affordance echoing the standard card. */}
        <span
          aria-hidden="true"
          className="absolute right-4 top-4 flex h-10 w-10 translate-y-1 items-center justify-center rounded-full bg-white/15 text-white opacity-0 ring-1 ring-inset ring-white/25 backdrop-blur transition-all duration-300 group-hover:translate-y-0 group-hover:opacity-100"
        >
          <ArrowUpRight className="h-5 w-5" />
        </span>
      </div>
      <div className="relative flex flex-col justify-center gap-3 p-6 md:p-8">
        <h2 className="text-balance text-2xl font-bold leading-tight tracking-tight transition-colors group-hover:text-primary md:text-4xl">
          {card.title}
        </h2>
        {card.excerpt ? (
          <p className="line-clamp-3 max-w-2xl text-pretty text-sm text-muted-foreground md:text-base">{card.excerpt}</p>
        ) : null}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pt-2 text-muted-foreground">
          <MetaRow card={card} />
          <CountChips card={card} />
        </div>
      </div>
    </div>
  );
}

/** Standard feed card. */
export function PostCard({ card, eager = false }: { card: BlogPublicCard; eager?: boolean }) {
  const cover = coverOf(card.images);
  return (
    <article
      className="blog-card-hover group relative flex flex-col overflow-hidden rounded-3xl border bg-card text-card-foreground shadow-sm transition-all duration-300 hover:-translate-y-1.5 hover:shadow-lg focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background"
      data-testid="blog-index-card"
    >
      {/* Stretched overlay link (see LeadCard). */}
      <Link to={`/blog/${card.slug}`} className="absolute inset-0 z-10 focus:outline-none" aria-label={card.title}>
        <span className="sr-only">{card.title}</span>
      </Link>
      <div className="relative aspect-[16/9] w-full [container-type:inline-size]">
        <CoverArt seed={card.slug} title={card.title} image={cover} eager={eager} className="absolute inset-0 h-full w-full" />
        {card.visibility === 'teaser' ? (
          <div className="absolute left-3 top-3">
            <Badges card={card} onImage />
          </div>
        ) : null}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-5">
        <h2 className="flex items-start justify-between gap-2 text-balance text-lg font-semibold leading-snug tracking-tight transition-colors group-hover:text-primary">
          <TruncateWithTooltip as="span" lines={2} className="min-w-0" text={card.title} />
          <ArrowUpRight
            className="blog-accent-icon mt-0.5 h-4 w-4 shrink-0 -translate-x-1 opacity-0 transition-all duration-300 group-hover:translate-x-0 group-hover:opacity-100"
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
    </article>
  );
}

// ── Skeletons (match the new layout) ────────────────────────────────────────

function CardSkeleton() {
  return (
    <div className="flex flex-col overflow-hidden rounded-3xl border">
      <Skeleton className="aspect-[16/9] w-full rounded-none" />
      <div className="space-y-3 p-5">
        <Skeleton className="h-5 w-11/12" />
        <Skeleton className="h-4 w-4/5" />
        <Skeleton className="h-3 w-1/2" />
      </div>
    </div>
  );
}

/** Card-grid skeleton (comfortable 2-col on desktop). */
export function GridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2" data-testid="blog-index-skeleton">
      {Array.from({ length: count }).map((_, i) => (
        <CardSkeleton key={i} />
      ))}
    </div>
  );
}

/** Lead-band skeleton (matches LeadCard). */
export function LeadSkeleton() {
  return (
    <div className="grid overflow-hidden rounded-3xl border md:grid-cols-2" data-testid="blog-lead-skeleton">
      <Skeleton className="aspect-[16/10] w-full rounded-none md:aspect-auto md:min-h-[21rem]" />
      <div className="space-y-4 p-8">
        <Skeleton className="h-8 w-5/6" />
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-4/5" />
        <Skeleton className="h-4 w-1/3" />
      </div>
    </div>
  );
}
