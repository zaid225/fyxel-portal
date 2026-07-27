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

import { Suspense, useCallback, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useUser } from '@clerk/clerk-react';
import { Bookmark, Flame, Home, Loader2, MessageCircle, PenLine, Search, SearchX, Sparkles, Tag as TagIcon, ThumbsUp, UserRoundCheck, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { backendFetch } from '@/lib/runners/backend-fetch';
import { parseBlogPublicCard, unwrapBlogList, type BlogPublicCard } from '@/lib/schemas/blog';
import { NewsletterBox } from './engagement/NewsletterBox';
import { GridSkeleton, LeadCard, LeadSkeleton, PostCard, SectionHeading } from './BlogCards';
import { TagChipRow, useBlogTags } from './BlogTagChips';
import { FollowButton } from './FollowButton';
import { FollowingFeed } from './FollowingFeed';
import { SavedFeed } from './SavedFeed';
import { useBlogWindowScrollbar, useMyBlogCounts, useUserBlogAccent } from './useBlogHubPersonalization';
import { useMyUsername } from './engagement/useBlogEngagement';
import { useBlogSearch, BLOG_SEARCH_MIN_CHARS } from './useBlogSearch';

/** Feed sort/scope: keyset-newest, engagement re-sort, the follow graph, or saved. */
type BlogFeed = 'latest' | 'top' | 'following' | 'saved';

const PAGE_SIZE = 12;

/** Engagement score for the "Top" feed sort + the Featured rail (likes + comments). */
function cardEngagement(card: BlogPublicCard): number {
  return card.counts.likes + card.counts.comments;
}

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
  const { items: rawItems, nextCursor } = unwrapBlogList(await res.json());
  return {
    items: rawItems.map(parseBlogPublicCard).filter((c): c is BlogPublicCard => c !== null),
    nextCursor,
  };
}

/** One who-to-follow rail row (GET /api/blog/authors/suggested). */
interface SuggestedAuthor {
  username: string;
  name: string;
  avatarUrl: string | null;
  postCount: number;
  followerCount: number;
}

/**
 * Who-to-follow (site-audit batch): server-ranked authors (same decayed
 * engagement math as the Top sort). backendFetch carries the Clerk bearer, so
 * signed-in callers never see themselves or authors they already follow.
 * Fail-soft → [] (the rail card hides).
 */
async function fetchSuggestedAuthors(): Promise<SuggestedAuthor[]> {
  let res: Response;
  try {
    res = await backendFetch('/api/blog/authors/suggested', { method: 'GET' });
  } catch {
    return [];
  }
  const ct = res.headers.get('content-type') ?? '';
  if (!res.ok || !ct.includes('application/json')) return [];
  const body = (await res.json()) as { data?: unknown };
  const list = Array.isArray(body.data) ? body.data : [];
  return list.filter(
    (a): a is SuggestedAuthor =>
      !!a && typeof (a as SuggestedAuthor).username === 'string' && typeof (a as SuggestedAuthor).name === 'string',
  );
}

/**
 * Server-ranked "Top" feed (?sort=top): decayed engagement computed in SQL, so
 * the ranking is stable and covers ALL posts — the old client-side re-sort
 * only ranked the pages already loaded. Single page by design (no cursor).
 * Fail-soft → [] (the tab then falls back to the client-side sort).
 */
async function fetchTopList(): Promise<BlogPublicCard[]> {
  const qs = new URLSearchParams({ limit: String(PAGE_SIZE * 2), sort: 'top' });
  let res: Response;
  try {
    res = await backendFetch(`/api/blog/public?${qs.toString()}`, { method: 'GET' });
  } catch {
    return [];
  }
  const ct = res.headers.get('content-type') ?? '';
  if (res.status === 404 || !ct.includes('application/json') || !res.ok) return [];
  const { items } = unwrapBlogList(await res.json());
  return items.map(parseBlogPublicCard).filter((c): c is BlogPublicCard => c !== null);
}

// ── Left navigation rail (Medium 3-column: nav · feed · rail) ───────────────────

/**
 * The persistent left nav (xl+ only). Mirrors the Medium/dev.to home column:
 * primary feed navigation (Latest · Top · Following) that drives the same `feed`
 * state as the sticky sub-header tabs, a Write CTA, and a Topics list sourced
 * from the tag directory (links to the tag hubs). Hidden below xl, where the
 * sticky sub-header tabs carry navigation instead — so no capability is lost on
 * narrow screens.
 */
function BlogLeftNav({
  feed,
  setFeed,
  isSignedIn,
  tags,
}: {
  feed: BlogFeed;
  setFeed: (feed: BlogFeed) => void;
  isSignedIn: boolean | undefined;
  tags: { slug: string; name: string }[];
}) {
  const { t } = useTranslation('blog');
  const itemClass = (active: boolean) =>
    `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
      active
        ? 'bg-primary/10 text-foreground'
        : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'
    }`;
  return (
    <aside className="hidden xl:block" aria-label={t('nav_label', { defaultValue: 'Blog navigation' })}>
      <nav className="sticky top-20 flex flex-col gap-0.5" data-testid="blog-left-nav">
        <button type="button" onClick={() => setFeed('latest')} className={itemClass(feed === 'latest')} aria-current={feed === 'latest' ? 'page' : undefined}>
          <Home className="h-4 w-4 shrink-0" aria-hidden="true" />
          {t('feed_latest', { defaultValue: 'Latest' })}
        </button>
        <button type="button" onClick={() => setFeed('top')} className={itemClass(feed === 'top')} aria-current={feed === 'top' ? 'page' : undefined}>
          <Flame className="h-4 w-4 shrink-0" aria-hidden="true" />
          {t('feed_top', { defaultValue: 'Top' })}
        </button>
        {isSignedIn ? (
          <button type="button" onClick={() => setFeed('following')} className={itemClass(feed === 'following')} aria-current={feed === 'following' ? 'page' : undefined}>
            <UserRoundCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            {t('feed_following', { defaultValue: 'Following' })}
          </button>
        ) : null}
        {isSignedIn ? (
          <button type="button" onClick={() => setFeed('saved')} className={itemClass(feed === 'saved')} aria-current={feed === 'saved' ? 'page' : undefined}>
            <Bookmark className="h-4 w-4 shrink-0" aria-hidden="true" />
            {t('feed_saved', { defaultValue: 'Saved' })}
          </button>
        ) : null}

        <Button asChild size="sm" className="mt-4 justify-start gap-2" data-testid="blog-left-nav-write">
          <Link to="/tools/ai/ai-blog-writer">
            <PenLine className="h-4 w-4" aria-hidden="true" />
            {t('cta_short', { defaultValue: 'Write a post' })}
          </Link>
        </Button>

        {tags.length > 0 ? (
          <div className="mt-6">
            <p className="mb-2 flex items-center gap-1.5 px-3 text-[0.7rem] font-semibold uppercase tracking-wide text-muted-foreground">
              <TagIcon className="h-3 w-3" aria-hidden="true" />
              {t('nav_topics', { defaultValue: 'Topics' })}
            </p>
            <div className="flex flex-col">
              {tags.slice(0, 8).map((tag) => (
                <Link
                  key={tag.slug}
                  to={`/blog/tag/${tag.slug}`}
                  className="truncate rounded-lg px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {tag.name}
                </Link>
              ))}
            </div>
          </div>
        ) : null}
      </nav>
    </aside>
  );
}

// ── Page ───────────────────────────────────────────────────────────────────────

export default function BlogIndexPage() {
  const { t } = useTranslation('blog');
  const tagsQuery = useBlogTags();
  const tags = tagsQuery.data ?? [];
  const { isSignedIn, user } = useUser();

  // Active feed lives in the URL (?feed=top|following; Latest = no param) so the
  // browser Back button and shared links preserve the tab — a local useState
  // reset to Latest whenever the reader returned from a post. Derived (not
  // mirrored into state): the param is the single source of truth. Unknown
  // values, and `following` while signed-out, degrade to Latest.
  const [searchParams, setSearchParams] = useSearchParams();
  const feedParam = searchParams.get('feed');
  const feed: BlogFeed =
    feedParam === 'top'
      ? 'top'
      : feedParam === 'following' && isSignedIn
        ? 'following'
        : feedParam === 'saved' && isSignedIn
          ? 'saved'
          : 'latest';
  const setFeed = useCallback(
    (next: BlogFeed) => {
      // Replace-style so switching tabs doesn't push a new history entry (only
      // navigating INTO the blog, or Back OUT of it, should move history).
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev);
          if (next === 'latest') params.delete('feed');
          else params.set('feed', next);
          return params;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );
  const isFollowingFeed = feed === 'following';
  const isSavedFeed = feed === 'saved';

  // Reader search — debounced query against the public search endpoint. The
  // input value lives here so both the sub-header field and the results panel
  // read one source of truth; the hook owns the request + loading/unavailable.
  const [searchInput, setSearchInput] = useState('');
  const search = useBlogSearch(searchInput);
  const trimmedQuery = searchInput.trim();
  // Panel visibility tracks the RAW input (immediate) so the feed returns the
  // moment the query is cleared; the in-panel skeleton covers the debounce gap.
  const isSearching = trimmedQuery.length >= BLOG_SEARCH_MIN_CHARS;
  const clearSearch = () => setSearchInput('');

  // Mobile search (<sm): the sticky sub-header has no room for the inline field,
  // so a toggle icon expands a full-width search row beneath it. Same searchInput
  // state + hook — no duplicated request logic. Opening focuses the input;
  // closing clears the query so the feed returns.
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const mobileSearchRef = useRef<HTMLInputElement>(null);
  const openMobileSearch = () => {
    setMobileSearchOpen(true);
    // Focus after the row has mounted.
    requestAnimationFrame(() => mobileSearchRef.current?.focus());
  };
  const closeMobileSearch = () => {
    setMobileSearchOpen(false);
    clearSearch();
  };

  // Visible feed tabs, in DOM order (Following is signed-in only) — drives the
  // tablist roving-focus keyboard model (arrow/Home/End) below.
  const feedTabs: BlogFeed[] = isSignedIn ? ['latest', 'top', 'following', 'saved'] : ['latest', 'top'];
  const onFeedTabsKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = feedTabs.indexOf(feed);
    if (i === -1) return;
    let next = i;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (i + 1) % feedTabs.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (i - 1 + feedTabs.length) % feedTabs.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = feedTabs.length - 1;
    else return;
    e.preventDefault();
    const target = feedTabs[next]!;
    setFeed(target);
    // Move focus with selection (roving tabindex) so keyboard + AT track the tab.
    if (typeof document !== 'undefined') {
      document.getElementById(`blog-feed-tab-${target}`)?.focus();
    }
  };

  // Warm document scrollbar while the hub is mounted + signed-in personalization
  // (post counts for the rail, and an optional per-user blog-theme accent tint —
  // both feature-detected + fail-soft; anonymous users get the warm default).
  useBlogWindowScrollbar();
  const myCounts = useMyBlogCounts();
  const userAccent = useUserBlogAccent();

  const query = useInfiniteQuery({
    queryKey: ['blog', 'public', 'index'],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => fetchPublicList(pageParam),
    getNextPageParam: (last) => last.nextCursor,
    retry: false,
    staleTime: 60_000,
  });

  const cards = useMemo(() => (query.data ? query.data.pages.flatMap((p) => p.items) : []), [query.data]);

  // Server-ranked Top (?sort=top, decayed engagement over ALL posts). Fetched
  // only while the tab is active; empty/failed → the client-side fallback below.
  const topQuery = useQuery({
    queryKey: ['blog', 'public', 'top'],
    queryFn: fetchTopList,
    enabled: feed === 'top',
    retry: false,
    staleTime: 60_000,
  });
  const serverTop = feed === 'top' && (topQuery.data?.length ?? 0) > 0 ? topQuery.data! : null;

  // Who-to-follow rail (xl+ only renders the rail; cheap + fail-soft-hidden).
  const suggestedQuery = useQuery({
    queryKey: ['blog', 'authors', 'suggested', isSignedIn ? 'me' : 'anon'],
    queryFn: fetchSuggestedAuthors,
    retry: false,
    staleTime: 300_000,
  });
  // Belt-and-suspenders self-exclusion: the SERVER already excludes the caller
  // when the request carries a session, but the suggestion fetch can race
  // Clerk's token load and go out anonymous — which showed signed-in authors
  // THEIR OWN row with a Follow button (the API rejects self-follow with a
  // 400, so the button just errored — user-reported). Filter by claimed
  // username client-side so your own row never renders regardless of timing.
  const { username: myUsername } = useMyUsername();
  const suggestedAuthors = (suggestedQuery.data ?? []).filter(
    (a) => !myUsername || a.username.toLowerCase() !== myUsername.toLowerCase(),
  );

  // "Latest" keeps the keyset (newest-first) order; "Top" prefers the server
  // ranking and degrades to re-sorting the loaded pages by raw engagement.
  const orderedCards = useMemo(() => {
    if (feed === 'latest') return cards;
    if (serverTop) return serverTop;
    return [...cards].sort((a, b) => cardEngagement(b) - cardEngagement(a));
  }, [cards, feed, serverTop]);
  const [feature, ...rest] = orderedCards;

  // Featured rail — the most-engaged loaded posts. Only shown once at least one
  // post has any reactions/comments (otherwise it's a noisy echo of the feed).
  const featured = useMemo(() => {
    const ranked = [...cards].sort((a, b) => cardEngagement(b) - cardEngagement(a));
    return ranked[0] && cardEngagement(ranked[0]) > 0 ? ranked.slice(0, 5) : [];
  }, [cards]);

  const displayName = (isSignedIn && (user?.firstName || user?.username)) || null;

  return (
    <div
      className="min-h-screen bg-background text-foreground"
      data-blog-surface=""
      // Per-user tint: when a signed-in user has a saved blog theme, override the
      // --blog-accent* vars so the hub's warm accents adopt their theme; absent →
      // no style, so the CSS warm-palette default applies.
      style={userAccent.style ?? undefined}
      data-blog-accent-source={userAccent.style ? 'user' : 'default'}
    >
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

      {/* Sticky feed sub-header — Latest | Top tabs + tag-nav chips. The chip row
          hides on xl where the right rail carries the tag list instead. */}
      <div className="sticky top-0 z-30 border-y bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
        <div className="mx-auto flex w-full max-w-7xl items-center gap-4 px-4 py-3">
          <div
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border bg-muted/40 p-0.5"
            role="tablist"
            aria-label={t('feed_tabs_label', { defaultValue: 'Sort posts' })}
            onKeyDown={onFeedTabsKeyDown}
            data-testid="blog-feed-tabs"
          >
            <button
              type="button"
              role="tab"
              id="blog-feed-tab-latest"
              aria-selected={feed === 'latest'}
              aria-controls="blog-feed-panel"
              tabIndex={feed === 'latest' ? 0 : -1}
              onClick={() => setFeed('latest')}
              className={`inline-flex items-center gap-1.5 rounded-[0.4rem] px-3 py-1 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                feed === 'latest' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
              }`}
              data-testid="blog-feed-latest"
            >
              <span aria-hidden="true" className="relative flex h-2 w-2">
                {feed === 'latest' ? (
                  <span className="absolute inline-flex h-full w-full rounded-full bg-primary/60 motion-safe:animate-ping" />
                ) : null}
                <span className={`relative inline-flex h-2 w-2 rounded-full ${feed === 'latest' ? 'bg-primary' : 'bg-muted-foreground/40'}`} />
              </span>
              {t('feed_latest', { defaultValue: 'Latest' })}
            </button>
            <button
              type="button"
              role="tab"
              id="blog-feed-tab-top"
              aria-selected={feed === 'top'}
              aria-controls="blog-feed-panel"
              tabIndex={feed === 'top' ? 0 : -1}
              onClick={() => setFeed('top')}
              className={`inline-flex items-center gap-1.5 rounded-[0.4rem] px-3 py-1 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                feed === 'top' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
              }`}
              data-testid="blog-feed-top"
            >
              <Flame className="h-3.5 w-3.5" aria-hidden="true" />
              {t('feed_top', { defaultValue: 'Top' })}
            </button>
            {/* Following — signed-in only; hidden entirely when anonymous. */}
            {isSignedIn ? (
              <button
                type="button"
                role="tab"
                id="blog-feed-tab-following"
                aria-selected={feed === 'following'}
                aria-controls="blog-feed-panel"
                tabIndex={feed === 'following' ? 0 : -1}
                onClick={() => setFeed('following')}
                className={`inline-flex items-center gap-1.5 rounded-[0.4rem] px-3 py-1 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  feed === 'following' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                }`}
                data-testid="blog-feed-following"
              >
                <UserRoundCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {t('feed_following', { defaultValue: 'Following' })}
              </button>
            ) : null}
            {/* Saved — signed-in only; hidden entirely when anonymous. */}
            {isSignedIn ? (
              <button
                type="button"
                role="tab"
                id="blog-feed-tab-saved"
                aria-selected={feed === 'saved'}
                aria-controls="blog-feed-panel"
                tabIndex={feed === 'saved' ? 0 : -1}
                onClick={() => setFeed('saved')}
                className={`inline-flex items-center gap-1.5 rounded-[0.4rem] px-3 py-1 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  feed === 'saved' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                }`}
                data-testid="blog-feed-saved"
              >
                <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                {t('feed_saved', { defaultValue: 'Saved' })}
              </button>
            ) : null}
          </div>
          <TagChipRow tags={tags} className="min-w-0 xl:hidden" />

          {/* Mobile search toggle (<sm) — expands the full-width row below. */}
          <button
            type="button"
            onClick={() => (mobileSearchOpen ? closeMobileSearch() : openMobileSearch())}
            aria-expanded={mobileSearchOpen}
            aria-controls="blog-mobile-search"
            aria-label={t('search_aria', { defaultValue: 'Search blog posts' })}
            className="ml-auto flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:hidden"
            data-testid="blog-mobile-search-toggle"
          >
            {mobileSearchOpen ? <X className="h-4 w-4" aria-hidden="true" /> : <Search className="h-4 w-4" aria-hidden="true" />}
          </button>

          {/* Reader search — right-aligned; hidden on the tightest widths so the
              tabs + tag chips keep priority there (mobile uses the toggle above). */}
          <div role="search" className="relative ml-auto hidden shrink-0 items-center sm:flex">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => {
                // Escape clears the query and returns to the feed (input keeps focus).
                if (e.key === 'Escape' && searchInput) {
                  e.preventDefault();
                  clearSearch();
                }
              }}
              placeholder={t('search_placeholder', { defaultValue: 'Search posts…' })}
              aria-label={t('search_aria', { defaultValue: 'Search blog posts' })}
              className={cn(
                'h-9 w-44 rounded-full bg-background pl-9 lg:w-56 [&::-webkit-search-cancel-button]:hidden',
                searchInput ? 'pr-9' : 'pr-3',
              )}
              data-testid="blog-search-input"
            />
            {searchInput ? (
              <button
                type="button"
                onClick={clearSearch}
                aria-label={t('search_clear', { defaultValue: 'Clear search' })}
                className="absolute right-1.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors before:absolute before:left-1/2 before:top-1/2 before:h-10 before:w-10 before:-translate-x-1/2 before:-translate-y-1/2 before:content-[''] hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                data-testid="blog-search-clear"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>

        {/* Expanding mobile search row (<sm) — same query state as desktop. */}
        {mobileSearchOpen ? (
          <div id="blog-mobile-search" role="search" className="border-t px-4 py-2 sm:hidden">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                ref={mobileSearchRef}
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                onKeyDown={(e) => {
                  // Escape closes the row and clears the query (input keeps focus
                  // until it unmounts) — returns the reader to the feed.
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    closeMobileSearch();
                  }
                }}
                placeholder={t('search_placeholder', { defaultValue: 'Search posts…' })}
                aria-label={t('search_aria', { defaultValue: 'Search blog posts' })}
                className={cn(
                  'h-9 w-full rounded-full bg-background pl-9 [&::-webkit-search-cancel-button]:hidden',
                  searchInput ? 'pr-9' : 'pr-3',
                )}
                data-testid="blog-mobile-search-input"
              />
              {searchInput ? (
                <button
                  type="button"
                  onClick={clearSearch}
                  aria-label={t('search_clear', { defaultValue: 'Clear search' })}
                  className="absolute right-1.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors before:absolute before:left-1/2 before:top-1/2 before:h-10 before:w-10 before:-translate-x-1/2 before:-translate-y-1/2 before:content-[''] hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  data-testid="blog-mobile-search-clear"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      <main className="mx-auto w-full max-w-7xl px-4 pb-20 pt-8 xl:grid xl:grid-cols-[13rem_minmax(0,1fr)] xl:gap-10">
        <BlogLeftNav feed={feed} setFeed={setFeed} isSignedIn={isSignedIn} tags={tags} />

        <div
          className="min-w-0"
          id="blog-feed-panel"
          role="tabpanel"
          aria-labelledby={`blog-feed-tab-${feed}`}
          tabIndex={0}
        >
        {isSearching ? (
          /* Search results replace the feed while a query is active; clearing
             the input restores the feed (and the active tab) untouched. */
          <section aria-live="polite" aria-busy={search.isLoading} data-testid="blog-search-results">
            {search.unavailable ? (
              <p className="text-sm text-muted-foreground" data-testid="blog-search-unavailable">
                {t('search_unavailable', { defaultValue: "Search isn't available yet." })}
              </p>
            ) : search.isLoading ? (
              <GridSkeleton />
            ) : (
              <>
                <div className="mb-6 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <h2
                    className="text-balance text-xl font-bold tracking-tight md:text-2xl"
                    data-testid="blog-search-heading"
                  >
                    {t('search_results_for', { q: trimmedQuery, defaultValue: 'Results for “{q}”' })}
                  </h2>
                  <p className="shrink-0 text-sm tabular-nums text-muted-foreground">
                    {t('search_count', {
                      count: search.items.length,
                      defaultValue: '{count, plural, one {# post} other {# posts}}',
                    })}
                  </p>
                </div>
                {search.items.length === 0 ? (
                  <div
                    className="flex flex-col items-center rounded-3xl border border-dashed bg-muted/20 px-6 py-20 text-center"
                    data-testid="blog-search-empty"
                  >
                    <span
                      aria-hidden="true"
                      className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary ring-1 ring-inset ring-primary/20"
                    >
                      <SearchX className="h-6 w-6" />
                    </span>
                    <p className="mt-4 text-base font-medium">
                      {t('search_empty', { q: trimmedQuery, defaultValue: 'No posts match “{q}”.' })}
                    </p>
                    <Button variant="outline" size="sm" className="mt-5 gap-1.5" onClick={clearSearch}>
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('search_clear', { defaultValue: 'Clear search' })}
                    </Button>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                      {search.items.map((card) => (
                        <PostCard key={card.slug} card={card} />
                      ))}
                    </div>
                    {/* A full page of matches → tell the reader to narrow, since
                        the search endpoint returns only the top results. */}
                    {search.items.length === 10 ? (
                      <p
                        className="mt-8 text-center text-sm text-muted-foreground"
                        data-testid="blog-search-top-hint"
                      >
                        {t('search_top_hint', {
                          defaultValue: 'Showing top matches — refine your search to narrow further.',
                        })}
                      </p>
                    ) : null}
                  </>
                )}
              </>
            )}
          </section>
        ) : isFollowingFeed ? (
          <FollowingFeed />
        ) : isSavedFeed ? (
          <SavedFeed />
        ) : query.isPending ? (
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
                {/* Load-more pages the keyset feed; the server Top ranking is a
                    single page by design (a decayed rank isn't keyset-stable). */}
                {query.hasNextPage && !serverTop ? (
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
                ) : orderedCards.length > 0 ? (
                  <p className="mt-10 text-center text-sm text-muted-foreground" data-testid="blog-index-end">
                    {t('end_of_list', { defaultValue: "You're all caught up." })}
                  </p>
                ) : null}
              </div>

              {/* Slim right rail (xl+): personal block · featured · topics. */}
              <aside className="hidden xl:block">
                <div className="sticky top-20 flex flex-col gap-5">
                  {/* Personal block when signed in; write CTA otherwise. */}
                  {isSignedIn ? (
                    <div className="blog-soft-bg rounded-2xl border p-5" data-testid="blog-rail-personal">
                      <div className="flex items-center gap-3">
                        {user?.imageUrl ? (
                          <img
                            src={user.imageUrl}
                            alt=""
                            width={40}
                            height={40}
                            className="h-10 w-10 rounded-full object-cover"
                          />
                        ) : (
                          <span
                            aria-hidden="true"
                            className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/15 text-sm font-semibold text-primary"
                          >
                            {(displayName ?? 'F').slice(0, 1).toUpperCase()}
                          </span>
                        )}
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">
                            {displayName ?? t('rail_personal_heading', { defaultValue: 'Your writing' })}
                          </p>
                          <Link
                            to="/tools/ai/ai-blog-writer/posts"
                            className="rounded text-xs font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            data-testid="blog-rail-your-posts"
                          >
                            {t('rail_your_posts', { defaultValue: 'Your posts' })}
                          </Link>
                        </div>
                      </div>
                      {/* Blog count — fail-soft: hidden until the owner projection
                          resolves (or if the route is unavailable). */}
                      {typeof myCounts.published === 'number' ? (
                        <p
                          className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground"
                          data-testid="blog-rail-post-count"
                        >
                          <span className="font-medium text-foreground">
                            {t('rail_published_summary', {
                              count: myCounts.published,
                              defaultValue: '{count, plural, one {# published post} other {# published posts}}',
                            })}
                          </span>
                          {typeof myCounts.drafts === 'number' && myCounts.drafts > 0 ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>
                                {t('rail_drafts_summary', {
                                  count: myCounts.drafts,
                                  defaultValue: '{count, plural, one {# draft} other {# drafts}}',
                                })}
                              </span>
                            </>
                          ) : null}
                        </p>
                      ) : null}
                      <Button asChild size="sm" className="mt-4 w-full gap-1.5">
                        <Link to="/tools/ai/ai-blog-writer" data-testid="blog-rail-new-post">
                          <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
                          {t('rail_new_post', { defaultValue: 'New post' })}
                        </Link>
                      </Button>
                    </div>
                  ) : (
                    <div className="blog-soft-bg rounded-2xl border p-5">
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
                  )}

                  {/* Featured — the most-engaged loaded posts. */}
                  {featured.length > 0 ? (
                    <div className="rounded-2xl border p-5" data-testid="blog-rail-featured">
                      <SectionHeading icon={Sparkles}>
                        {t('rail_featured_heading', { defaultValue: 'Featured' })}
                      </SectionHeading>
                      <ol className="mt-4 space-y-3.5">
                        {featured.map((card, i) => (
                          <li key={card.slug}>
                            <Link
                              to={`/blog/${card.slug}`}
                              className="group flex gap-3 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <span className="text-sm font-bold tabular-nums text-muted-foreground/60">
                                {i + 1}
                              </span>
                              <span className="min-w-0">
                                <span className="line-clamp-2 text-sm font-medium leading-snug transition-colors group-hover:text-primary">
                                  {card.title}
                                </span>
                                <span className="mt-1 flex items-center gap-3 text-xs text-muted-foreground">
                                  {card.counts.likes > 0 ? (
                                    <span className="inline-flex items-center gap-1">
                                      <ThumbsUp className="h-3 w-3" aria-hidden="true" />
                                      <span className="tabular-nums">{card.counts.likes}</span>
                                    </span>
                                  ) : null}
                                  {card.counts.comments > 0 ? (
                                    <span className="inline-flex items-center gap-1">
                                      <MessageCircle className="h-3 w-3" aria-hidden="true" />
                                      <span className="tabular-nums">{card.counts.comments}</span>
                                    </span>
                                  ) : null}
                                </span>
                              </span>
                            </Link>
                          </li>
                        ))}
                      </ol>
                    </div>
                  ) : null}

                  {/* Who to follow — server-ranked authors (hides when empty). */}
                  {suggestedAuthors.length > 0 ? (
                    <div className="rounded-2xl border p-5" data-testid="blog-rail-suggested">
                      <SectionHeading icon={UserRoundCheck}>
                        {t('rail_suggested_heading', { defaultValue: 'Who to follow' })}
                      </SectionHeading>
                      <ul className="mt-4 space-y-3.5">
                        {suggestedAuthors.map((a) => (
                          <li key={a.username} className="flex items-center gap-3">
                            {a.avatarUrl ? (
                              <img
                                src={a.avatarUrl}
                                alt=""
                                width={32}
                                height={32}
                                loading="lazy"
                                className="h-8 w-8 shrink-0 rounded-full object-cover"
                              />
                            ) : (
                              <span
                                aria-hidden="true"
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary"
                              >
                                {a.name.slice(0, 1).toUpperCase()}
                              </span>
                            )}
                            <span className="min-w-0 flex-1">
                              <Link
                                to={`/blog/author/${a.username}`}
                                className="block truncate rounded text-sm font-medium leading-tight hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                {a.name}
                              </Link>
                              <span className="block truncate text-xs text-muted-foreground">
                                {t('rail_suggested_meta', {
                                  count: a.postCount,
                                  defaultValue: '{count, plural, one {# post} other {# posts}}',
                                })}
                              </span>
                            </span>
                            <FollowButton username={a.username} size="sm" />
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {/* Recommended topics. */}
                  {tags.length > 0 ? (
                    <div className="rounded-2xl border p-5">
                      <SectionHeading icon={TagIcon}>
                        {t('rail_tags_heading', { defaultValue: 'Recommended topics' })}
                      </SectionHeading>
                      <div className="mt-4 flex flex-wrap gap-2">
                        {tags.slice(0, 14).map((tag) => (
                          <Link
                            key={tag.slug}
                            to={`/blog/tag/${tag.slug}`}
                            className="blog-chip inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                          >
                            {tag.name}
                          </Link>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              </aside>
            </div>
          </>
        )}
        </div>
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
