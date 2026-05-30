// ToolsNav (sidebar PRD §6.2–§6.8) — the registry-driven Tools section.
//
// Responsibilities:
//   - Fetch the catalog via useToolsCatalog.
//   - Render loading skeleton / empty / error (retry + ONE deduped sonner
//     toast, id 'sidebar-load-error') / loaded states.
//   - Host SearchInput and wire useSidebarSearch.
//   - Render a Radix <Accordion type="multiple"> whose open values come from
//     the persisted sidebar store normally, OR (transiently, while
//     searching) from the matching-category set — WITHOUT mutating the
//     store. On clear, the store state is restored automatically because the
//     open-set derivation falls back to the store.
//   - Compute the active-category slug from the current /tools/:category
//     route for the per-category accent bar.

import { useEffect, useMemo, useState } from 'react';
import * as Accordion from '@radix-ui/react-accordion';
import { useMatch } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { resolveCategoryIcon } from '@/lib/category-icons';
import { useToolsCatalog, type PublicCategory } from '@/hooks/useToolsCatalog';
import { useSidebarSearch } from '@/hooks/useSidebarSearch';
import { useSidebarStore } from '@/stores/sidebarStore';
import { SECTION_HEADER } from './styles';
import { SearchInput } from './SearchInput';
import { CategoryAccordion } from './CategoryAccordion';

const LOAD_ERROR_TOAST_ID = 'sidebar-load-error';

interface ToolsNavProps {
  onNavigate?: () => void;
  /** Desktop icon-rail mode — collapses Tools section to an icon list. */
  collapsed?: boolean;
  /**
   * Called when the user clicks a category icon in collapsed mode. The
   * Layout handler should (a) expand the sidebar, and (b) open that
   * category's accordion so the user lands inside its tool list.
   */
  onRequestExpand?: (categorySlug: string) => void;
}

export function ToolsNav({ onNavigate, collapsed = false, onRequestExpand }: ToolsNavProps) {
  const { t } = useTranslation(['nav', 'common']);
  const query = useToolsCatalog();
  const [search, setSearch] = useState('');

  const categories = query.data;
  const result = useSidebarSearch(categories, search);
  const { isSearching, matchingCategorySlugs, filteredCategories, highlight } = result;

  // Active category from the route (drives the accent bar + auto-expand).
  const routeMatch = useMatch('/tools/:category/*');
  const activeCategorySlug = routeMatch?.params.category;

  // Persisted open set (store) → the source of truth when NOT searching.
  const expandedFromStore = useSidebarStore((s) => s.expandedCategorySlugs);
  const setExpanded = useSidebarStore((s) => s.setExpanded);

  // One deduped error toast per error episode.
  useEffect(() => {
    if (query.isError) {
      toast.error(t('nav:tools.error_title', { defaultValue: "Couldn't load tools." }), {
        id: LOAD_ERROR_TOAST_ID,
      });
    }
  }, [query.isError, t]);

  // The categories we actually render (filtered while searching).
  const visibleCategories: PublicCategory[] = isSearching ? filteredCategories : (categories ?? []);

  // Open accordion values: during search, force-open every matching
  // category (transient); otherwise mirror the persisted store, intersected
  // with what's currently available so stale slugs don't linger.
  const openValues = useMemo(() => {
    if (isSearching) return Array.from(matchingCategorySlugs);
    const available = new Set((categories ?? []).map((c) => c.slug));
    return expandedFromStore.filter((slug) => available.has(slug));
  }, [isSearching, matchingCategorySlugs, categories, expandedFromStore]);

  if (collapsed) {
    // Compact icon-only rendering for desktop icon-rail mode (T-NAV-05).
    // Search input and group header are hidden; categories render as 32×32
    // icon buttons. Clicking a category asks the Layout to expand the
    // sidebar AND open that category's accordion in one motion.
    return (
      <CollapsedToolsNav
        categories={categories ?? []}
        isPending={query.isPending}
        isError={query.isError}
        activeCategorySlug={activeCategorySlug}
        onRequestExpand={onRequestExpand}
        onRetry={() => void query.refetch()}
      />
    );
  }

  return (
    <div>
      <h2 className={SECTION_HEADER}>{t('nav:group.tools', { defaultValue: 'Tools' })}</h2>

      <div className="px-1 pb-2">
        <SearchInput value={search} onChange={setSearch} />
      </div>

      {query.isPending ? (
        <ToolsSkeleton />
      ) : query.isError ? (
        <ToolsError onRetry={() => void query.refetch()} />
      ) : (categories?.length ?? 0) === 0 ? (
        <p className="px-2 py-1.5 text-xs text-sidebar-foreground/60">
          {t('nav:tools.empty_global', {
            defaultValue: 'No tools available right now. Please check back soon.',
          })}
        </p>
      ) : isSearching && visibleCategories.length === 0 ? (
        <p className="px-2 py-3 text-xs text-sidebar-foreground/60">
          {t('nav:tools.no_results', {
            defaultValue: 'No tools match “{{query}}”.',
            query: search.trim(),
          })}
        </p>
      ) : (
        <Accordion.Root
          type="multiple"
          value={openValues}
          // Persist user toggles only when NOT searching — search drives the
          // open-set transiently and must not clobber the saved working set.
          onValueChange={(next) => {
            if (!isSearching) setExpanded(next);
          }}
          className="flex flex-col gap-0.5"
        >
          {visibleCategories.map((category) => (
            <CategoryAccordion
              key={category.id}
              category={category}
              activeCategorySlug={activeCategorySlug}
              suppressAutoExpand={isSearching}
              onNavigate={onNavigate}
              highlight={highlight}
            />
          ))}
        </Accordion.Root>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Compact rendering — desktop icon-rail mode (T-NAV-05).
// ---------------------------------------------------------------------------

interface CollapsedToolsNavProps {
  categories: PublicCategory[];
  isPending: boolean;
  isError: boolean;
  activeCategorySlug: string | undefined;
  onRequestExpand?: (categorySlug: string) => void;
  onRetry: () => void;
}

function CollapsedToolsNav({
  categories,
  isPending,
  isError,
  activeCategorySlug,
  onRequestExpand,
  onRetry,
}: CollapsedToolsNavProps) {
  const { t } = useTranslation(['nav', 'common']);

  if (isPending) {
    return (
      <ul aria-hidden="true" className="flex flex-col gap-1 items-center">
        {Array.from({ length: 6 }).map((_, i) => (
          <li
            key={i}
            className="h-9 w-9 rounded-md bg-sidebar-accent/40 animate-pulse"
          />
        ))}
      </ul>
    );
  }

  if (isError) {
    return (
      <Tooltip delayDuration={350}>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={onRetry}
            aria-label={t('nav:tools.error_title', { defaultValue: "Couldn't load tools." })}
            className={cn(
              'flex items-center justify-center h-9 w-9 mx-auto rounded-md',
              'border border-destructive/40 bg-destructive/5 text-destructive',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring',
            )}
          >
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="right" sideOffset={8}>
          {t('nav:tools.error_title', { defaultValue: "Couldn't load tools." })}
        </TooltipContent>
      </Tooltip>
    );
  }

  if (categories.length === 0) return null;

  return (
    <ul className="flex flex-col gap-1 items-center">
      {categories.map((category) => {
        const Icon = resolveCategoryIcon(category.icon);
        const isActive = activeCategorySlug === category.slug;
        const isComingSoon = !category.is_active;

        return (
          <li key={category.id}>
            <Tooltip delayDuration={350}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => onRequestExpand?.(category.slug)}
                  aria-label={category.name}
                  className={cn(
                    'flex items-center justify-center h-9 w-9 rounded-md shrink-0',
                    'transition-colors duration-150',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring',
                    isActive
                      ? 'bg-sidebar-accent text-sidebar-accent-foreground'
                      : 'text-sidebar-foreground hover:bg-sidebar-accent/50 hover:text-sidebar-accent-foreground',
                    isComingSoon && 'opacity-60',
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="right" sideOffset={8}>
                {category.name}
                {isComingSoon ? (
                  <span className="ml-1 text-muted-foreground">
                    ({t('nav:badge.coming_soon_short', { defaultValue: 'Soon' })})
                  </span>
                ) : null}
              </TooltipContent>
            </Tooltip>
          </li>
        );
      })}
    </ul>
  );
}

function ToolsSkeleton() {
  return (
    <ul aria-hidden="true" className="flex flex-col gap-0.5">
      {Array.from({ length: 11 }).map((_, i) => (
        <li key={i} className="flex items-center gap-2 rounded-md px-2 py-1.5">
          <span className="h-4 w-4 shrink-0 rounded bg-sidebar-accent/60 animate-pulse" />
          <span
            className="h-3 rounded bg-sidebar-accent/40 animate-pulse"
            style={{ width: `${55 + ((i * 7) % 35)}%` }}
          />
        </li>
      ))}
    </ul>
  );
}

function ToolsError({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation(['nav', 'common']);
  return (
    <div className="mx-1 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2.5 text-xs text-sidebar-foreground">
      <div className="flex items-center gap-1.5 font-medium">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-destructive" aria-hidden="true" />
        {t('nav:tools.error_title', { defaultValue: "Couldn't load tools." })}
      </div>
      <p className="mt-1 text-sidebar-foreground/70">
        {t('nav:tools.error_hint', {
          defaultValue: 'Check your connection and try again.',
        })}
      </p>
      <button
        type="button"
        onClick={onRetry}
        className={cn(
          'mt-2 inline-flex items-center rounded-sm text-xs font-medium underline underline-offset-2',
          'hover:text-sidebar-accent-foreground',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring',
        )}
      >
        {t('nav:tools.retry', { defaultValue: 'Retry' })}
      </button>
    </div>
  );
}
