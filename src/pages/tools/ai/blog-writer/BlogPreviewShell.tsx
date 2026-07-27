// BlogPreviewShell — the reader-parity draft preview.
//
// Wraps the rendered draft in a scoped, themed "page within the console" that
// mirrors the published reader (BlogPublicPage): an editorial masthead (eyebrow
// rule + big serif hero title), a byline row (author · date · read time ·
// words), a tag chip row, the figure-folded article body, and a FAQ accordion —
// all painted with the SELECTED blog theme's tokens (honoring the reader color
// mode) so flipping a theme/font/mode in the AppearancePanel repaints this live.
//
// Theming discipline (blog-theme-registry.ts): the theme tokens are applied as
// scoped CSS vars on the `[data-blog-preview-scope]` container ONLY — they never
// leak into the app chrome. Reads presentation/outline/faq/tags from the shared
// BlogWriterContext, so it stays in lock-step with the writer state.

import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useUser } from '@clerk/clerk-react';
import { ChevronDown } from 'lucide-react';

import { cn } from '@/lib/utils';
import { identityColor } from '@/lib/avatar-color';
import { useThemeStore } from '@/stores/themeStore';
import { BLOG_FAQ_MAX } from '@/lib/schemas/blog';
import { isKnownBlogLayout, DEFAULT_BLOG_LAYOUT_ID } from '@/lib/themes/blog-layout-registry';
import { BlogMarkdownPreview } from './BlogMarkdownPreview';
import { useBlogWriter } from './BlogWriterContext';
import {
  estimatePreviewReadStats,
  resolvePreviewShellStyle,
  splitHeroTitle,
} from './blog-preview-shell';
// Per-layout preview approximations, scoped to [data-blog-preview-scope]
// (layouts.ts on the Worker is canonical; this makes the picker VISIBLE here).
import './blog-preview-layouts.css';

export interface BlogPreviewShellProps {
  /** The assembled draft markdown (`# Title` then body). */
  markdown: string;
  /** Streaming affordance — appends the shimmer block under the body. */
  appendSkeleton?: boolean;
}

/** Lazily inject the css2 stylesheet for the chosen font override(s). */
function usePreviewShellFont(href: string | null) {
  useEffect(() => {
    if (!href || typeof document === 'undefined') return;
    const nodes: HTMLLinkElement[] = [];
    const add = (rel: string, url: string, crossOrigin?: boolean) => {
      const link = document.createElement('link');
      link.rel = rel;
      link.href = url;
      if (crossOrigin) link.crossOrigin = 'anonymous';
      link.setAttribute('data-blog-preview-shell-font', '');
      document.head.appendChild(link);
      nodes.push(link);
    };
    add('preconnect', 'https://fonts.googleapis.com');
    add('preconnect', 'https://fonts.gstatic.com', true);
    add('stylesheet', href);
    return () => {
      for (const node of nodes) node.remove();
    };
  }, [href]);
}

function AuthorAvatar({ name, imageUrl }: { name: string; imageUrl: string | null }) {
  if (imageUrl) {
    return (
      <img
        src={imageUrl}
        alt=""
        width={24}
        height={24}
        loading="lazy"
        className="h-6 w-6 rounded-full object-cover"
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      style={identityColor(name)}
      className="flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold text-white"
    >
      {name.slice(0, 1).toUpperCase() || '·'}
    </span>
  );
}

export function BlogPreviewShell({ markdown, appendSkeleton = false }: BlogPreviewShellProps) {
  const { t, i18n } = useTranslation('tools');
  const { state } = useBlogWriter();
  const { presentation, outline, faqEnabled, tags } = state;
  const appMode = useThemeStore((s) => s.mode);
  const { isLoaded, isSignedIn, user } = useUser();

  const shell = useMemo(
    () => resolvePreviewShellStyle(presentation, appMode),
    [presentation, appMode],
  );
  usePreviewShellFont(shell.fontsHref);

  // The selected layout drives the per-layout preview CSS (data-layout).
  // Unknown/stale ids fall back to the default, mirroring the Worker's
  // resolveLayout so preview and published page degrade identically.
  const layoutId = isKnownBlogLayout(presentation.layoutId)
    ? presentation.layoutId
    : DEFAULT_BLOG_LAYOUT_ID;

  const { title: splitTitle, body } = useMemo(() => splitHeroTitle(markdown), [markdown]);
  const stats = useMemo(() => estimatePreviewReadStats(markdown), [markdown]);

  const heroTitle =
    splitTitle ||
    outline?.title.trim() ||
    t('blog_writer.preview_untitled', { defaultValue: 'Untitled post' });

  const authorName =
    (isLoaded && isSignedIn && (user?.fullName || user?.username)) ||
    t('blog_writer.preview_anonymous', { defaultValue: 'Anonymous' });
  // has_image contract: only a REAL upload (never Clerk's auto-generated
  // default) becomes the avatar; otherwise AuthorAvatar renders the monogram.
  const avatarUrl = isSignedIn ? (user?.imageUrl ?? null) : null; // Clerk URL always — 2026-07-23 directive

  const dateLabel = useMemo(
    () =>
      new Date().toLocaleDateString(i18n.language, {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }),
    [i18n.language],
  );

  // Complete FAQ pairs, only when the section is set to publish.
  const faqPairs = useMemo(() => {
    if (!faqEnabled || !outline) return [];
    return outline.faq
      .map((pair) => ({ q: pair.q.trim(), a: pair.a.trim() }))
      .filter((pair) => pair.q !== '' && pair.a !== '')
      .slice(0, BLOG_FAQ_MAX);
  }, [faqEnabled, outline]);

  return (
    <div
      data-blog-preview-scope=""
      data-layout={layoutId}
      data-testid="blog-preview-shell"
      role="region"
      aria-label={t('blog_writer.preview_region_aria', { defaultValue: 'Blog post preview' })}
      // color-scheme matches the previewed reader mode so the browser paints the
      // native caret, scrollbar, and selection in the right scheme — a dark
      // theme previewed inside the light app console otherwise gets light chrome.
      style={{ ...shell.cssVars, colorScheme: shell.effectiveMode }}
      className={cn(
        'overflow-hidden rounded-xl border bg-background text-foreground shadow-sm',
        shell.effectiveMode === 'dark' && 'dark',
      )}
    >
      <article className="mx-auto w-full max-w-[72ch] px-6 py-8 font-sans sm:px-9 sm:py-10">
        {/* Editorial eyebrow — accent rule + kicker, mirroring the reader masthead. */}
        <div className="mb-4 flex items-center gap-3">
          <span
            aria-hidden="true"
            className="h-px w-8 bg-gradient-to-r from-primary to-transparent"
          />
          <span className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">
            {t('blog_writer.preview_eyebrow', { defaultValue: 'Preview' })}
          </span>
        </div>

        {/* Hero title — big, balanced, in the theme's heading (serif) face. */}
        <h1
          className="text-balance text-3xl font-bold leading-[1.1] tracking-tight sm:text-4xl"
          style={{ fontFamily: 'var(--font-serif)' }}
          data-testid="blog-preview-title"
        >
          {heroTitle}
        </h1>

        {/* Byline — author · date · read time · words (ICU plurals). */}
        <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 border-t pt-4 text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-2">
            <AuthorAvatar name={String(authorName)} imageUrl={avatarUrl} />
            <span className="font-medium text-foreground">{authorName}</span>
          </span>
          <span aria-hidden="true">·</span>
          <span>{dateLabel}</span>
          <span aria-hidden="true">·</span>
          <span>
            {t('blog_writer.preview_min_read', {
              count: stats.minutes,
              defaultValue: '{count} min read',
            })}
          </span>
          <span aria-hidden="true">·</span>
          <span data-testid="blog-preview-wordcount">
            {t('blog_writer.preview_word_count', {
              count: stats.words,
              defaultValue: '{count, plural, one {# word} other {# words}}',
            })}
          </span>
        </div>

        {/* Tags */}
        {tags.length > 0 ? (
          <ul className="mt-4 flex flex-wrap gap-2" data-testid="blog-preview-tags">
            {tags.map((tag) => (
              <li
                key={tag.slug}
                className="inline-flex items-center rounded-full border border-border bg-secondary/40 px-2.5 py-0.5 text-xs font-medium text-secondary-foreground"
              >
                #{tag.name}
              </li>
            ))}
          </ul>
        ) : null}

        {/* Article body — figure-folded, reader-parity prose. */}
        <BlogMarkdownPreview
          markdown={body}
          appendSkeleton={appendSkeleton}
          className="mt-8"
        />

        {/* FAQ — native <details> accordions styled to match the reader. */}
        {faqPairs.length > 0 ? (
          <section className="mt-10 border-t pt-6" data-testid="blog-preview-faq">
            <h2
              className="text-xl font-semibold tracking-tight"
              style={{ fontFamily: 'var(--font-serif)' }}
            >
              {t('blog_writer.faq_heading', { defaultValue: 'FAQ' })}
            </h2>
            <div className="mt-4 divide-y overflow-hidden rounded-xl border">
              {faqPairs.map((pair, idx) => (
                <details key={idx} className="group px-4 [&_summary::-webkit-details-marker]:hidden">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-3.5 text-sm font-medium text-foreground marker:content-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <span>{pair.q}</span>
                    <ChevronDown
                      className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                      aria-hidden="true"
                    />
                  </summary>
                  <p className="pb-4 text-sm leading-relaxed text-muted-foreground">{pair.a}</p>
                </details>
              ))}
            </div>
          </section>
        ) : null}
      </article>
    </div>
  );
}
