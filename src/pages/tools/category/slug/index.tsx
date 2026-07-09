// /tools/:category/:slug — per-tool detail (T-69; ui-architecture-prd §10.x).
//
// Catalog-stage placeholder for the per-tool page. Looks up the matching
// category + tool by URL slugs from the shared `useToolsCatalog` payload
// and renders the tool name, badges, description, input/output types,
// related tools, and a Run CTA. The Run CTA is intentionally a no-op
// placeholder — actual runners land in Batch 04 (PRD-12 per-tool runner
// shell, file-drop / text / JSON variants).
//
// Acceptance for T-69:
//   - 404 (via <Navigate to="/not-found">) when category or tool slug
//     doesn't resolve.
//   - Renders name + description + Run CTA, even for Pro / Soon / Beta
//     tools (with appropriate badges + CTA state).
//   - For coming-soon tools the Run CTA is disabled with a Soon badge
//     overlay.
//
// Deferred to later batches:
//   - The actual runner (file drop, text area, JSON editor) — Batch 04.
//   - Action bar: Save Draft, History, Favorite, Share, Embed, Bulk — §10.2.
//   - Platform deep-link contract (`?draft=`, `?history=`) — §10.4.
//   - Plan-gate friction (free vs Pro upgrade modal) — Phase 4 billing batch.
//   - JSON-LD SoftwareApplication schema — separate SEO epic.
//
// 2026-05-29 update (TOOL-text.case_converter — phase-5-tool-builds-p0)
// ─────────────────────────────────────────────────────────────────────────
// When the resolved `tool.id` matches an entry in
// `src/pages/tools/_shipped/index.ts#SHIPPED_TOOL_PAGES`, this route
// mounts that per-tool page component instead of the legacy placeholder.
// The placeholder still ships unchanged for every tool that doesn't have
// a shipped page yet, so the 295+ unshipped tools keep working through
// the same dispatcher. See `src/pages/tools/_shipped/index.ts` for the
// registry contract.

import { Suspense, lazy, useEffect } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { ArrowLeft, ChevronRight, Loader2, Play } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import {
  useToolsCatalog,
  type PublicCategory,
  type PublicTool,
} from '@/hooks/useToolsCatalog';
import { resolveCategoryIcon } from '@/lib/category-icons';
import { cn } from '@/lib/utils';
import { getShippedToolPage } from '@/pages/tools/_shipped';
import { findShippedToolFallback } from '@/pages/tools/_shipped/fallback-manifest';
import { isProxyStubComingSoon } from '@/lib/runners/proxy-stub-coming-soon';
import { ToolCommentsMount } from '@/components/tools/ToolCommentsMount';
import { ToolReportMount } from '@/components/tools/ToolReportMount';
import { ToolShareMount } from '@/components/tools/ToolShareMount';
import { ToolHistoryPanel } from '@/components/tools/ToolHistoryPanel';
import { getToolRunSnapshot } from '@/lib/sharing/share-snapshot';

export default function ToolDetailPage() {
  const { category: categorySlug, slug } = useParams<{ category: string; slug: string }>();
  const query = useToolsCatalog();

  const category = query.data?.find((c) => c.slug === categorySlug);
  const tool = category?.tools.find((t) => t.slug === slug);

  useEffect(() => {
    const prev = document.title;
    if (tool) {
      document.title = `${tool.name} · Fyxel`;
    } else {
      document.title = 'Tool · Fyxel';
    }
    return () => {
      document.title = prev;
    };
  }, [tool]);

  // Catalog-resilience fallback (2026-05-30 user-reported bug fix):
  // when the live catalog lookup fails (loading error OR missing tool)
  // but we have a shipped page for the URL-inferred tool_id, render
  // the shipped page with fixture catalog data instead of 404'ing.
  // See `_shipped/fallback-manifest.ts` for the rationale + contract.
  const fallback =
    !category || !tool
      ? categorySlug && slug
        ? findShippedToolFallback(categorySlug, slug)
        : null
      : null;

  if (query.isPending) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10 md:py-14">
        <ToolDetailSkeleton />
      </div>
    );
  }

  // Treat a query error as "live catalog unavailable" — if we have a
  // shipped page for this URL pair, prefer rendering it (with fixture
  // data) over showing a generic error blurb. The user-visible result is
  // that every shipped tool stays usable even when the backend is down.
  if (query.isError) {
    if (fallback) {
      return renderShipped(fallback.category, fallback.tool, { fromFallback: true });
    }
    return (
      <div className="mx-auto max-w-7xl px-4 py-10 md:py-14">
        <p className="text-sm text-destructive">
          Couldn&apos;t load this tool. Please try again later.
        </p>
        <Button variant="outline" size="sm" onClick={() => void query.refetch()} className="mt-3">
          Retry
        </Button>
      </div>
    );
  }

  if (!category || !tool) {
    // Catalog loaded successfully but doesn't include this tool. If we
    // have a shipped page for the inferred tool_id (i.e. the catalog
    // seed lags the registry — common during phase-5 tool ships),
    // render the shipped page with fixture data instead of 404'ing.
    if (fallback) {
      return renderShipped(fallback.category, fallback.tool, { fromFallback: true });
    }
    return <Navigate to="/not-found" replace />;
  }

  return renderShipped(category, tool, { fromFallback: false });
}

/**
 * Common shipped-page render path used by both the live-catalog
 * success branch and the fallback branches. Keeps the dispatcher
 * logic in one place so future additions (e.g. analytics emit when
 * a fallback is used) only need to be made once.
 */
/**
 * Resolve the inventory `tool_id` (e.g. `"code.html_beautify"`) for a
 * catalog row. The backend writes `tools.id` as a RANDOM UUID and stores
 * the inventory tool_id inside `tools.metadata.tool_id` (see
 * `fyxel-backend/src/db/seeds/tools-inventory.ts:259`). So a naive
 * `getShippedToolPage(tool.id)` lookup against the UUID never matches
 * the registry's inventory-keyed entries — every shipped tool would
 * fall through to the legacy placeholder.
 *
 * Read order:
 *   1. `tool.id` — if it already looks like an inventory id
 *      (`<category>.<name>` with a single dot), use it. Test fixtures
 *      and the fallback manifest both supply ids in this shape.
 *   2. `tool.metadata.tool_id` — the live API path. Inventory tool_id
 *      stashed under metadata.
 *   3. Last resort: `tool.id` verbatim. The lookup will miss and the
 *      legacy placeholder will render — which is the original Batch 02
 *      behaviour.
 */
function resolveInventoryToolId(tool: PublicTool): string {
  // Fixture / fallback / future-fixed-backend path: id is already the
  // inventory key.
  if (tool.id && tool.id.includes('.') && !tool.id.includes('-')) {
    return tool.id;
  }
  const meta = tool.metadata as Record<string, unknown> | null | undefined;
  const fromMeta = meta?.tool_id;
  if (typeof fromMeta === 'string' && fromMeta.length > 0) return fromMeta;
  return tool.id;
}

function renderShipped(
  category: PublicCategory,
  tool: PublicTool,
  opts: { fromFallback: boolean },
) {
  const inventoryToolId = resolveInventoryToolId(tool);

  // Coming-soon guard (audit 2026-07-04 §1). A tool flagged coming-soon —
  // or a proxy-runner stub whose backend route doesn't exist yet
  // (PROXY_STUB_COMING_SOON) — must NOT mount its live shipped runner: the
  // Run button is a guaranteed 404 ("Backend service required"). Present the
  // inert coming-soon placeholder (ToolDetailView: disabled Run CTA + "isn't
  // available yet" copy) instead. The page stays reachable by direct URL; it
  // just can't be run. The proxy-stub check is belt-and-suspenders: it also
  // covers the catalog-unavailable fallback path, whose fixtures carry
  // `metadata: null` and so wouldn't have the normalizer-injected flag.
  // Reversible: the durable fix flips `metadata.comingSoon` in the tools
  // table (planning/audits/2026-07-04-fixes/flip-17-tools-comingsoon.sql),
  // after which the stub-set entry can be dropped.
  const meta = tool.metadata as { comingSoon?: boolean } | null;
  const isComingSoon =
    !category.is_active ||
    !tool.is_active ||
    meta?.comingSoon === true ||
    isProxyStubComingSoon(inventoryToolId);
  if (isComingSoon) {
    return <ToolDetailView category={category} tool={tool} />;
  }

  const ShippedPage = getShippedToolPage(inventoryToolId);
  if (ShippedPage) {
    if (opts.fromFallback && import.meta.env.DEV) {
      // Dev-time signal that the live catalog didn't have this tool;
      // helps catch drift between the registry and the seed.
      console.warn(
        `[ToolDetail] Live catalog missing ${inventoryToolId}; rendering shipped page with fixture data.`,
      );
    }
    return (
      <Suspense fallback={<ToolPageLazyFallback />}>
        <ShippedPage category={category} tool={tool} />
        <ToolEngagementMount toolSlug={tool.slug} toolName={tool.name} />
        {/* Drafts (PRD-08): save the last recorded run / consume ?draftId=
            restore deep-links from /drafts. Lazy for the same reason as the
            engagement overlay — it pulls Clerk hooks, which must stay out of
            the shared tool-page chunk. `key` forces a remount when the user
            navigates tool→tool through this same dispatcher instance — the
            mount tracks its save-target draft id in a ref, and without the
            remount a save on tool B would PATCH tool A's draft. */}
        <Suspense fallback={null}>
          <LazyToolDraftMount
            key={`/tools/${category.slug}/${tool.slug}`}
            toolSlug={tool.slug}
            toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
            toolName={tool.name}
          />
        </Suspense>
        <ToolShareMount
          // Same remount-per-tool guard: without it, a share minted on tool A
          // keeps rendering its <SharingActions> (A's short code) on tool B.
          key={`share:/tools/${category.slug}/${tool.slug}`}
          toolId={tool.id}
          toolSlug={tool.slug}
          toolName={tool.name}
          // Read the last run the runner shell recorded. The registry key is
          // the full slug path — the same value the shells receive as
          // `toolFullSlug` — so this resolves a non-blank snapshot for every
          // tool whose shell records runs (text/json/code transforms,
          // validators, unit converters, ffmpeg media). Tools that don't
          // record runs return null → title-only share (no regression).
          getShareSnapshot={() =>
            getToolRunSnapshot(`/tools/${category.slug}/${tool.slug}`)
          }
        />
        <ToolHistoryPanel toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
        <ToolReportMount toolSlug={tool.slug} toolName={tool.name} />
        <ToolCommentsMount tool={tool} />
      </Suspense>
    );
  }
  // No shipped page → fixture data would just render the legacy
  // placeholder. Only happens when the live catalog had the tool but
  // it's not in `SHIPPED_TOOL_PAGES` yet — which is the original Batch
  // 02 / T-69 placeholder behaviour.
  return <ToolDetailView category={category} tool={tool} />;
}

function ToolPageLazyFallback() {
  return (
    <div className="mx-auto flex max-w-7xl items-center justify-center px-4 py-20">
      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-hidden="true" />
    </div>
  );
}

/**
 * Floating engagement affordance — view beacon on mount + sticky FavoriteButton.
 *
 * Why a floating overlay (not inside ToolPageShell):
 *   - Mounting these in the shell would force every per-tool unit test
 *     (~135) to wrap its `render()` in a ClerkProvider. Keeping them
 *     here means the dispatcher (which already lives inside Clerk via
 *     App.tsx) is the only Clerk-coupled mount point.
 *   - The FavoriteButton is positioned as a fixed bottom-right floating
 *     action; the view beacon is fire-and-forget on mount.
 *
 * Lazy-loaded so the Clerk-dependent code never enters the shared
 * lazy-page chunk for tool pages.
 */
function ToolEngagementMount({ toolSlug, toolName }: { toolSlug: string; toolName: string }) {
  return (
    <Suspense fallback={null}>
      <LazyToolEngagement toolSlug={toolSlug} toolName={toolName} />
    </Suspense>
  );
}
const LazyToolEngagement = lazy(() =>
  import('@/components/tools/ToolEngagementOverlay').then((m) => ({ default: m.ToolEngagementOverlay })),
);

// Clerk-coupled like the engagement overlay (drafts require sign-in), so it
// loads in its own chunk instead of the shared tool-page bundle.
const LazyToolDraftMount = lazy(() =>
  import('@/components/tools/ToolDraftMount').then((m) => ({ default: m.ToolDraftMount })),
);

function ToolDetailView({ category, tool }: { category: PublicCategory; tool: PublicTool }) {
  const CategoryIcon = resolveCategoryIcon(category.icon);
  const meta = tool.metadata as { comingSoon?: boolean; beta?: boolean; new?: boolean } | null;
  const parentComingSoon = !category.is_active;
  const isComingSoon = parentComingSoon || !tool.is_active || meta?.comingSoon === true;
  const isPro = tool.plan_gate !== 'free';
  const isBeta = meta?.beta === true;
  const isNew = meta?.new === true;

  const related = category.tools
    .filter((t) => t.id !== tool.id && t.is_active && (t.metadata as { comingSoon?: boolean } | null)?.comingSoon !== true)
    .slice(0, 4);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 md:py-14">
      <nav aria-label="Breadcrumb" className="mb-4">
        <ol className="flex items-center gap-1 text-sm text-muted-foreground">
          <li>
            <Link to="/tools" className="hover:text-foreground transition-colors">
              Tools
            </Link>
          </li>
          <li aria-hidden="true">
            <ChevronRight className="h-4 w-4" />
          </li>
          <li>
            <Link
              to={`/tools/${category.slug}`}
              className="hover:text-foreground transition-colors"
            >
              {category.name}
            </Link>
          </li>
          <li aria-hidden="true">
            <ChevronRight className="h-4 w-4" />
          </li>
          <li className="font-medium text-foreground" aria-current="page">
            {tool.name}
          </li>
        </ol>
      </nav>

      <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-start">
        <span
          className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
          aria-hidden="true"
        >
          <CategoryIcon className="h-6 w-6" />
        </span>
        <div className="flex-1 min-w-0">
          <h1 className="flex flex-wrap items-center gap-2 text-2xl md:text-3xl font-semibold tracking-tight">
            <span>{tool.name}</span>
            {isNew ? <Badge className="text-xs">New</Badge> : null}
            {isBeta ? (
              <Badge variant="secondary" className="text-xs">
                Beta
              </Badge>
            ) : null}
            {isPro && !isComingSoon ? (
              <Badge
                variant="outline"
                className="text-xs border-amber-500/40 text-amber-700 dark:text-amber-300"
              >
                Pro
              </Badge>
            ) : null}
            {isComingSoon ? (
              <Badge variant="secondary" className="text-xs">
                Coming soon
              </Badge>
            ) : null}
          </h1>
          {tool.description_md ? (
            <p className="mt-1 text-muted-foreground">{tool.description_md}</p>
          ) : null}
          <p className="mt-2 text-xs text-muted-foreground">
            Input: <span className="font-medium text-foreground">{tool.input_type}</span> · Output:{' '}
            <span className="font-medium text-foreground">{tool.output_type}</span>
          </p>
        </div>
      </header>

      <Card data-testid="tool-runner-placeholder" className="mb-8">
        <CardHeader>
          <CardTitle className="text-lg">Runner</CardTitle>
          <CardDescription>
            {isComingSoon
              ? "This tool isn't available yet. We're working on it — check back soon."
              : 'The interactive runner is coming in a future release. The action below is a placeholder.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            data-testid="tool-run-cta"
            size="lg"
            disabled={isComingSoon}
            className={cn('gap-2', isComingSoon && 'cursor-not-allowed')}
            aria-disabled={isComingSoon}
            title={isComingSoon ? 'Coming soon' : 'Runner UI coming in Batch 04'}
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            Run
          </Button>
          <p className="mt-3 text-xs text-muted-foreground">
            Runner UI lands in Batch 04 — drop-file / paste-text / JSON-editor variants per tool
            input type.
          </p>
        </CardContent>
      </Card>

      {related.length > 0 ? (
        <section aria-labelledby="related-heading">
          <h2 id="related-heading" className="mb-3 text-sm font-semibold text-muted-foreground">
            More in {category.name}
          </h2>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {related.map((r) => (
              <li key={r.id}>
                <Link
                  to={`/tools/${category.slug}/${r.slug}`}
                  className="block rounded-lg border bg-card p-3 transition-colors hover:border-primary/50 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                >
                  <p className="text-sm font-medium">{r.name}</p>
                  {r.description_md ? (
                    <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">
                      {r.description_md}
                    </p>
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="mt-10">
        <Button asChild variant="ghost" size="sm">
          <Link to={`/tools/${category.slug}`} className="inline-flex items-center gap-1.5">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to {category.name}
          </Link>
        </Button>
      </div>
    </div>
  );
}

function ToolDetailSkeleton() {
  return (
    <div>
      <Skeleton className="mb-4 h-4 w-1/3" />
      <div className="mb-8 flex items-start gap-4">
        <Skeleton className="h-12 w-12 rounded-xl" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-7 w-2/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-3 w-1/2" />
        </div>
      </div>
      <Card>
        <CardHeader>
          <Skeleton className="h-5 w-1/4" />
          <Skeleton className="mt-2 h-3 w-3/4" />
        </CardHeader>
        <CardContent>
          <Skeleton className="h-10 w-24" />
        </CardContent>
      </Card>
    </div>
  );
}
