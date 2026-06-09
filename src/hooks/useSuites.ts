// useSuites (SUITES-01).
//
// TanStack Query hook over `GET /api/suites` — the public, anonymous-friendly
// suites catalog. Suites are curated cross-category groupings (AI / PDF /
// Image / Video at MVP) that provide higher-level discovery entry points on
// top of the 21 tool categories (ui-architecture-prd.md §33).
//
// Backend contract (nexvert-backend/src/routes/suites/index.ts, verified):
//   - Endpoint:  /api/suites
//   - Response:  { success: true, data: {
//                   summary, url_pattern, renders_in,
//                   definitions: Suite[], non_goals, future_suites
//                 } }
//   - Cache:     backend sets `Cache-Control: public, max-age=300`; suites
//                change extremely rarely (a TS edit + deploy), so we mirror a
//                generous client `staleTime` (5 min) to avoid refetch churn.
//   - Auth:      none — no per-user data; safe to fetch for anonymous viewers.
//
// The per-suite landing pages (`/suites/<id>`, §33.2) and the single-suite
// `GET /api/suites/:id` resolver are a SEPARATE build (not SUITES-01 nav). We
// only consume the list endpoint here.

import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { api } from '@/lib/api';

/** Mirrors nexvert-backend/src/lib/suites.ts `Suite`. */
export interface Suite {
  id: string;
  title: string;
  tagline: string;
  /** Full path, e.g. `/suites/ai`. May not yet resolve to a built route. */
  slug: string;
  /** Category id this suite primarily maps to, e.g. `ai` → `/tools/ai`. */
  primary_category_id: string;
  hero_copy: string;
  featured_tool_ids: string[];
  /** One of primary_teal / accent_red / accent_purple / accent_orange. */
  color_token: string;
  icon: string;
}

export interface FutureSuite {
  id: string;
  status: 'backlog' | 'planned' | 'in_progress';
  note?: string;
}

export interface SuitesData {
  summary: string;
  url_pattern: string;
  renders_in: string[];
  definitions: Suite[];
  non_goals: string[];
  future_suites: FutureSuite[];
}

interface SuitesResponse {
  success: true;
  data: SuitesData;
}

export const SUITES_QUERY_KEY = ['suites', 'list'] as const;
export const SUITES_PATH = '/api/suites';
export const SUITES_STALE_TIME = 5 * 60_000;
const SUITES_GC_TIME = 10 * 60_000;

/** Shared fetcher — returns only the MVP suite definitions list. */
export async function fetchSuites({ signal }: { signal?: AbortSignal } = {}): Promise<Suite[]> {
  const res = await api.get<SuitesResponse>(SUITES_PATH, { signal });
  return res.data.definitions;
}

export function useSuites(): UseQueryResult<Suite[], Error> {
  return useQuery({
    queryKey: SUITES_QUERY_KEY,
    queryFn: ({ signal }) => fetchSuites({ signal }),
    staleTime: SUITES_STALE_TIME,
    gcTime: SUITES_GC_TIME,
    refetchOnWindowFocus: false,
  });
}
