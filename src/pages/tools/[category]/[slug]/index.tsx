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

import { useEffect } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { ArrowLeft, ChevronRight, Play } from 'lucide-react';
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

export default function ToolDetailPage() {
  const { category: categorySlug, slug } = useParams<{ category: string; slug: string }>();
  const query = useToolsCatalog();

  const category = query.data?.find((c) => c.slug === categorySlug);
  const tool = category?.tools.find((t) => t.slug === slug);

  useEffect(() => {
    const prev = document.title;
    if (tool) {
      document.title = `${tool.name} · Nexvert`;
    } else {
      document.title = 'Tool · Nexvert';
    }
    return () => {
      document.title = prev;
    };
  }, [tool]);

  if (query.isPending) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10 md:py-14">
        <ToolDetailSkeleton />
      </div>
    );
  }

  if (query.isError) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10 md:py-14">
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
    return <Navigate to="/not-found" replace />;
  }

  return <ToolDetailView category={category} tool={tool} />;
}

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
    <div className="mx-auto max-w-4xl px-4 py-10 md:py-14">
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
