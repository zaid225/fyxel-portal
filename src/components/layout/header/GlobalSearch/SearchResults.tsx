// SearchResults — picks the right view for the current state: loading,
// error (+retry), empty (no query), zero-match (+suggestion chips), or the
// category-grouped result list with "View all in <Category>" links.

import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, RefreshCw } from 'lucide-react';
import { resolveIcon } from '@/lib/lucide-icons';
import { CommandGroup, CommandItem } from '@/components/ui/command';
import { Button } from '@/components/ui/button';
import { ResultRow } from './ResultRow';
import { EmptyState } from './EmptyState';
import type { GlobalSearchResult } from '@/hooks/useGlobalSearch';
import type { SearchableTool } from '@/lib/global-search-fuse';

interface SearchResultsProps {
  state: GlobalSearchResult;
  onSelect: (tool: SearchableTool) => void;
}

export function SearchResults({ state, onSelect }: SearchResultsProps) {
  const { t } = useTranslation(['nav']);
  const navigate = useNavigate();

  if (state.isError) {
    return (
      <div className="flex flex-col items-center gap-3 px-4 py-8 text-sm">
        <p className="text-muted-foreground">{t('nav:search.error_title', { defaultValue: "Couldn't load tools." })}</p>
        <Button variant="outline" size="sm" onClick={() => state.refetch()}>
          <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
          {t('nav:search.error_retry', { defaultValue: 'Retry' })}
        </Button>
      </div>
    );
  }

  if (state.isLoading) {
    return (
      <div className="px-4 py-8 text-center text-sm text-muted-foreground">
        {t('nav:search.loading', { defaultValue: 'Loading tools…' })}
      </div>
    );
  }

  if (!state.isSearching) {
    return <EmptyState sections={state.empty} query="" onSelect={onSelect} />;
  }

  if (state.groups.length === 0) {
    return (
      <div className="px-4 py-8 text-sm">
        <p className="text-foreground">{t('nav:search.no_results', { defaultValue: 'No tools match "{{query}}".', query: state.query })}</p>
        {state.suggestions.length > 0 ? (
          <>
            <p className="mt-3 text-xs text-muted-foreground">
              {t('nav:search.no_results_hint', { defaultValue: 'Try a broader term or browse a category:' })}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {state.suggestions.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="rounded-full border border-border px-3 py-1 text-xs hover:bg-accent"
                  onClick={() => navigate(`/tools/${c.categorySlug}`)}
                >
                  {c.name}
                </button>
              ))}
            </div>
          </>
        ) : null}
      </div>
    );
  }

  return (
    <>
      {state.isSearching && state.groups.length > 0 ? (
        <div className="sr-only" role="status" aria-live="polite">
          {t('nav:search.results_status', { defaultValue: '{{count}} results', count: state.groups.reduce((n, g) => n + g.totalCount, 0) })}
        </div>
      ) : null}
      {state.groups.map((group) => {
        const GroupIcon = resolveIcon(group.categoryIcon);
        return (
          <CommandGroup
            key={group.categoryId}
            heading={`${group.categoryName} · ${t('nav:search.group_count', { defaultValue: '{{count}} results', count: group.totalCount })}`}
          >
            <div className="sr-only">
              <GroupIcon aria-hidden="true" />
            </div>
            {group.tools.map((tool) => (
              <ResultRow key={tool.id} tool={tool} query={state.query} onSelect={onSelect} />
            ))}
            {group.truncated ? (
              <CommandItem
                value={`__view_all_${group.categorySlug}__`}
                onSelect={() => navigate(`/tools/${group.categorySlug}`)}
              >
                <ArrowRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                <span>{t('nav:search.view_all_in', { defaultValue: 'View all in {{category}}', category: group.categoryName })}</span>
              </CommandItem>
            ) : null}
          </CommandGroup>
        );
      })}
    </>
  );
}
