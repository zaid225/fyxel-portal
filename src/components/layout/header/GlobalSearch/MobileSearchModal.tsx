// Mobile full-screen search. A search icon button opens a Dialog containing
// the same scope select + CommandInput + SearchResults.

import { useRef } from 'react';
import { Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Dialog, DialogContent, DialogTrigger, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Command, CommandInput, CommandList } from '@/components/ui/command';
import { CategoryScopeSelect } from './CategoryScopeSelect';
import { SearchResults } from './SearchResults';
import type { GlobalSearchResult } from '@/hooks/useGlobalSearch';
import type { SearchableTool } from '@/lib/global-search-fuse';

interface MobileSearchModalProps {
  state: GlobalSearchResult;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (tool: SearchableTool) => void;
}

export function MobileSearchModal({ state, open, onOpenChange, onSelect }: MobileSearchModalProps) {
  const { t } = useTranslation(['nav']);
  const inputRef = useRef<HTMLInputElement | null>(null);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t('nav:search.trigger_label', { defaultValue: 'Search tools' })}>
          <Search className="h-5 w-5" />
        </Button>
      </DialogTrigger>
      <DialogContent className="top-0 left-0 h-[100dvh] w-screen max-w-none translate-x-0 translate-y-0 rounded-none p-0">
        <DialogTitle className="sr-only">{t('nav:search.trigger_label', { defaultValue: 'Search tools' })}</DialogTitle>
        <Command shouldFilter={false} className="h-full">
          <div className="flex items-center gap-2 border-b border-border p-3">
            <CategoryScopeSelect scope={state.scope} options={state.categoryOptions} onChange={state.setScope} className="h-9 w-[130px] shrink-0 text-xs" />
            <CommandInput
              ref={inputRef}
              value={state.query}
              onValueChange={state.setQuery}
              autoFocus
              placeholder={t('nav:search.placeholder', { defaultValue: 'Search {{count}} tools…', count: state.toolCount })}
              className="h-9 flex-1"
            />
          </div>
          <CommandList className="max-h-none flex-1">
            <SearchResults state={state} onSelect={onSelect} />
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
