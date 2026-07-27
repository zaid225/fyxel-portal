// /blog/:slug — public blog post reader (Track C §5).
//
// Chrome-free SPA route (registered OUTSIDE Layout in App.tsx, mirroring the
// /accept-invitation pattern) so a published post reads like an editorial
// page, not a tool console. Anonymous-friendly: GET /api/blog/public/:slug
// needs no auth.
//
//   • html is server-assembled but STILL DOMPurify-sanitized before render
//     (defense-in-depth — same posture as LegalPage).
//   • SEO: canonical link + document title/meta-description via a LOCAL
//     useSeoHead (lifted from the ToolPageShell pattern — the shell itself is
//     untouched) + OG/Twitter tags via lib/og-meta applyOgMeta.
//   • 404 (unknown slug OR Track B not deployed) → /not-found navigate.
//   • Editorial: big-type hero, ~68ch measure, theme-aware tokens, tiny
//     reading-progress bar (rAF scroll hook, no lib).

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { Trans, useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@clerk/clerk-react';

import { useAuthLinks } from '@/hooks/useAuthLinks';
import DOMPurify from 'dompurify';
import { toast } from 'sonner';
import { Bookmark, BookmarkCheck, ExternalLink, Eye, Library, Link2, Lock, MessageCircle, PenLine, Sparkles, ThumbsUp } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { BlogEngagement } from './engagement/BlogEngagement';
import { BlogFaqSection } from './BlogFaqSection';
import { MoreFromAuthor } from './MoreFromAuthor';
import { RelatedReads } from './RelatedReads';
import { FollowButton } from './FollowButton';
import { ListenToArticle } from './ListenToArticle';
// Per-layout reader signatures (the Worker /b render is canonical; this carries
// the same look onto the SPA route, keyed off the root's data-blog-layout).
import './blog-reader-layouts.css';
import { useMyUsername } from './engagement/useBlogEngagement';
import { useBookmark } from './useBookmark';
import { applyOgMeta } from '@/lib/og-meta';
import { backendFetch, backendUrl } from '@/lib/runners/backend-fetch';
import { cn } from '@/lib/utils';
import { blogPublicPostSchema, type BlogPublicPost } from '@/lib/schemas/blog';
import { getBlogLayout } from '@/lib/themes/blog-layout-registry';

// Reader color mode — the tiny 'light' | 'dark' union the theme registry used
// to export. Kept local so the reader chunk no longer pulls the ~59KB theme
// registry (B3-B): the theme tokens now arrive pre-baked as server-sanitized
// CSS on `post.presentationCss`; only the LAYOUT approximation still needs a
// (registry-free) helper.
type BlogReaderMode = 'light' | 'dark';

// ── Data ───────────────────────────────────────────────────────────────────

/** null = 404 (post unknown or Track B not deployed) → NotFound navigate. */
async function fetchPublicPost(slug: string): Promise<BlogPublicPost | null> {
  const res = await backendFetch(`/api/blog/public/${encodeURIComponent(slug)}`, { method: 'GET' });
  if (res.status === 404) return null;
  const ct = res.headers.get('content-type') ?? '';
  // SPA-fallback HTML (route not deployed) degrades to not-found too.
  if (!ct.includes('application/json')) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = (await res.json()) as { data?: unknown };
  const parsed = blogPublicPostSchema.safeParse(body.data ?? body);
  if (!parsed.success) throw new Error('Unexpected public post shape.');
  return parsed.data;
}

// ── Local head management (lifted pattern — ToolPageShell stays untouched) ──

function ensureMeta(name: string): HTMLMetaElement {
  const existing = document.head.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
  if (existing) return existing;
  const next = document.createElement('meta');
  next.setAttribute('name', name);
  document.head.appendChild(next);
  return next;
}

function ensureCanonical(): HTMLLinkElement {
  const existing = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (existing) return existing;
  const next = document.createElement('link');
  next.setAttribute('rel', 'canonical');
  document.head.appendChild(next);
  return next;
}

/** Title + meta description + canonical; cleanup restores the prior head. */
function useSeoHead(title: string | null, description: string | null, canonicalUrl: string | null) {
  useEffect(() => {
    if (!title) return;
    const prevTitle = document.title;
    document.title = title;

    const meta = ensureMeta('description');
    const prevDescription = meta.getAttribute('content');
    if (description) meta.setAttribute('content', description);

    const link = ensureCanonical();
    const prevHref = link.getAttribute('href');
    if (canonicalUrl) link.setAttribute('href', canonicalUrl);

    return () => {
      document.title = prevTitle;
      if (prevDescription !== null) meta.setAttribute('content', prevDescription);
      else meta.removeAttribute('content');
      if (prevHref !== null) link.setAttribute('href', prevHref);
      else link.removeAttribute('href');
    };
  }, [title, description, canonicalUrl]);
}

// ── Google-fonts override (P: fonts) ────────────────────────────────────────
// The Worker resolves the chosen font ids into a css2 stylesheet URL
// (`fontsHref`); the font-family CSS itself rides inside `presentationCss`
// (server-sanitized, injected as a scoped <style> below). Here we only inject
// the stylesheet <link> + preconnects when a URL is present, and remove them on
// unmount / when the URL changes so navigating between posts never leaks fonts.
function useReaderFonts(fontsHref: string | null) {
  useEffect(() => {
    if (!fontsHref || typeof document === 'undefined') return;
    const nodes: HTMLLinkElement[] = [];
    const add = (rel: string, href: string, crossOrigin?: boolean) => {
      const link = document.createElement('link');
      link.rel = rel;
      link.href = href;
      if (crossOrigin) link.crossOrigin = 'anonymous';
      link.setAttribute('data-blog-reader-font', '');
      document.head.appendChild(link);
      nodes.push(link);
    };
    add('preconnect', 'https://fonts.googleapis.com');
    add('preconnect', 'https://fonts.gstatic.com', true);
    add('stylesheet', fontsHref);
    return () => {
      for (const n of nodes) n.remove();
    };
  }, [fontsHref]);
}

// ── Reading progress (tiny hook, rAF-throttled, no lib) ────────────────────

function useReadingProgress(): number {
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const doc = document.documentElement;
      const max = doc.scrollHeight - window.innerHeight;
      setProgress(max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    update();
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);
  return progress;
}

// ── Reader color mode (for presentation `mode: 'auto'`) ─────────────────────
// Follows the reader's OS preference. jsdom has no matchMedia — guarded so the
// SSR-less SPA and the test env both fall back to light.
function usePrefersDark(): boolean {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    setDark(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setDark(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);
  return dark;
}

/** ~225 wpm over the tag-stripped text; always at least 1 minute. */
export function estimateReadMinutes(html: string): number {
  const text = html.replace(/<[^>]*>/g, ' ');
  const words = text.trim() === '' ? 0 : text.trim().split(/\s+/).length;
  return Math.max(1, Math.ceil(words / 225));
}

// ── View beacon (spec §3b — edge-cache-correct view counting) ───────────────
// Public pages are edge-cached, so views are counted by a one-shot beacon
// (POST /api/blog/public/:slug/view, keepalive) fired AFTER the content
// renders — once per slug per browser session. Failure is always silent:
// counting views must never affect reading. The sessionStorage guard is set
// BEFORE the request so a StrictMode double-effect can't double-fire; when
// sessionStorage is unavailable (private mode) a module-level Set stands in.

const VIEW_GUARD_PREFIX = 'fyxel.blog.viewed.';
const viewedThisLoad = new Set<string>();

/** True exactly once per (slug, session) — subsequent calls are guarded. */
export function shouldFireViewBeacon(slug: string): boolean {
  const key = `${VIEW_GUARD_PREFIX}${slug}`;
  if (viewedThisLoad.has(key)) return false;
  viewedThisLoad.add(key);
  try {
    if (sessionStorage.getItem(key)) return false;
    sessionStorage.setItem(key, '1');
  } catch {
    // sessionStorage unavailable — the in-memory guard above still applies.
  }
  return true;
}

function fireViewBeacon(slug: string): void {
  if (!shouldFireViewBeacon(slug)) return;
  try {
    void fetch(backendUrl(`/api/blog/public/${encodeURIComponent(slug)}/view`), {
      method: 'POST',
      keepalive: true,
    }).catch(() => {
      // Silent by design — a lost beacon costs one view, never the page.
    });
  } catch {
    // fetch itself threw (exotic environments) — equally silent.
  }
}

// ── Small pieces ───────────────────────────────────────────────────────────

function AuthorChip({ author }: { author: BlogPublicPost['author'] }) {
  const { t } = useTranslation('blog');
  // `username` is the frozen DISPLAY LABEL ("Zaid Ansari"); links come only
  // from the resolved claimed handle (author-link 404 fix 2026-07-20).
  const name = author?.username?.trim() || t('anonymous', { defaultValue: 'Anonymous' });
  const handle = author?.profileUsername?.trim() || null;
  const initial = name.slice(0, 1).toUpperCase();
  const avatar = author?.avatarUrl ? (
    <img src={author.avatarUrl} alt="" width={24} height={24} loading="lazy" className="h-6 w-6 rounded-full object-cover" />
  ) : (
    <span
      aria-hidden="true"
      className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/15 text-[11px] font-semibold text-primary"
    >
      {initial}
    </span>
  );
  if (handle) {
    return (
      <Link to={`/blog/author/${encodeURIComponent(handle)}`} className="inline-flex items-center gap-2 hover:text-foreground">
        {avatar}
        <span className="text-sm font-medium underline-offset-2 hover:underline">{name}</span>
      </Link>
    );
  }
  return (
    <span className="inline-flex items-center gap-2">
      {avatar}
      <span className="text-sm font-medium">{name}</span>
    </span>
  );
}

/**
 * Owner-only visibility badge (item 5). Shown ONLY when the signed-in viewer is
 * the post's author (username match) so they can see at a glance that a post is
 * unlisted / a teaser / private — a reader never sees these. The `members` case
 * is handled separately (that badge is public). Renders nothing for public
 * posts or non-owners.
 */
function OwnerVisibilityBadge({ visibility }: { visibility: string | null | undefined }) {
  const { t } = useTranslation('blog');
  const config =
    visibility === 'unlisted'
      ? { icon: Link2, label: t('owner_visibility.unlisted', { defaultValue: 'Unlisted' }) }
      : visibility === 'teaser'
        ? { icon: Eye, label: t('owner_visibility.teaser', { defaultValue: 'Teaser' }) }
        : visibility === 'private'
          ? { icon: Lock, label: t('owner_visibility.private', { defaultValue: 'Private' }) }
          : null;
  if (!config) return null;
  const Icon = config.icon;
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground ring-1 ring-inset ring-border"
      title={t('owner_visibility.note', { defaultValue: "Only you can see this — you're the author." })}
      data-testid="blog-owner-visibility-badge"
    >
      <Icon className="h-3 w-3" aria-hidden="true" />
      {config.label}
      <span className="sr-only">
        {t('owner_visibility.note', { defaultValue: "Only you can see this — you're the author." })}
      </span>
    </span>
  );
}

// Shared pill styling for the masthead action buttons (Save + Share) so the two
// controls are visually identical — Save adds `ml-auto` to anchor the pair to
// the right; Share sits directly beside it separated by the meta row's gap.
const BLOG_ACTION_BTN_CLASS =
  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors hover:border-primary/40 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/**
 * Save-for-later toggle. Signed-in: an optimistic bookmark toggle (rollback +
 * toast on failure), seeded from `post.viewerBookmarked`; a feature-detected
 * missing backend freezes the control. Signed-out: a Link to the app's OWN
 * sign-in page (deep-link preserved via useAuthLinks) — the same posture as the
 * reader's FollowButton / members gate, never the Clerk modal. Renders nothing
 * without a post id (bookmarking needs one).
 */
function SaveButton({ postId, initialBookmarked }: { postId: string | null; initialBookmarked: boolean }) {
  const { t } = useTranslation('blog');
  const { isSignedIn } = useAuth();
  const authLinks = useAuthLinks();
  const { bookmarked, pending, disabled, toggle } = useBookmark(postId, initialBookmarked, {
    onError: () => toast.error(t('save_failed', { defaultValue: "Couldn't save — please try again." })),
  });

  if (!postId) return null;

  const saveLabel = t('save_post', { defaultValue: 'Save' });
  const savedLabel = t('saved_post', { defaultValue: 'Saved' });

  // Signed-out — route to OUR sign-in page; the save happens on the next
  // signed-in visit (state seeds from the post's viewerBookmarked then).
  if (!isSignedIn) {
    return (
      <Link
        to={authLinks.signInHref}
        state={authLinks.linkState}
        aria-label={t('save_signin_prompt', { defaultValue: 'Sign in to save this post' })}
        className={cn('ml-auto', BLOG_ACTION_BTN_CLASS)}
        data-testid="blog-post-save"
      >
        <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
        {saveLabel}
      </Link>
    );
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={pending || disabled}
      aria-pressed={bookmarked}
      aria-label={bookmarked ? savedLabel : saveLabel}
      className={cn('ml-auto', BLOG_ACTION_BTN_CLASS, bookmarked && 'border-primary/40 text-primary')}
      data-testid="blog-post-save"
    >
      {bookmarked ? (
        <BookmarkCheck className="h-3.5 w-3.5" aria-hidden="true" />
      ) : (
        <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      {bookmarked ? savedLabel : saveLabel}
    </button>
  );
}

function PostSkeleton() {
  return (
    <div className="mx-auto w-full max-w-[68ch] px-4 py-16" data-testid="blog-post-skeleton">
      <Skeleton className="mb-6 h-12 w-5/6" />
      <Skeleton className="mb-3 h-5 w-2/3" />
      <Skeleton className="mb-10 h-4 w-1/3" />
      <Skeleton className="mb-8 aspect-[16/9] w-full rounded-xl" />
      <div className="space-y-3">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-11/12" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-4/5" />
      </div>
    </div>
  );
}

// ── On-this-page rail (desktop xl+) ─────────────────────────────────────────
// A sticky right rail for wide screens: a scrollspy table of contents built
// from the rendered article's h2[id] headings, the Listen control, and a
// compact reading-progress readout. Hidden below xl (mobile keeps the single
// centered column). Fail-soft everywhere: no h2s → the TOC block hides.

interface TocEntry {
  id: string;
  text: string;
}

/**
 * Collect the article's h2[id] headings AFTER it renders. Re-queries whenever
 * `contentKey` changes (e.g. a locked→unlocked refetch swaps the body). Returns
 * [] when the article or its headings aren't present — the rail hides the TOC.
 */
function useArticleToc(contentKey: string): TocEntry[] {
  const [entries, setEntries] = useState<TocEntry[]>([]);
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const article = document.querySelector('[data-blog-article]');
    if (!article) {
      setEntries([]);
      return;
    }
    const next = Array.from(article.querySelectorAll<HTMLHeadingElement>('h2[id]'))
      .map((h) => ({ id: h.id, text: (h.textContent ?? '').trim() }))
      .filter((entry) => entry.id !== '' && entry.text !== '');
    setEntries(next);
  }, [contentKey]);
  return entries;
}

/**
 * Track which TOC heading is "current" as the reader scrolls, via
 * IntersectionObserver. The rootMargin biases the active zone to just below the
 * sticky header so the highlight matches what the reader is looking at. The
 * setter is returned so a click can mark its target active immediately.
 */
function useActiveHeading(
  entries: TocEntry[],
): [string | null, (id: string) => void] {
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    if (entries.length === 0) {
      setActive(null);
      return;
    }
    if (typeof IntersectionObserver === 'undefined' || typeof document === 'undefined') return;
    const tops = new Map<string, number>();
    const observer = new IntersectionObserver(
      (records) => {
        for (const record of records) {
          if (record.isIntersecting) tops.set(record.target.id, record.boundingClientRect.top);
          else tops.delete(record.target.id);
        }
        // Highlight the topmost heading currently in the active zone; when none
        // is in-zone (deep in a long section), keep the last one highlighted.
        let best: string | null = null;
        let bestTop = Infinity;
        for (const [id, top] of tops) {
          if (top < bestTop) {
            bestTop = top;
            best = id;
          }
        }
        if (best !== null) setActive(best);
      },
      { rootMargin: '-88px 0px -66% 0px', threshold: 0 },
    );
    for (const entry of entries) {
      const el = document.getElementById(entry.id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [entries]);
  return [active, setActive];
}

/** Sticky rail content: TOC + Listen control + reading-progress readout. */
function ArticleRail({
  slug,
  isLocked,
  progress,
  contentKey,
}: {
  slug: string;
  isLocked: boolean;
  progress: number;
  contentKey: string;
}) {
  const { t } = useTranslation('blog');
  const toc = useArticleToc(contentKey);
  const [active, setActive] = useActiveHeading(toc);
  const pct = Math.round(progress * 100);

  const jumpTo = (id: string) => {
    const el = typeof document !== 'undefined' ? document.getElementById(id) : null;
    if (!el) return;
    const calm =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
    setActive(id); // instant feedback; the observer reconciles as the scroll lands
  };

  return (
    <div className="space-y-4 rounded-2xl border bg-card/60 p-4" data-testid="blog-article-rail">
      {toc.length > 0 ? (
        <nav aria-label={t('toc_heading', { defaultValue: 'On this page' })} data-testid="blog-toc">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t('toc_heading', { defaultValue: 'On this page' })}
          </p>
          <ul className="max-h-[45vh] space-y-0.5 overflow-y-auto">
            {toc.map((entry) => {
              const current = active === entry.id;
              return (
                <li key={entry.id}>
                  <a
                    href={`#${entry.id}`}
                    onClick={(event) => {
                      event.preventDefault();
                      jumpTo(entry.id);
                    }}
                    aria-current={current ? 'true' : undefined}
                    className={cn(
                      'line-clamp-2 block border-l-2 py-1 pl-3 text-sm leading-snug transition-colors [overflow-wrap:anywhere] hover:text-foreground',
                      current
                        ? 'border-primary font-medium text-primary'
                        : 'border-transparent text-muted-foreground',
                    )}
                  >
                    {entry.text}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>
      ) : null}

      {/* Listen control (rail copy — the in-article copy is xl:hidden, so only
          one instance is ever interactive at a given breakpoint). */}
      <ListenToArticle slug={slug} locked={isLocked} />

      {/* Compact reading-progress readout (reuses the page's progress value). */}
      <div data-testid="blog-rail-progress">
        <div className="mb-1 flex items-center justify-between text-xs text-muted-foreground">
          <span>{t('rail_progress_label', { defaultValue: 'Reading progress' })}</span>
          <span className="tabular-nums">
            {t('rail_progress_pct', { pct, defaultValue: '{pct}% read' })}
          </span>
        </div>
        <div className="h-0.5 w-full overflow-hidden rounded-full bg-border/50" aria-hidden="true">
          <div
            className="blog-accent-fill h-full transition-[width] duration-150"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    </div>
  );
}

// ── Page ───────────────────────────────────────────────────────────────────

export default function BlogPublicPage() {
  const { slug } = useParams<{ slug: string }>();
  const { t, i18n } = useTranslation('blog');
  const progress = useReadingProgress();
  const prefersDark = usePrefersDark();
  // Optional auth: backendFetch already attaches the Clerk token when signed in,
  // so a member's request returns FULL content for a `members` post. The userId
  // rides in the query key so signing in (e.g. via the CTA below) refetches the
  // full post instead of serving the cached anonymous teaser.
  const { userId, isSignedIn } = useAuth();
  // Own-page auth links for the teaser/members gate (never the Clerk modal).
  const authLinks = useAuthLinks();
  // The viewer's own claimed blog username (off the shared /api/me cache) — used
  // to feature-detect the OWNER so the private/unlisted/teaser badges only ever
  // show to the author, never to a reader.
  const { username: myUsername } = useMyUsername();

  const query = useQuery({
    queryKey: ['blog', 'public', 'post', slug, userId ?? 'anon'],
    enabled: typeof slug === 'string' && slug.length > 0,
    retry: false,
    staleTime: 60_000,
    queryFn: () => fetchPublicPost(slug as string),
  });

  const post = query.data ?? null;
  const canonicalUrl = useMemo(() => {
    if (!slug || typeof window === 'undefined') return null;
    return `${window.location.origin}/blog/${slug}`;
  }, [slug]);

  const seoTitle = post ? (post.seo?.title?.trim() || `${post.title} · Fyxel Blog`) : null;
  const seoDescription = post ? (post.seo?.description?.trim() || post.excerpt || null) : null;
  useSeoHead(seoTitle, seoDescription, post?.seo?.canonicalUrl?.trim() || canonicalUrl);
  useReaderFonts(post?.fontsHref ?? null);

  // Reconciled reaction totals lifted from ReactionsBar (below). The cached post
  // payload is a point-in-time snapshot, so after the reader reacts the pill must
  // read this override instead of the stale `post.counts` to avoid a wrong total.
  const [reactionOverride, setReactionOverride] = useState<{ likes: number; dislikes: number } | null>(null);
  const handleReactionCounts = useCallback((likes: number, dislikes: number) => {
    setReactionOverride({ likes, dislikes });
  }, []);
  // Live comment total lifted from CommentsSection's reconciled headerCount, so
  // the floating pill can't show the stale cached snapshot after the reader
  // comments — mirrors the reactionOverride pattern above.
  const [commentOverride, setCommentOverride] = useState<number | null>(null);
  const handleCommentCount = useCallback((count: number) => {
    setCommentOverride(count);
  }, []);

  useEffect(() => {
    if (!post) return;
    return applyOgMeta({
      title: post.title,
      description: post.excerpt,
      url: post.seo?.canonicalUrl?.trim() || canonicalUrl,
      type: 'article',
    });
  }, [post, canonicalUrl]);

  // View beacon — fires once per slug per session AFTER the post rendered.
  useEffect(() => {
    if (!post || !slug) return;
    fireViewBeacon(slug);
  }, [post, slug]);

  // Sanitize even though the server assembled it (defense-in-depth vs stored XSS).
  //
  // Shell-chrome dedupe (site-audit batch): content_html is baked from
  // `# title` + hero-figure markdown, but THIS route renders its own title and
  // hero in the shell — so every post repeated both inside the body (the zine
  // layout's figure framing made the duplication obvious). Strip the LEADING
  // h1 always, and the leading figure when the shell shows a hero (or the
  // layout hides heroes entirely, matching the Worker's minimal CSS). Anchored
  // to the document start — hand-written markdown without them is untouched.
  const safeHtml = useMemo(() => {
    if (!post) return '';
    let html = DOMPurify.sanitize(post.html);
    html = html.replace(/^\s*<h1\b[^>]*>[\s\S]*?<\/h1>\s*/i, '');
    const lay = getBlogLayout(post.presentation?.layoutId);
    const shellShowsHero = lay?.hero !== 'none' && (post.images[0] ?? null) !== null;
    if (shellShowsHero || lay?.hero === 'none') {
      html = html.replace(/^\s*<figure\b[\s\S]*?<\/figure>\s*/i, '');
    }
    return html;
  }, [post]);

  if (!slug) return <Navigate to="/not-found" replace />;
  // Unknown slug OR a private post (the backend hides existence behind one
  // 404): a friendly in-blog panel instead of the generic site 404, so a
  // reader who was handed a now-private link understands what happened —
  // without confirming which of the two cases this is.
  if (query.isSuccess && post === null) {
    return (
      <div className="mx-auto w-full max-w-[68ch] px-4 py-24 text-center" data-testid="blog-post-unavailable">
        <span
          className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground"
          aria-hidden="true"
        >
          <Lock className="h-5 w-5" />
        </span>
        <h1 className="mt-5 text-xl font-semibold tracking-tight">
          {t('unavailable_title', { defaultValue: "This story isn't available" })}
        </h1>
        <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">
          {t('unavailable_body', {
            defaultValue: 'It may be private, unpublished, or the link may be out of date.',
          })}
        </p>
        <Button asChild variant="outline" className="mt-6">
          <Link to="/blog">{t('unavailable_cta', { defaultValue: 'Browse all posts' })}</Link>
        </Button>
      </div>
    );
  }

  if (query.isPending) return <PostSkeleton />;

  if (query.isError || !post) {
    return (
      <div className="mx-auto w-full max-w-[68ch] px-4 py-24 text-center">
        <p className="text-lg font-medium">{t('post_error', { defaultValue: "Couldn't load this post right now." })}</p>
        <Button variant="outline" className="mt-6" onClick={() => void query.refetch()}>
          {t('retry', { defaultValue: 'Try again' })}
        </Button>
      </div>
    );
  }

  const publishedDate = post.publishedAt ? new Date(post.publishedAt) : null;
  const dateLabel =
    publishedDate && !Number.isNaN(publishedDate.getTime())
      ? publishedDate.toLocaleDateString(i18n.language, { year: 'numeric', month: 'long', day: 'numeric' })
      : null;
  // Prefer the backend's read time (computed from the FULL word count). On a
  // locked/teaser post `post.html` is the server-truncated teaser, so estimating
  // from it understates the real read time; fall back to the estimate when the
  // backend didn't send `readMinutes`.
  const readMinutes = post.readMinutes ?? estimateReadMinutes(post.html);
  // Floating engagement summary — only when the post already has reactions or
  // comments (fail-soft: a quiet post shows no pill). It scrolls to the full
  // engagement region below. Prefer the reconciled overrides (set once the reader
  // reacts or comments) over the cached snapshot so the pill can't go stale.
  const pillLikes = reactionOverride?.likes ?? post.counts.likes;
  const pillDislikes = reactionOverride?.dislikes ?? post.counts.dislikes;
  const totalReactions = pillLikes + pillDislikes;
  const pillComments = commentOverride ?? post.counts.comments;
  const showEngagementSummary = totalReactions > 0 || pillComments > 0;
  const scrollToEngagement = () => {
    const el = document.getElementById('blog-engagement');
    if (!el) return;
    const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  };

  // Share — native share sheet when available (mobile), else copy the canonical
  // /blog/:slug URL to the clipboard with a success toast. Both fail-soft: a
  // cancelled share or a denied clipboard is a no-op, never an error.
  const shareUrl =
    post.seo?.canonicalUrl?.trim() ||
    canonicalUrl ||
    (typeof window !== 'undefined' ? `${window.location.origin}/blog/${slug}` : `/blog/${slug}`);
  const onShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: post.title, url: shareUrl });
      } catch {
        // User dismissed the share sheet — nothing to do.
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success(t('share_copied', { defaultValue: 'Link copied.' }));
    } catch {
      // Clipboard denied — non-fatal.
    }
  };

  // ── Presentation (P3): apply the chosen theme + layout CLIENT-SIDE, scoped
  // to this page container only (never the app root). Absent presentation →
  // the app's global theme.
  const presentation = post.presentation ?? null;
  // Effective reader mode is only meaningful when the post carries a theme: a
  // themed post forces/derives its OWN scheme (explicit mode, else OS via auto).
  // A THEMELESS post must inherit the APP theme (the global <html>.dark set by
  // the theme store), NOT the OS preference — otherwise a themeless article
  // rendered dark-on-OS while the rest of the app (/blog, author, tag pages)
  // stayed light on the same visit.
  const effectiveMode: BlogReaderMode =
    presentation?.mode === 'dark'
      ? 'dark'
      : presentation?.mode === 'light'
        ? 'light'
        : prefersDark
          ? 'dark'
          : 'light';
  // Theme tokens are baked by the Worker at publish (server-sanitized) and ride
  // on `presentationCss` — a bare CSS custom-property block. Inline it into a
  // <style> SCOPED to this reader container ([data-blog-reader-scope]) so the
  // tokens re-skin the article through the shared shadcn var names without ever
  // leaking into app chrome (a <style> is not DOM-scoped by position, hence the
  // selector prefix). Absent (older post pre-B3-A, or no theme chosen) → no
  // <style>, and the container falls back to the app's global tokens (default
  // look). The theme registry is deliberately NOT imported here — that keeps
  // its ~59KB JSON out of the public reader chunk (B3-B). Layout (below) still
  // uses the registry-free layout table for its measure/hero/font approximation.
  // The Worker projection already re-scopes the baked block to
  // [data-blog-reader-scope] (+ [data-blog-mode] forced-mode overrides), so it
  // is injected VERBATIM — wrapping it again would nest selectors and break it.
  const scopedThemeCss = post.presentationCss ?? null;
  const layout = getBlogLayout(presentation?.layoutId);
  const measureClass =
    layout?.measure === 'narrow'
      ? 'max-w-[60ch]'
      : layout?.measure === 'wide'
        ? 'max-w-[76ch]'
        : layout?.measure === 'full'
          ? 'max-w-none'
          : 'max-w-[68ch]';
  const bodyFontClass =
    layout?.bodyFont === 'serif' ? 'font-serif' : layout?.bodyFont === 'mono' ? 'font-mono' : '';
  // Layout hero treatment: 'none' hides the image; 'full-bleed'/'gallery' widen it.
  const hero = layout?.hero === 'none' ? null : (post.images[0] ?? null);
  const heroWide = layout?.hero === 'full-bleed';
  // Caption text only when there's a DISTINCT caption. The <img> already carries
  // `hero.alt`, so falling back to alt here makes a screen reader announce the
  // same text twice (figcaption + img alt). A credit line (authorName) still
  // renders on its own even without a caption.
  const heroCaptionText = hero && hero.caption && hero.caption !== hero.alt ? hero.caption : null;

  // ── Gated visibility (members + teaser) ────────────────────────────────────
  // Lock state, most-trusted signal first: the Worker's explicit `teaser: true`
  // (the body IS server-truncated), then the `locked` flag, then inference from
  // visibility + the Clerk session (frozen contract: any signed-in request gets
  // the full post for BOTH gated modes). Feature-detects — a Worker that
  // doesn't honor the token yet still degrades to the teaser without errors.
  const isMembersOnly = post.visibility === 'members';
  const isTeaserMode = post.visibility === 'teaser';
  const isLocked =
    post.teaser === true ||
    (typeof post.locked === 'boolean'
      ? post.locked
      : (isMembersOnly || isTeaserMode) && !isSignedIn);

  // Owner = the signed-in viewer's claimed username matches the post author's
  // CLAIMED handle (author-link fix 2026-07-20: comparing against the display
  // label meant owner badges never showed and Follow targeted a non-handle).
  const authorUsername = post.author?.profileUsername?.trim() || null;
  const isOwner =
    isSignedIn &&
    myUsername !== null &&
    authorUsername !== null &&
    myUsername.toLowerCase() === authorUsername.toLowerCase();

  return (
    <div
      className={cn(
        'min-h-screen bg-background text-foreground',
        // Only force `dark` when the post is themed; a themeless post inherits
        // the app's global mode (see effectiveMode note above).
        presentation && effectiveMode === 'dark' && 'dark',
        bodyFontClass,
      )}
      // color-scheme so the browser paints the native caret, scrollbar, and any
      // form controls in the reader's actual scheme — a dark-themed post viewed
      // under a light OS otherwise gets light-heuristic chrome. Only set when
      // themed (themeless inherits the app's color-scheme).
      style={presentation ? { colorScheme: effectiveMode } : undefined}
      data-blog-reader-scope=""
      data-blog-surface=""
      data-blog-theme={presentation?.themeId ?? undefined}
      data-blog-layout={presentation?.layoutId ?? undefined}
      data-blog-mode={presentation ? effectiveMode : undefined}
      data-testid="blog-post-root"
    >
      {/* Server-baked, server-sanitized theme tokens, scoped to this container
          (see scopedThemeCss). dangerouslySetInnerHTML on a <style> is the only
          way to inline a CSS string; the value is a custom-property block the
          Worker already sanitized at publish. */}
      {scopedThemeCss ? (
        <style data-testid="blog-post-theme" dangerouslySetInnerHTML={{ __html: scopedThemeCss }} />
      ) : null}

      {/* Reading progress bar */}
      <div
        className="fixed inset-x-0 top-0 z-50 h-1 bg-border/40"
        role="progressbar"
        aria-label={t('progress_aria', { defaultValue: 'Reading progress' })}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress * 100)}
      >
        <div
          className="blog-accent-fill h-full transition-[width] duration-150"
          style={{ width: `${progress * 100}%` }}
        />
      </div>

      {/* Sticky masthead (chrome-free route — no app Layout). z-30 keeps it below
          the fixed reading-progress bar (z-50), which must stay on top. */}
      <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
        <div className="mx-auto flex w-full max-w-4xl items-center justify-between px-4 py-3">
          <Link to="/blog" className="text-sm font-semibold tracking-tight hover:text-primary">
            {t('brand', { defaultValue: 'Fyxel Blog' })}
          </Link>
          <Link to="/blog" className="text-xs text-muted-foreground underline-offset-4 hover:underline">
            {t('back_to_blog', { defaultValue: 'All posts' })}
          </Link>
        </div>
      </header>

      <main className="pb-20">
        {/* On xl+ the reader gains a sticky right rail alongside the article;
            below xl every class here is inert, so the layout collapses to the
            original single centered column with no visual change. */}
        <div className="xl:mx-auto xl:grid xl:max-w-[80rem] xl:grid-cols-[minmax(0,1fr)_16rem] xl:gap-10 xl:px-4">
          <div className="min-w-0">
        {/* Hero */}
        <section className="mx-auto w-full max-w-4xl px-4 pt-8">
          {/* Editorial eyebrow — accent rule + kicker for a signature masthead feel. */}
          <div className="mb-5 flex flex-wrap items-center gap-3">
            <span aria-hidden="true" className="h-px w-10 bg-gradient-to-r from-primary to-transparent" />
            <span className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">
              {t('index_eyebrow', { defaultValue: 'The Fyxel Journal' })}
            </span>
            {isMembersOnly ? (
              <span
                className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-primary ring-1 ring-inset ring-primary/20"
                data-testid="blog-members-badge"
              >
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                {t('members_badge', { defaultValue: 'Members' })}
              </span>
            ) : null}
            {/* Owner-only badges — unlisted/teaser/private are invisible to
                readers, so only surface them to the post's author. */}
            {isOwner ? <OwnerVisibilityBadge visibility={post.visibility} /> : null}
          </div>
          <h1
            className="text-balance text-4xl font-bold leading-[1.05] tracking-tight md:text-6xl"
            data-testid="blog-post-title"
          >
            {post.title}
          </h1>
          {post.excerpt ? (
            <p className="mt-6 max-w-[64ch] border-l-2 border-primary/40 pl-4 text-pretty text-lg font-medium leading-relaxed text-muted-foreground md:text-xl">
              {post.excerpt}
            </p>
          ) : null}
          <div className="mt-7 flex flex-wrap items-center gap-x-3 gap-y-2 border-t pt-5 text-sm text-muted-foreground">
            <AuthorChip author={post.author} />
            {/* Small inline Follow — hidden for your own post (can't follow
                yourself) and when the follow routes aren't live. */}
            {authorUsername && !isOwner ? <FollowButton username={authorUsername} size="sm" /> : null}
            {dateLabel ? (
              <>
                <span aria-hidden="true">·</span>
                <time dateTime={post.publishedAt ?? undefined}>{dateLabel}</time>
              </>
            ) : null}
            <span aria-hidden="true">·</span>
            <span>{t('read_time', { count: readMinutes, defaultValue: '{count} min read' })}</span>
            {typeof post.viewCount === 'number' ? (
              <>
                <span aria-hidden="true">·</span>
                <span data-testid="blog-post-views">
                  {t('views', {
                    count: post.viewCount,
                    defaultValue: '{count, plural, one {# view} other {# views}}',
                  })}
                </span>
              </>
            ) : null}
            {/* Save-for-later — anchors the action pair to the right (ml-auto). */}
            <SaveButton postId={post.id} initialBookmarked={post.viewerBookmarked} />
            {/* Share — native sheet on mobile, copy-link fallback elsewhere. */}
            <button
              type="button"
              onClick={() => void onShare()}
              aria-label={t('share', { defaultValue: 'Share' })}
              className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors hover:border-primary/40 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              data-testid="blog-post-share"
            >
              <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
              {t('share', { defaultValue: 'Share' })}
            </button>
          </div>
          {/* Listen to this article — native Web Speech; self-hides without TTS.
              On a locked post it reads only the visible teaser (the DOM the
              server truncated) and the full-post MP3 is withheld. Moves into the
              sticky rail on xl+, so this placement is hidden there — only one
              instance is interactive at a time. */}
          <div className="mt-5 xl:hidden">
            <ListenToArticle slug={slug} locked={isLocked} />
          </div>
          {/* Full-bleed pull is lg-only: at md (768–1023px) the max-w-4xl section
              is already near the viewport width, so a md negative margin overflowed
              horizontally. lg:-mx-16 (64px) exactly fills the auto-margin gutter at
              the lg breakpoint, so the bleed never exceeds available space while
              still reading full-bleed on desktop. */}
          {hero ? (
            <figure className={cn('mt-10', heroWide && 'lg:-mx-16')} data-testid="blog-post-hero">
              <div
                className="overflow-hidden rounded-2xl border shadow-sm"
                style={hero.color ? { backgroundColor: hero.color } : undefined}
              >
                <img
                  src={hero.url}
                  alt={hero.alt}
                  loading="eager"
                  className={cn('w-full object-cover', heroWide ? 'aspect-[21/9]' : 'aspect-[16/9]')}
                />
              </div>
              {/* Caption + attribution (site-audit batch). The body's leading
                  figure — which used to carry the baked caption — is deduped
                  out of the article html, so the shell hero must render its
                  own: the descriptive line, then the Unsplash credit when an
                  author is present ('' = non-Unsplash, no credit line). */}
              {heroCaptionText || hero.authorName ? (
                <figcaption
                  className="mt-3 text-center text-xs text-muted-foreground"
                  data-testid="blog-post-hero-caption"
                >
                  {heroCaptionText}
                  {hero.authorName ? (
                    <>
                      {heroCaptionText && <span aria-hidden="true"> — </span>}
                      <Trans
                        t={t}
                        i18nKey="hero_credit"
                        values={{ author: hero.authorName }}
                        defaults="Photo by <authorLink>{{author}}</authorLink> on <sourceLink>Unsplash</sourceLink>"
                        components={{
                          authorLink: (
                            <a
                              href={hero.authorUrl || undefined}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-primary underline-offset-2 hover:underline"
                            />
                          ),
                          sourceLink: (
                            <a
                              href={hero.photoUrl || undefined}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-primary underline-offset-2 hover:underline"
                            />
                          ),
                        }}
                      />
                    </>
                  ) : null}
                </figcaption>
              ) : null}
            </figure>
          ) : null}
        </section>

        {/* Body — measure driven by the chosen layout (P3). */}
        <article
          className={cn(
            'prose prose-neutral mx-auto mt-12 w-full px-4 dark:prose-invert',
            // Editorial flourishes — all theme-token driven so every theme + dark
            // mode stays coherent: tracked headings, accent links, distinctive
            // pull-style blockquotes, chip-style inline code, framed images.
            'prose-headings:tracking-tight prose-h2:mt-12 prose-h2:scroll-mt-24',
            'prose-a:font-medium prose-a:text-primary prose-a:underline-offset-4',
            'prose-blockquote:rounded-r-lg prose-blockquote:border-l-primary prose-blockquote:bg-muted/40 prose-blockquote:py-1 prose-blockquote:pr-4 prose-blockquote:font-medium prose-blockquote:not-italic prose-blockquote:text-foreground',
            'prose-code:rounded prose-code:bg-muted prose-code:px-1.5 prose-code:py-0.5 prose-code:font-normal prose-code:before:content-none prose-code:after:content-none',
            'prose-img:rounded-xl prose-img:border prose-img:shadow-sm',
            // Wide tables from authored HTML must scroll INSIDE the column, not
            // widen the page: display:block + overflow-x lets a multi-column
            // table scroll on mobile. Long unbreakable URLs/strings wrap too.
            '[&_table]:block [&_table]:overflow-x-auto [overflow-wrap:anywhere]',
            measureClass,
          )}
          data-testid="blog-post-body"
          data-blog-article=""
          // Server-assembled + DOMPurify-sanitized above.
          dangerouslySetInnerHTML={{ __html: safeHtml }}
        />

        {/* Locked posts: the last visible lines dissolve into a blurred fade so
            the cut reads as "there is more", not as a broken page. Pure overlay
            (negative-margin, pointer-events-none) — the hidden remainder is
            NEVER in the DOM; the server already truncated it. */}
        {isLocked ? (
          <div className="pointer-events-none relative mx-auto -mt-40 h-40 w-full" aria-hidden="true">
            <div className="absolute inset-0 backdrop-blur-[2px] [mask-image:linear-gradient(to_bottom,transparent,black_60%)]" />
            <div className="absolute inset-0 bg-gradient-to-b from-transparent via-background/70 to-background" />
          </div>
        ) : null}

        {/* Members gate — a locked members post shows the teaser body above, then
            this sign-in/upgrade CTA instead of the full closing sections. */}
        {isLocked ? (
          <section className="mx-auto mt-8 w-full max-w-[68ch] px-4" data-testid="blog-members-gate">
            <div className="rounded-2xl border border-primary/30 bg-primary/[0.04] p-6 text-center sm:p-8">
              <span
                aria-hidden="true"
                className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10 text-primary ring-1 ring-inset ring-primary/20"
              >
                <Lock className="h-5 w-5" />
              </span>
              <h2 className="mt-4 text-lg font-semibold tracking-tight">
                {isTeaserMode
                  ? t('teaser_gate_title', { defaultValue: 'Keep reading with a free account' })
                  : t('members_gate_title', { defaultValue: 'This is a members-only post' })}
              </h2>
              <p className="mx-auto mt-1.5 max-w-sm text-sm text-muted-foreground">
                {isTeaserMode
                  ? t('teaser_gate_body', {
                      defaultValue: 'Sign in — or create a free Fyxel account — to read the full story.',
                    })
                  : isSignedIn
                    ? t('members_gate_upgrade_body', { defaultValue: 'Upgrade your plan to read the full story.' })
                    : t('members_gate_body', { defaultValue: 'Sign in with your membership to read the full story.' })}
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                {isSignedIn && !isTeaserMode ? (
                  <Button asChild>
                    <Link to="/pricing" data-testid="blog-members-upgrade">
                      {t('members_gate_upgrade_cta', { defaultValue: 'See plans' })}
                    </Link>
                  </Button>
                ) : (
                  <>
                    {/* The app's OWN auth pages (deep-link preserved) — never
                        the built-in Clerk modal. Signing in returns here and
                        the reader refetches the full post. */}
                    <Button asChild data-testid="blog-members-signin">
                      <Link to={authLinks.signInHref} state={authLinks.linkState}>
                        {isTeaserMode
                          ? t('teaser_gate_signin', { defaultValue: 'Sign in to keep reading' })
                          : t('members_gate_signin', { defaultValue: 'Sign in to read' })}
                      </Link>
                    </Button>
                    {isTeaserMode ? (
                      <Button asChild variant="outline" data-testid="blog-teaser-signup">
                        <Link to={authLinks.signUpHref} state={authLinks.linkState}>
                          {t('teaser_gate_signup', { defaultValue: 'Create a free account' })}
                        </Link>
                      </Button>
                    ) : null}
                  </>
                )}
              </div>
            </div>
          </section>
        ) : null}

        {/* Full-post closing sections — hidden on a locked teaser. */}
        {!isLocked ? (
          <>
            {/* FAQ (→ FAQPage) — styled accordion, only when the post carries one. */}
            <BlogFaqSection faq={post.seo?.faq} />

        {/* Sources — cohesive with the FAQ section (icon-chip heading + carded,
            divided rows) so the two closing sections read as one system. */}
        {post.sources.length > 0 ? (
          <section className="mx-auto mt-16 w-full max-w-[68ch] px-4">
            <div className="mb-5 flex items-center gap-3">
              <span
                aria-hidden="true"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary ring-1 ring-inset ring-primary/20"
              >
                <Library className="h-5 w-5" />
              </span>
              <h2 className="text-2xl font-semibold tracking-tight">
                {t('sources_heading', { defaultValue: 'Sources' })}
              </h2>
            </div>
            <ul
              className="divide-y overflow-hidden rounded-2xl border bg-card/40 shadow-sm"
              data-testid="blog-post-sources"
            >
              {post.sources.map((s) => (
                <li key={s.url}>
                  <a
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="group flex items-center gap-3 px-5 py-4 text-sm transition-colors hover:bg-primary/[0.04] focus-visible:bg-primary/[0.04] focus-visible:outline-none"
                  >
                    <ExternalLink
                      className="h-4 w-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 truncate font-medium text-foreground transition-colors group-hover:text-primary">
                      {s.title || s.url}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {/* Community layer (Track C2): reactions, comments, newsletter. The
            'blog-community' namespace is route-lazy — a local Suspense keeps
            the article visible while the engagement region hydrates. */}
        <div id="blog-engagement" className="scroll-mt-20">
          <Suspense
            fallback={
              <div className="mx-auto mt-10 w-full max-w-[68ch] px-4">
                <Skeleton className="h-8 w-40" />
              </div>
            }
          >
            <BlogEngagement
              slug={slug}
              likes={post.counts.likes}
              dislikes={post.counts.dislikes}
              commentCount={post.counts.comments}
              postId={post.id}
              onReactionCountsChange={handleReactionCounts}
              onCommentCountChange={handleCommentCount}
            />
          </Suspense>
        </div>
          </>
        ) : null}

        {/* Reader end-cap — topically-related posts (by tag), then more posts by
            this author. Both fail-soft (render nothing when they have no data). */}
        <RelatedReads tags={post.tags} excludeSlug={slug} />
        <MoreFromAuthor
          username={authorUsername}
          displayLabel={post.author?.username?.trim() || null}
          excludeSlug={slug}
        />
          </div>

          {/* Sticky right rail (xl+ only). `self-start` stops the aside from
              stretching to the row height so position:sticky can take hold; it
              lives in its own grid column, so it never overlaps the members
              gate in the article column. */}
          <aside
            className="hidden self-start xl:sticky xl:top-20 xl:block"
            data-testid="blog-rail-aside"
          >
            <ArticleRail slug={slug} isLocked={isLocked} progress={progress} contentKey={safeHtml} />
          </aside>
        </div>
      </main>

      {/* Floating engagement summary — appears once the reader scrolls in.
          Never on a locked post: the #blog-engagement anchor it jumps to only
          exists in the unlocked branch, so on a teaser/members post the pill
          would be an inert control. */}
      {showEngagementSummary && !isLocked ? (
        <button
          type="button"
          onClick={scrollToEngagement}
          aria-label={t('reactions_summary_aria', { defaultValue: 'Jump to reactions and comments' })}
          className={cn(
            'fixed bottom-5 left-1/2 z-40 inline-flex -translate-x-1/2 items-center gap-3 rounded-full border bg-background/90 px-4 py-2 text-sm font-medium shadow-lg ring-1 ring-black/5 backdrop-blur transition-all duration-300 hover:border-primary/40 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            progress > 0.05 ? 'opacity-100' : 'pointer-events-none translate-y-2 opacity-0',
          )}
          data-testid="blog-post-engagement-summary"
        >
          <span className="inline-flex items-center gap-1.5">
            <ThumbsUp className="h-4 w-4" aria-hidden="true" />
            <span className="tabular-nums">{totalReactions}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <MessageCircle className="h-4 w-4" aria-hidden="true" />
            <span className="tabular-nums">{pillComments}</span>
          </span>
        </button>
      ) : null}

      {/* Powered-by footer + CTA back into the tool */}
      <footer className="border-t bg-muted/30">
        <div className="mx-auto flex w-full max-w-4xl flex-wrap items-center justify-between gap-4 px-4 py-8">
          <p className="text-sm text-muted-foreground">{t('powered_by', { defaultValue: 'Powered by Fyxel' })}</p>
          <Button asChild variant="outline" size="sm" className="gap-2">
            <Link to="/tools/ai/ai-blog-writer" data-testid="blog-post-cta">
              <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
              {t('cta', { defaultValue: 'Write your own with the Fyxel AI Blog Writer' })}
            </Link>
          </Button>
        </div>
      </footer>
    </div>
  );
}
