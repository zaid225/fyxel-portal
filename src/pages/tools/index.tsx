// /tools — public tool catalog landing (T-69; planning batch-10 + ui-architecture-prd §9.1).
//
// Renders a grid of category cards sourced from `GET /api/tools` via the
// shared `useToolsCatalog` hook (cache-key parity with the sidebar — same
// `['tools','public-catalog']` query is prefetched on app mount).
//
// Scope for T-69 (catalog scaffolding):
//   - Loading / empty / error states.
//   - Category card: icon + name + tool count + up to 3 sample tool names + CTA.
//   - Coming-soon categories (`is_active === false`) render greyed out with a
//     `Soon` badge and are not navigable.
//   - Anonymous-friendly — route is mounted OUTSIDE ProtectedRoute in App.tsx.
//
// Deferred to later batches:
//   - Per-category search / filtering / sort (§9.2).
//   - India Tools spotlight (§9.4 / §28).
//   - AI hub visual distinction (§7.3, §9.3).
//   - Featured / Recently used rows (§14.2 dashboard surfaces, not catalog).

import { Suspense, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, ArrowRight, RefreshCw } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useToolsCatalog, type PublicCategory } from '@/hooks/useToolsCatalog';
import { useRegion, filterRegionGatedCategories } from '@/hooks/useRegion';
import { resolveCategoryIcon } from '@/lib/category-icons';
import { cn } from '@/lib/utils';
import { SuitesNav } from '@/components/suites/SuitesNav';

export default function ToolsCatalogPage() {
  const { t } = useTranslation('catalog');
  const query = useToolsCatalog();
  // Region rides the same catalog query. Off by default ⇒ identity filter.
  const region = useRegion();

  useEffect(() => {
    const prev = document.title;
    document.title = t('header.document_title', { defaultValue: 'All Tools · Fyxel' });
    return () => {
      document.title = prev;
    };
  }, [t]);

  // Region-gated visibility (fail-open; flag OFF ⇒ every category shown).
  const visibleCategories = useMemo(
    () => filterRegionGatedCategories(query.data ?? [], region),
    [query.data, region],
  );

  const totalTools = useMemo(
    () => visibleCategories.reduce((sum, c) => sum + c.tools.length, 0),
    [visibleCategories],
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 md:py-14">
      <header className="mb-8 md:mb-10">
        <h1 className="text-3xl md:text-4xl font-semibold tracking-tight">
          {t('header.title', { defaultValue: 'All tools' })}
        </h1>
        <p className="mt-2 text-muted-foreground max-w-2xl">
          {t('header.intro', {
            defaultValue:
              "Browse Fyxel's catalog of converters, formatters, and AI-powered utilities.",
          })}
          {totalTools > 0 ? (
            <>
              {' '}
              {t('header.tools_across', {
                count: totalTools,
                categories: visibleCategories.length,
                defaultValue:
                  '{count, plural, one {# tool} other {# tools}} across {categories, plural, one {# category} other {# categories}}.',
              })}
            </>
          ) : null}
        </p>
      </header>

      {/* SUITES-01 — curated suite discovery strip (§33). Wrapped in its own
          Suspense boundary so the lazy `catalog` namespace fetch never blocks
          the category grid below; falls back to nothing while loading. */}
      <Suspense fallback={null}>
        <SuitesNav />
      </Suspense>

      {query.isPending ? (
        <CatalogSkeleton />
      ) : query.isError ? (
        <CatalogError onRetry={() => void query.refetch()} />
      ) : visibleCategories.length > 0 ? (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {visibleCategories.map((category) => (
            <li key={category.id}>
              <CategoryCard category={category} />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyCatalog />
      )}
    </div>
  );
}

function CategoryCard({ category }: { category: PublicCategory }) {
  const { t } = useTranslation('catalog');
  const Icon = resolveCategoryIcon(category.icon);
  const isComingSoon = !category.is_active;
  const activeTools = category.tools.filter((t) => t.is_active);
  const sampleNames = activeTools.slice(0, 3).map((t) => t.name);

  const card = (
    <Card
      data-testid="catalog-category-card"
      data-category-slug={category.slug}
      className={cn(
        'h-full transition-colors',
        isComingSoon ? 'opacity-60' : 'hover:border-primary/50 hover:shadow-md',
      )}
    >
      <CardHeader className="flex flex-row items-start gap-3 space-y-0">
        <span
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"
          aria-hidden="true"
        >
          <Icon className="h-5 w-5" />
        </span>
        <div className="flex-1 min-w-0">
          <CardTitle className="flex items-center gap-2 text-base">
            <span className="truncate">{category.name}</span>
            {isComingSoon ? (
              <Badge variant="secondary" className="text-[10px] font-medium">
                Soon
              </Badge>
            ) : null}
          </CardTitle>
          <CardDescription className="mt-1 line-clamp-2">
            {category.description ?? `${activeTools.length} ${activeTools.length === 1 ? 'tool' : 'tools'}`}
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent className="pb-5">
        {sampleNames.length > 0 ? (
          <p className="text-sm text-muted-foreground line-clamp-2">
            {sampleNames.join(' · ')}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground italic">
            {t('card.no_active_tools', { defaultValue: 'No active tools yet.' })}
          </p>
        )}
        <div className="mt-4 flex items-center justify-between">
          <span className="text-xs font-medium text-muted-foreground">
            {activeTools.length} {activeTools.length === 1 ? 'tool' : 'tools'}
          </span>
          {!isComingSoon ? (
            <span className="inline-flex items-center gap-1 text-sm font-medium text-primary">
              Browse <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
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
      to={`/tools/${category.slug}`}
      className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      aria-label={`Browse ${category.name} tools`}
    >
      {card}
    </Link>
  );
}

function CatalogSkeleton() {
  return (
    <ul aria-hidden="true" className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: 6 }).map((_, i) => (
        <li key={i}>
          <Card className="h-full">
            <CardHeader className="flex flex-row items-start gap-3 space-y-0">
              <Skeleton className="h-10 w-10 rounded-lg" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-3 w-full" />
              </div>
            </CardHeader>
            <CardContent>
              <Skeleton className="h-3 w-full" />
              <Skeleton className="mt-2 h-3 w-3/4" />
              <Skeleton className="mt-4 h-3 w-1/4" />
            </CardContent>
          </Card>
        </li>
      ))}
    </ul>
  );
}

function CatalogError({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation('catalog');
  return (
    <div
      role="alert"
      className="rounded-xl border border-destructive/40 bg-destructive/5 p-6 text-center"
    >
      <AlertTriangle className="mx-auto h-8 w-8 text-destructive" aria-hidden="true" />
      <h2 className="mt-3 text-base font-semibold">
        {t('error.title', { defaultValue: "Couldn't load the tool catalog" })}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        We hit an issue fetching the list of tools. Please check your connection and try again.
      </p>
      <Button onClick={onRetry} variant="outline" size="sm" className="mt-4">
        <RefreshCw className="mr-1.5 h-4 w-4" aria-hidden="true" />
        Try again
      </Button>
    </div>
  );
}

function EmptyCatalog() {
  const { t } = useTranslation('catalog');
  return (
    <div className="rounded-xl border bg-muted/30 p-10 text-center">
      <h2 className="text-base font-semibold">
        {t('empty.title', { defaultValue: 'No tools available yet' })}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Fyxel is just getting started — check back soon as new tools are added.
      </p>
    </div>
  );
}
