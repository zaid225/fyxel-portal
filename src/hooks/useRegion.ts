// useRegion — the visitor's region + region-gating helpers (localization
// blueprint §4 Step 3).
//
// Region is read from the SAME TanStack query the catalog already runs on app
// mount (`TOOLS_CATALOG_QUERY_KEY`, warmed by `CatalogPrefetcher`), via a thin
// `select` that projects to `.country`. No component pays a second network
// request to learn the region.
//
// `null` = region unknown (query still loading, or a backend that didn't stamp
// `geo`). Callers MUST fail-open on unknown: never hide tools because geo was
// missing. The gate is additionally fenced behind the `region_gated_tools`
// feature flag, which defaults OFF — so today every helper here is a no-op and
// the UI is visually identical to before this file existed.

import { useQuery } from '@tanstack/react-query';
import {
  TOOLS_CATALOG_QUERY_KEY,
  TOOLS_CATALOG_STALE_TIME,
  fetchToolsCatalog,
  type ToolsCatalog,
  type PublicCategory,
} from '@/hooks/useToolsCatalog';
import { FEATURE_FLAGS, FLAG_DEFAULTS } from '@/lib/feature-flags';

/**
 * Slug of the India-specific tool group. This is the inventory category id
 * (`india`), which has no underscore and is therefore untouched by
 * `normalizeCategorySlug`'s underscore→hyphen rewrite — so the raw catalog
 * slug and the FE route slug are both `india`.
 */
export const INDIA_CATEGORY_SLUG = 'india';

/** Stable module-scoped `select` so TanStack memoizes it (see useToolsCatalog). */
const selectCountry = (data: ToolsCatalog): string | null => data.country;

/**
 * Region (ISO-3166 alpha-2, e.g. `'IN'`, `'US'`) for the current visitor,
 * read from the shared catalog query without a second request. Returns `null`
 * while the query is loading or when the backend didn't stamp `geo`.
 */
export function useRegion(): string | null {
  const { data } = useQuery({
    queryKey: TOOLS_CATALOG_QUERY_KEY,
    queryFn: ({ signal }) => fetchToolsCatalog({ signal }),
    select: selectCountry,
    staleTime: TOOLS_CATALOG_STALE_TIME,
    refetchOnWindowFocus: false,
  });
  return data ?? null;
}

/**
 * Whether region-gated `india.*` tools should be HIDDEN for `region`.
 *
 * Reads the static `region_gated_tools` default (OFF today ⇒ always `false`,
 * guaranteeing zero visual change). Deliberately NOT routed through the
 * `useFlag` SDK: this gate must evaluate inside surfaces that render for
 * signed-out visitors and in unit tests that mount without a Clerk provider,
 * neither of which can satisfy `useFlag`'s auth dependency. The static default
 * is the SOLE answer for this flag until a runtime evaluator lands.
 *
 * FAIL-OPEN: an unknown region (`null`) never hides anything — we only hide
 * when we positively know the visitor is outside India.
 */
export function shouldHideIndiaTools(region: string | null): boolean {
  const flagOn = FLAG_DEFAULTS[FEATURE_FLAGS.REGION_GATED_TOOLS];
  return flagOn && region !== null && region !== 'IN';
}

/**
 * Drop the `india` category from a catalog list when the visitor's region is
 * gated. Pure + fail-open — returns the input array unchanged when the flag is
 * off or the region is unknown/`IN`. Shared by the sidebar (`ToolsNav`), the
 * public catalog page, and the global-search index so the three discovery
 * surfaces can never disagree about visibility.
 *
 * Does NOT affect direct tool URLs: `SHIPPED_TOOL_PAGES` stays fully
 * registered, so `/tools/india/pan-validator` keeps resolving as the escape
 * hatch for travelers / VPN users.
 */
export function filterRegionGatedCategories(
  categories: PublicCategory[],
  region: string | null,
): PublicCategory[] {
  if (!shouldHideIndiaTools(region)) return categories;
  return categories.filter((c) => c.slug !== INDIA_CATEGORY_SLUG);
}
