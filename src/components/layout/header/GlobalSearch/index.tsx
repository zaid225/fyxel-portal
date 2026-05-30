// GlobalSearch — header tool search orchestrator.
//
// Desktop (≥ lg): inline CommandInput + scope select; results render in an
// absolutely-positioned panel below the input, open on focus and closed on
// blur/Esc/click-outside/navigation. Mobile (< lg): a search icon opens a
// full-screen Dialog. Selecting a tool records it as recent and navigates.

import { useCallback, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Command, CommandList } from '@/components/ui/command';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useGlobalSearch } from '@/hooks/useGlobalSearch';
import { useRecentToolsStore } from '@/stores/recentToolsStore';
import { SearchTrigger } from './SearchTrigger';
import { SearchResults } from './SearchResults';
import { MobileSearchModal } from './MobileSearchModal';
import type { SearchableTool } from '@/lib/global-search-fuse';

export function GlobalSearch() {
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const state = useGlobalSearch();
  const navigate = useNavigate();
  const recordToolOpen = useRecentToolsStore((s) => s.recordToolOpen);

  const [open, setOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const handleSelect = useCallback(
    (tool: SearchableTool) => {
      recordToolOpen(tool.id);
      setOpen(false);
      setMobileOpen(false);
      state.reset();
      navigate(`/tools/${tool.categorySlug}/${tool.slug}`);
    },
    [navigate, recordToolOpen, state],
  );

  if (!isDesktop) {
    return (
      <MobileSearchModal
        state={state}
        open={mobileOpen}
        onOpenChange={(o) => {
          setMobileOpen(o);
          if (!o) state.reset();
        }}
        onSelect={handleSelect}
      />
    );
  }

  return (
    <div
      ref={containerRef}
      className="relative flex-1 max-w-xl"
      onBlur={(e) => {
        // Close only when focus leaves the whole search container.
        if (!containerRef.current?.contains(e.relatedTarget as Node)) setOpen(false);
      }}
    >
      <Command shouldFilter={false} className="overflow-visible bg-transparent">
        <SearchTrigger
          query={state.query}
          onQueryChange={(q) => {
            state.setQuery(q);
            setOpen(true);
          }}
          scope={state.scope}
          onScopeChange={state.setScope}
          categoryOptions={state.categoryOptions}
          toolCount={state.toolCount}
          onFocus={() => setOpen(true)}
          inputRef={inputRef}
        />
        {open ? (
          <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-50 rounded-md border border-border bg-popover shadow-lg motion-reduce:transition-none">
            <CommandList>
              <SearchResults state={state} onSelect={handleSelect} />
            </CommandList>
          </div>
        ) : null}
      </Command>
    </div>
  );
}
