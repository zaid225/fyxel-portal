// Desktop search shell: [ scope ▾ | CommandInput … | ⌘K hint ]. Registers the
// global `/` and ⌘K/Ctrl+K shortcuts (ignored while typing elsewhere).

import { useEffect, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { CommandInput } from '@/components/ui/command';
import { CategoryScopeSelect } from './CategoryScopeSelect';
import { isEditableTarget } from '@/lib/is-editable-target';
import { cn } from '@/lib/utils';
import type { CategoryOption } from '@/hooks/useGlobalSearch';
import type { SearchScope } from './types';

interface SearchTriggerProps {
  query: string;
  onQueryChange: (q: string) => void;
  scope: SearchScope;
  onScopeChange: (s: SearchScope) => void;
  categoryOptions: CategoryOption[];
  toolCount: number;
  onFocus: () => void;
  inputRef: RefObject<HTMLInputElement | null>;
}

export function SearchTrigger({
  query, onQueryChange, scope, onScopeChange, categoryOptions, toolCount, onFocus, inputRef,
}: SearchTriggerProps) {
  const { t } = useTranslation(['nav']);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const isCmdK = (e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K');
      const isSlash = e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey;
      if (!isCmdK && !isSlash) return;
      if (isSlash && isEditableTarget(e.target)) return;
      e.preventDefault();
      inputRef.current?.focus();
      onFocus();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [inputRef, onFocus]);

  return (
    <div className="flex w-full items-center gap-0 rounded-md border border-border bg-background focus-within:ring-2 focus-within:ring-ring">
      <CategoryScopeSelect
        scope={scope}
        options={categoryOptions}
        onChange={onScopeChange}
        className="h-9 w-[150px] shrink-0 rounded-r-none border-0 border-r border-border bg-muted/40 text-xs focus:ring-0"
      />
      <div className="flex flex-1 items-center px-2">
        <CommandInput
          ref={inputRef}
          value={query}
          onValueChange={onQueryChange}
          onFocus={onFocus}
          placeholder={t('nav:search.placeholder', { defaultValue: 'Search {{count}} tools…', count: toolCount })}
          aria-label={t('nav:search.trigger_label', { defaultValue: 'Search tools' })}
          className="h-9"
        />
        <kbd className={cn('ml-2 hidden shrink-0 select-none rounded border border-border bg-muted px-1.5 text-[10px] text-muted-foreground lg:inline-block')}>
          ⌘K
        </kbd>
      </div>
    </div>
  );
}
