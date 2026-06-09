// /favorites page (T-247; PRD-14 §5.4).
//
// Authenticated grid of the user's starred tools, with optional category-chip
// filtering on the left. Empty state nudges the user toward starring a tool;
// loading state renders 6 card skeletons. Each card links to the per-tool
// runner and exposes the inline FavoriteButton (so users can unfavorite from
// the page without leaving it).
//
// Routing:
//   - Mounted under <ProtectedRoute /> in App.tsx (favorites require sign-in).
//   - Not VerifiedEmailGated — same posture as /drafts and /history.

import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Star } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { FavoriteButton } from '@/components/tools/FavoriteButton';
import { useFavoritesList } from '@/hooks/useFavorites';
import { useToolsCatalog, type PublicTool } from '@/hooks/useToolsCatalog';

interface ResolvedFavorite {
  toolSlug: string;
  toolName: string;
  categorySlug: string;
  categoryName: string;
  description: string | null;
  createdAt: string;
}

export default function FavoritesPage() {
  const { t } = useTranslation('favorites');
  const { data: favData, isLoading, isError, error } = useFavoritesList();
  const { data: catalogData } = useToolsCatalog();
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);

  // Resolve favorite rows against the catalog so each card has the up-to-date
  // tool name + description (favorites table stores the slug/name snapshot,
  // but the catalog is the source of truth for renames).
  const resolved = useMemo<ResolvedFavorite[]>(() => {
    if (!favData?.data || !catalogData) return [];
    const byId = new Map<string, { tool: PublicTool; categoryName: string }>();
    for (const cat of catalogData) {
      for (const tool of cat.tools) byId.set(tool.id, { tool, categoryName: cat.name });
    }
    return favData.data
      .map((row) => {
        const entry = byId.get(row.tool_id);
        if (!entry) return null;
        return {
          toolSlug: entry.tool.slug,
          toolName: entry.tool.name,
          categorySlug: row.category_slug,
          categoryName: entry.categoryName,
          description: entry.tool.description_md,
          createdAt: row.created_at,
        };
      })
      .filter((x): x is ResolvedFavorite => x !== null);
  }, [favData, catalogData]);

  // Derive category filter chips from the resolved set (only categories that
  // actually have at least one favorite show up).
  const categoryChips = useMemo(() => {
    const counts = new Map<string, { slug: string; name: string; count: number }>();
    for (const f of resolved) {
      const prev = counts.get(f.categorySlug);
      if (prev) prev.count += 1;
      else counts.set(f.categorySlug, { slug: f.categorySlug, name: f.categoryName, count: 1 });
    }
    return Array.from(counts.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [resolved]);

  const visible = selectedCategory ? resolved.filter((f) => f.categorySlug === selectedCategory) : resolved;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      <header className="mb-6 flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t('page.title', { defaultValue: 'Favorites' })}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t('page.subtitle', { defaultValue: 'Tools you have starred for quick access.' })}
          </p>
        </div>
        {resolved.length > 0 ? (
          <Badge variant="secondary" data-testid="favorites-count">
            {t('page.count', { count: resolved.length, defaultValue: '{{count}} favorites' })}
          </Badge>
        ) : null}
      </header>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="favorites-loading">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-32 w-full" />
          ))}
        </div>
      ) : isError ? (
        <Card data-testid="favorites-error">
          <CardHeader>
            <CardTitle>{t('error.title', { defaultValue: 'Could not load favorites' })}</CardTitle>
            <CardDescription>
              {error?.message ?? t('error.body', { defaultValue: 'Please retry shortly.' })}
            </CardDescription>
          </CardHeader>
        </Card>
      ) : resolved.length === 0 ? (
        <Card data-testid="favorites-empty">
          <CardHeader className="items-center text-center">
            <span className="mb-2 inline-flex h-12 w-12 items-center justify-center rounded-full bg-muted">
              <Star className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
            </span>
            <CardTitle>{t('empty.title', { defaultValue: 'No favorites yet' })}</CardTitle>
            <CardDescription className="max-w-md">
              {t('empty.body', { defaultValue: 'Star tools to add them here. Look for the ★ on any tool page.' })}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex justify-center pb-6">
            <Button asChild>
              <Link to="/tools">{t('empty.cta', { defaultValue: 'Browse tools' })}</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-[200px_1fr]">
          {/* Category filter chips */}
          <aside className="space-y-2">
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t('filter.heading', { defaultValue: 'Categories' })}
            </h2>
            <div className="flex flex-wrap gap-2 md:flex-col md:gap-1">
              <button
                type="button"
                onClick={() => setSelectedCategory(null)}
                aria-pressed={selectedCategory === null}
                data-testid="filter-all"
                className={
                  selectedCategory === null
                    ? 'rounded-md bg-primary px-3 py-1.5 text-left text-sm font-medium text-primary-foreground'
                    : 'rounded-md px-3 py-1.5 text-left text-sm text-muted-foreground hover:bg-muted'
                }
              >
                {t('filter.all', { defaultValue: 'All' })} ({resolved.length})
              </button>
              {categoryChips.map((c) => (
                <button
                  key={c.slug}
                  type="button"
                  onClick={() => setSelectedCategory(c.slug)}
                  aria-pressed={selectedCategory === c.slug}
                  data-testid={`filter-${c.slug}`}
                  className={
                    selectedCategory === c.slug
                      ? 'rounded-md bg-primary px-3 py-1.5 text-left text-sm font-medium text-primary-foreground'
                      : 'rounded-md px-3 py-1.5 text-left text-sm text-muted-foreground hover:bg-muted'
                  }
                >
                  {c.name} ({c.count})
                </button>
              ))}
            </div>
          </aside>

          {/* Card grid */}
          <section>
            <ul
              className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
              data-testid="favorites-grid"
            >
              {visible.map((f) => (
                <li key={`${f.categorySlug}/${f.toolSlug}`}>
                  <Card className="h-full transition-colors hover:border-primary/50">
                    <CardHeader className="flex flex-row items-start justify-between gap-2 space-y-0">
                      <div className="min-w-0 flex-1">
                        <CardTitle className="truncate text-base">
                          <Link
                            to={`/tools/${f.categorySlug}/${f.toolSlug}`}
                            className="hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                          >
                            {f.toolName}
                          </Link>
                        </CardTitle>
                        <p className="mt-0.5 text-xs text-muted-foreground">{f.categoryName}</p>
                      </div>
                      <FavoriteButton toolSlug={f.toolSlug} toolName={f.toolName} iconOnly />
                    </CardHeader>
                    {f.description ? (
                      <CardContent>
                        <p className="line-clamp-2 text-sm text-muted-foreground">{f.description}</p>
                      </CardContent>
                    ) : null}
                  </Card>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}
