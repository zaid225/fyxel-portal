// useToolsCatalog (T-68).
//
// TanStack Query hook over `GET /api/tools` — the single source of truth
// for the sidebar's category list and the (future) public catalog UI.
//
// Contract (planning/sidebar-navigation-prd.md v2 §10.2 + backend
// fyxel-backend/src/routes/tools/index.ts):
//   - Endpoint:   /api/tools?includeComingSoon=true
//   - Response:   { success: true, categories: PublicCategory[] }
//   - Cache:      backend sets `Cache-Control: max-age=60`; client mirrors
//                 with `staleTime: 60_000` so re-mounts within the window
//                 hit cache without revalidation.
//   - Key:        ['tools', 'public-catalog'] — stable; CatalogPrefetcher
//                 uses the same key to warm the cache on app mount.
//
// Field shape mirrors the wire payload from the Drizzle select (snake_case
// for DB-mirrored fields). When PRD-04 §6.10 ships `metadata.alsoIn`
// duplication and the camelCase renorm, this type evolves in lockstep.
//
// `gcTime: 5 * 60_000` matches the sidebar PRD §10.2 cache window. No
// `refetchOnWindowFocus` — the catalog is essentially static; admin
// `is_active` toggles propagate within the 60s `staleTime` boundary, which
// matches the PRD's stated acceptable freshness window (PRD §2 goal 1 +
// §10.4).

import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { isProxyStubComingSoon } from '@/lib/runners/proxy-stub-coming-soon';

/** Optional enrichment metadata (Batch 1) carried in tools.metadata. Data only — no UI yet. */
export interface ToolEnrichment {
  long_description?: string;
  keywords?: string[];
  examples?: { title: string; input: string; output: string }[];
  faq?: { q: string; a: string }[];
  use_cases?: string[];
  seo_title?: string;
  seo_description?: string;
  schema_version?: number;
}

export interface PublicTool {
  id: string;
  slug: string;
  category_id: string;
  name: string;
  description_md: string | null;
  input_type: string;
  output_type: string;
  /** `'free'` or a paid plan key. Sidebar shows a `Pro` badge when not `'free'`. */
  plan_gate: string;
  metadata: (Record<string, unknown> & Partial<ToolEnrichment>) | null;
  sort_order: number;
  is_active: boolean;
  /**
   * ISO timestamp of when the tool row was created. Recently added to the
   * payload; the sidebar uses it to drive the `New` badge (<14d). May be
   * a string, `null`, or absent on older deploys — always guard before use.
   */
  created_at?: string | null;
}

export interface PublicCategory {
  id: string;
  slug: string;
  name: string;
  icon: string | null;
  description: string | null;
  sort_order: number;
  is_active: boolean;
  metadata: Record<string, unknown> | null;
  tools: PublicTool[];
}

export interface PublicCategoriesResponse {
  success: true;
  /**
   * Region stamp added by the backend geo middleware (localization
   * blueprint §4 Step 2). `country` is an ISO-3166 alpha-2 code or `null`
   * when the Worker couldn't resolve it. Optional so older backends (and
   * test fixtures) that don't stamp it still typecheck — a missing `geo`
   * resolves to region "unknown" (fail-open) downstream.
   */
  geo?: { country: string | null };
  categories: PublicCategory[];
}

/**
 * The normalized catalog payload the shared query resolves to. Splitting the
 * region out of the categories array lets two thin `select`s ride the SAME
 * TanStack query: `useToolsCatalog` selects `.categories` (its historical
 * `PublicCategory[]` contract, unchanged for every consumer) and `useRegion`
 * selects `.country` — so region is readable app-wide without a second
 * request. See `hooks/useRegion.ts`.
 */
export interface ToolsCatalog {
  categories: PublicCategory[];
  country: string | null;
}

export const TOOLS_CATALOG_QUERY_KEY = ['tools', 'public-catalog'] as const;
export const TOOLS_CATALOG_PATH = '/api/tools?includeComingSoon=true';
export const TOOLS_CATALOG_STALE_TIME = 60_000;
const TOOLS_CATALOG_GC_TIME = 5 * 60_000;

/**
 * Normalize a catalog category's slug to the FE-routing convention:
 * underscores → hyphens. The backend's tool-categories seed writes
 * `slug: c.id` verbatim — and inventory category ids use underscores
 * (`json_data`, `encoding_security`, `time_date`, …). React Router's
 * URL parser treats underscores as literal characters but every
 * sidebar link + every page test fixture in this repo expects
 * hyphenated route segments. Normalizing on the way in is cheaper than
 * rewriting every consumer to handle both forms.
 *
 * Idempotent — passing an already-hyphenated slug returns it unchanged.
 */
export function normalizeCategorySlug(rawSlug: string): string {
  return rawSlug.replace(/_/g, '-');
}

/**
 * Normalize a catalog tool's slug to the FE-routing convention. The
 * backend's tools-inventory seed (`deriveSlug` in
 * `fyxel-backend/src/db/seeds/tools-inventory.ts`) strips only the
 * leading `/tools/` from the inventory's full slug — leaving 2-segment
 * values like `"code-dev/html-beautify"` or `"text/case-converter"` in
 * the DB. The FE route `/tools/:category/:slug` expects a SINGLE-segment
 * value for `:slug`, so we take the last `/`-separated segment as the
 * canonical tool slug.
 *
 * If the slug is already single-segment, this is a no-op. If the
 * backend seed is fixed later to write single-segment slugs directly,
 * this normalization stays correct (idempotent). Defensive against
 * empty strings — returns the raw value as a last resort.
 */
export function normalizeToolSlug(rawSlug: string): string {
  if (!rawSlug) return rawSlug;
  const parts = rawSlug.split('/');
  const tail = parts[parts.length - 1];
  return tail && tail.length > 0 ? tail : rawSlug;
}

/**
 * Force `metadata.comingSoon = true` for tools whose backend proxy route
 * doesn't exist yet (see `PROXY_STUB_COMING_SOON`). This is the code-level
 * mitigation for the audit-2026-07-04 §1 "dead stub" finding: without it
 * these 17 tools render as ordinary clickable sidebar links + live Run
 * buttons that 404 on every click. Flagging them coming-soon here — at the
 * single catalog boundary — makes the sidebar, category listings, and
 * global search all show the "Soon" badge / inert state via their existing
 * `metadata.comingSoon` reads. The per-tool dispatcher applies the same
 * guard so the tool page presents coming-soon instead of the broken runner.
 *
 * The live-API row carries the inventory id under `metadata.tool_id` (the
 * `tools.id` column is a random UUID); test/fallback fixtures put it on
 * `t.id` directly. We check both against the set so the injection fires in
 * every shape. Preserves all other metadata (including `tool_id`) so the
 * dispatcher's `resolveInventoryToolId` still works. Pure — does not mutate
 * the input.
 */
function applyProxyStubComingSoon(t: PublicTool): PublicTool {
  const metaToolId = (t.metadata as Record<string, unknown> | null)?.tool_id;
  const isDeadStub =
    isProxyStubComingSoon(t.id) ||
    (typeof metaToolId === 'string' && isProxyStubComingSoon(metaToolId));
  if (!isDeadStub) return t;
  return { ...t, metadata: { ...(t.metadata ?? {}), comingSoon: true } };
}

/**
 * Apply slug normalization to a fresh catalog payload. Pure — does not
 * mutate the input.
 */
function normalizeCatalog(categories: PublicCategory[]): PublicCategory[] {
  return categories.map((c) => ({
    ...c,
    slug: normalizeCategorySlug(c.slug),
    tools: c.tools.map((t) =>
      applyProxyStubComingSoon({
        ...t,
        slug: normalizeToolSlug(t.slug),
      }),
    ),
  }));
}

/**
 * Shared fetcher used by both the hook and the CatalogPrefetcher so that
 * the prefetched payload is byte-identical to what the hook would resolve.
 *
 * Slug normalization is applied here (the catalog boundary) so every
 * downstream consumer — sidebar links, ToolDetailPage lookup,
 * breadcrumb URLs, related-tools links, the JSON-LD `url` field — sees
 * a consistent, FE-routable slug shape. See `normalizeCategorySlug` /
 * `normalizeToolSlug` JSDoc for the backend-seed root cause.
 */
export async function fetchToolsCatalog({
  signal,
}: { signal?: AbortSignal } = {}): Promise<ToolsCatalog> {
  const res = await api.get<PublicCategoriesResponse>(TOOLS_CATALOG_PATH, { signal });
  return {
    categories: normalizeCatalog(res.categories),
    // Missing/absent `geo` ⇒ region unknown ⇒ fail-open downstream.
    country: res.geo?.country ?? null,
  };
}

/**
 * `select` projecting the shared query down to just the categories array —
 * the historical `useToolsCatalog` contract. Module-scoped (stable
 * reference) so TanStack memoizes it and consumers don't re-render on an
 * inline-closure identity change.
 */
const selectCategories = (data: ToolsCatalog): PublicCategory[] => data.categories;

export function useToolsCatalog(): UseQueryResult<PublicCategory[], Error> {
  return useQuery({
    queryKey: TOOLS_CATALOG_QUERY_KEY,
    queryFn: ({ signal }) => fetchToolsCatalog({ signal }),
    // The query now caches `{ categories, country }`; this select preserves
    // the `PublicCategory[]` public API so every existing consumer (sidebar,
    // catalog page, history, favorites, drafts, onboarding, search index, …)
    // is untouched. `useRegion` rides the same query with `select: .country`.
    select: selectCategories,
    staleTime: TOOLS_CATALOG_STALE_TIME,
    gcTime: TOOLS_CATALOG_GC_TIME,
    refetchOnWindowFocus: false,
  });
}
