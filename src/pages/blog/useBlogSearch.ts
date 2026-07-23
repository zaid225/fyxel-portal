// Reader search for the public /blog index.
//
// Debounced, anonymous-friendly search against the public search endpoint
// (GET /api/blog/public/search?q=&limit=). The endpoint may 404 until it
// deploys, so the fetch is FAIL-SOFT: any network error / 404 / non-JSON /
// non-2xx resolves to `{ items: [], unavailable: true }` rather than throwing —
// the index then shows a muted "search isn't available yet" line instead of an
// error wall (same posture as `fetchPublicList` in BlogIndexPage).
//
// Response shape (contract): { items: BlogPublicCard[], q: string }. `items`
// uses the SAME card projection as the public list endpoint, so we reuse
// `unwrapBlogList` + `parseBlogPublicCard` (unwrapBlogList tolerates the bare
// `{ items }` shape as well as a `{ data: [] }` envelope, so the reader survives
// either wire shape the backend lands with).

import { useQuery } from '@tanstack/react-query';

import { useDebounce } from '@/hooks/useDebounce';
import { backendFetch } from '@/lib/runners/backend-fetch';
import { parseBlogPublicCard, unwrapBlogList, type BlogPublicCard } from '@/lib/schemas/blog';

/** Below this length the query is never sent (the backend returns empty anyway). */
export const BLOG_SEARCH_MIN_CHARS = 2;
/** Debounce before a keystroke turns into a request. */
export const BLOG_SEARCH_DEBOUNCE_MS = 300;
const BLOG_SEARCH_LIMIT = 10;

export interface BlogSearchState {
  items: BlogPublicCard[];
  /** The search endpoint isn't reachable (404 / offline / non-JSON) — degrade quietly. */
  unavailable: boolean;
}

/**
 * Fetch one page of search results. Never rejects — mirrors `fetchPublicList`'s
 * degrade-to-empty behavior, but distinguishes "no matches" (`unavailable:false`,
 * empty items) from "endpoint down" (`unavailable:true`) so the UI can show the
 * right message. Exported for unit testing at the fetch boundary.
 */
export async function fetchBlogSearch(q: string): Promise<BlogSearchState> {
  const qs = new URLSearchParams({ q, limit: String(BLOG_SEARCH_LIMIT) });
  let res: Response;
  try {
    res = await backendFetch(`/api/blog/public/search?${qs.toString()}`, { method: 'GET' });
  } catch {
    return { items: [], unavailable: true };
  }
  const ct = res.headers.get('content-type') ?? '';
  // Not deployed (404 / SPA HTML fallback) or a server error → search unavailable.
  if (res.status === 404 || !ct.includes('application/json') || !res.ok) {
    return { items: [], unavailable: true };
  }
  const { items: rawItems } = unwrapBlogList(await res.json());
  return {
    items: rawItems.map(parseBlogPublicCard).filter((c): c is BlogPublicCard => c !== null),
    unavailable: false,
  };
}

export interface UseBlogSearchResult {
  /** The trimmed, debounced query actually sent to the backend (`''` when inactive). */
  debouncedQ: string;
  /** True once the debounced query meets the min length — the request is live. */
  isActive: boolean;
  /** Parsed result cards (empty while loading, on no-match, or when unavailable). */
  items: BlogPublicCard[];
  /**
   * Show a skeleton: the request is in flight OR the input is a searchable query
   * whose debounce hasn't settled yet (prevents a premature empty-state flash
   * between the keystroke and the fetch).
   */
  isLoading: boolean;
  /** Fail-soft: the search endpoint is unreachable — show a muted notice. */
  unavailable: boolean;
}

/**
 * Reader search hook. Debounces the raw input, only queries at ≥2 chars, caches
 * per debounced query for 60s, and never retries (a 404 means "not deployed",
 * not "try again"). The caller owns the input value + panel visibility; this
 * hook owns the request lifecycle and derived loading state.
 */
export function useBlogSearch(q: string): UseBlogSearchResult {
  const trimmed = q.trim();
  const debouncedQ = useDebounce(trimmed, BLOG_SEARCH_DEBOUNCE_MS);
  const isActive = debouncedQ.length >= BLOG_SEARCH_MIN_CHARS;

  const query = useQuery({
    queryKey: ['blog', 'public', 'search', debouncedQ],
    queryFn: () => fetchBlogSearch(debouncedQ),
    enabled: isActive,
    retry: false,
    staleTime: 60_000,
  });

  // The user has typed a searchable query but the debounce hasn't propagated it
  // yet — treat that gap as loading so the panel shows a skeleton, not an empty
  // "no matches" state, before the request even fires.
  const isSettling = trimmed.length >= BLOG_SEARCH_MIN_CHARS && trimmed !== debouncedQ;

  return {
    debouncedQ,
    isActive,
    items: query.data?.items ?? [],
    isLoading: isSettling || (isActive && query.isLoading),
    unavailable: query.data?.unavailable ?? false,
  };
}
