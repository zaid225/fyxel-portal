// /tools/:category — per-category tool listing (T-69; ui-architecture-prd §9.2).
//
// Looks up the category by URL slug from the shared `useToolsCatalog` payload
// and renders a grid of its tools. 404s (via <Navigate to="/not-found">) when
// the slug doesn't match any category in the catalog.
//
// Scope for T-69 (catalog scaffolding):
//   - Breadcrumb: Tools > Category name.
//   - Category header: icon + name + description + tool count.
//   - Tool grid: name + description + plan/coming-soon badges + Open CTA.
//   - Coming-soon tools (`is_active === false` OR `metadata.comingSoon === true`)
//     render greyed out and are not navigable.
//   - When the parent category is itself `is_active === false`, every tool
//     row inherits the coming-soon treatment regardless of its own flag.
//
// Deferred to later batches:
//   - Search / filter / sort within category (§9.2 filter bar).
//   - Beta / New badges (rely on `metadata.beta` / `metadata.new` once seeded).
//   - Tool icons per row (currently only category icons exist on the wire).

import { useEffect } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowRight, ChevronRight, RefreshCw } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useToolsCatalog, type PublicCategory, type PublicTool } from '@/hooks/useToolsCatalog';
import { resolveCategoryIcon } from '@/lib/category-icons';
import { cn } from '@/lib/utils';

export default function ToolsCategoryPage() {
  const { category: categorySlug } = useParams<{ category: string }>();
  const query = useToolsCatalog();

  const category = query.data?.find((c) => c.slug === categorySlug);

  useEffect(() => {
    const prev = document.title;
    if (category) {
      document.title = `${category.name} · Nexvert`;
    } else {
      document.title = 'Tools · Nexvert';
    }
    return () => {
      document.title = prev;
    };
  }, [category]);

  if (query.isPending) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10 md:py-14">
        <CategoryHeaderSkeleton />
        <ToolsGridSkeleton />
      </div>
    );
  }

  if (query.isError) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10 md:py-14">
        <CategoryError onRetry={() => void query.refetch()} />
      </div>
    );
  }

  // Catalog loaded but slug doesn't match any category — render 404.
  if (!category) {
    return <Navigate to="/not-found" replace />;
  }

  return <CategoryView category={category} />;
}

function CategoryView({ category }: { category: PublicCategory }) {
  const Icon = resolveCategoryIcon(category.icon);
  const parentComingSoon = !category.is_active;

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
          <li className="font-medium text-foreground" aria-current="page">
            {category.name}
          </li>
        </ol>
      </nav>

      <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-start">
        <span
          className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
          aria-hidden="true"
        >
          <Icon className="h-6 w-6" />
        </span>
        <div className="flex-1 min-w-0">
          <h1 className="flex items-center gap-2 text-2xl md:text-3xl font-semibold tracking-tight">
            <span>{category.name}</span>
            {parentComingSoon ? (
              <Badge variant="secondary" className="text-xs font-medium">
                Coming soon
              </Badge>
            ) : null}
          </h1>
          {category.description ? (
            <p className="mt-1 text-muted-foreground max-w-2xl">{category.description}</p>
          ) : null}
          <p className="mt-1 text-xs text-muted-foreground">
            {category.tools.length} {category.tools.length === 1 ? 'tool' : 'tools'}
          </p>
        </div>
      </header>

      {category.tools.length === 0 ? (
        <div className="rounded-xl border bg-muted/30 p-10 text-center">
          <h2 className="text-base font-semibold">No tools in this category yet</h2>
          <p className="mt-1 text-sm text-muted-foreground">Check back soon — more on the way.</p>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {category.tools.map((tool) => (
            <li key={tool.id}>
              <ToolCard
                tool={tool}
                categorySlug={category.slug}
                parentComingSoon={parentComingSoon}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ToolCard({
  tool,
  categorySlug,
  parentComingSoon,
}: {
  tool: PublicTool;
  categorySlug: string;
  parentComingSoon: boolean;
}) {
  const meta = tool.metadata as { comingSoon?: boolean; beta?: boolean; new?: boolean } | null;
  const isComingSoon = parentComingSoon || !tool.is_active || meta?.comingSoon === true;
  const isPro = tool.plan_gate !== 'free';
  const isBeta = meta?.beta === true;
  const isNew = meta?.new === true;

  const card = (
    <Card
      data-testid="catalog-tool-card"
      data-tool-slug={tool.slug}
      className={cn(
        'h-full transition-colors',
        isComingSoon ? 'opacity-60' : 'hover:border-primary/50 hover:shadow-md',
      )}
    >
      <CardHeader className="space-y-1.5">
        <CardTitle className="flex flex-wrap items-center gap-1.5 text-base">
          <span className="truncate">{tool.name}</span>
          {isNew ? <Badge className="text-[10px]">New</Badge> : null}
          {isBeta ? (
            <Badge variant="secondary" className="text-[10px]">
              Beta
            </Badge>
          ) : null}
          {isPro && !isComingSoon ? (
            <Badge
              variant="outline"
              className="text-[10px] border-amber-500/40 text-amber-700 dark:text-amber-300"
            >
              Pro
            </Badge>
          ) : null}
          {isComingSoon ? (
            <Badge variant="secondary" className="text-[10px]">
              Soon
            </Badge>
          ) : null}
        </CardTitle>
        {tool.description_md ? (
          <CardDescription className="line-clamp-2">{tool.description_md}</CardDescription>
        ) : (
          <CardDescription className="italic">No description yet.</CardDescription>
        )}
      </CardHeader>
      <CardContent className="pb-5">
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span className="truncate">
            {tool.input_type} → {tool.output_type}
          </span>
          {!isComingSoon ? (
            <span className="inline-flex items-center gap-1 font-medium text-primary">
              Open <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );

  if (isComingSoon) {
    return (
      <div className="cursor-not-allowed select-none" aria-disabled="true">
        {card}
      </div>
    );
  }

  return (
    <Link
      to={`/tools/${categorySlug}/${tool.slug}`}
      className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      aria-label={`Open ${tool.name}`}
    >
      {card}
    </Link>
  );
}

function CategoryHeaderSkeleton() {
  return (
    <div className="mb-8 flex items-start gap-4">
      <Skeleton className="h-12 w-12 rounded-xl" />
      <div className="flex-1 space-y-2">
        <Skeleton className="h-7 w-1/3" />
        <Skeleton className="h-4 w-2/3" />
      </div>
    </div>
  );
}

function ToolsGridSkeleton() {
  return (
    <ul aria-hidden="true" className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {Array.from({ length: 8 }).map((_, i) => (
        <li key={i}>
          <Card className="h-full">
            <CardHeader>
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="mt-2 h-3 w-full" />
              <Skeleton className="mt-1 h-3 w-3/4" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-3 w-1/2" />
            </CardContent>
          </Card>
        </li>
      ))}
    </ul>
  );
}

function CategoryError({ onRetry }: { onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-destructive/40 bg-destructive/5 p-6 text-center"
    >
      <AlertTriangle className="mx-auto h-8 w-8 text-destructive" aria-hidden="true" />
      <h2 className="mt-3 text-base font-semibold">Couldn&apos;t load this category</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Something went wrong fetching the tool list. Please try again.
      </p>
      <Button onClick={onRetry} variant="outline" size="sm" className="mt-4">
        <RefreshCw className="mr-1.5 h-4 w-4" aria-hidden="true" />
        Try again
      </Button>
    </div>
  );
}
