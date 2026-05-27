// ThemeSwitcher.
//
// Dropdown that swaps the active theme at runtime. Reads the catalogue from
// `@/lib/themes`, persists the selection in `useThemeStore`, and shows a tiny
// 4-swatch preview per theme so users can pick by feel.
//
// Independent from ModeToggle (light/dark) — both can be applied in any
// combination.
//
// Performance: the catalogue can hold 200+ themes, so we render in pages
// of `PAGE_SIZE` and grow the visible window via IntersectionObserver as
// the user scrolls toward the end. Resets when the search query changes
// or the dropdown reopens.

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Palette, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { useThemeStore, DEFAULT_THEME_ID } from '@/stores/themeStore';
import { getAllThemes, type Theme } from '@/lib/themes';

const PAGE_SIZE = 30;

interface Swatch {
  primary: string;
  secondary: string;
  accent: string;
  muted: string;
}

function ThemeRow({
  id,
  name,
  swatch,
  active,
  onPick,
}: {
  id: string;
  name: string;
  swatch: Swatch;
  active: boolean;
  onPick: (id: string) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onPick(id)}
      className={cn(
        'w-full flex items-center gap-3 px-2 py-2 rounded-md text-sm transition-colors',
        active ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/60',
      )}
    >
      <div className="flex -space-x-1" aria-hidden="true">
        <span className="h-4 w-4 rounded-full border border-background" style={{ background: swatch.primary }} />
        <span className="h-4 w-4 rounded-full border border-background" style={{ background: swatch.accent }} />
        <span className="h-4 w-4 rounded-full border border-background" style={{ background: swatch.secondary }} />
        <span className="h-4 w-4 rounded-full border border-background" style={{ background: swatch.muted }} />
      </div>
      <span className="flex-1 truncate text-left font-medium">{name}</span>
      {active && <Check className="h-4 w-4 text-primary" aria-hidden="true" />}
    </button>
  );
}

export function ThemeSwitcher() {
  const themeId = useThemeStore((s) => s.themeId);
  const setTheme = useThemeStore((s) => s.setTheme);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const themes: Theme[] = useMemo(() => getAllThemes(), []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return themes;
    return themes.filter((t) => t.name.toLowerCase().includes(q) || t.id.toLowerCase().includes(q));
  }, [themes, query]);

  // Reset paging window on every filter change or whenever the dropdown
  // opens. Also keeps the currently-active theme reachable on first open
  // (we ensure its index <= visibleCount further below).
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [query, open]);

  // If the active theme sits below the initial window, expand the window
  // just enough to include it so the checkmark is visible on open.
  useEffect(() => {
    if (!open) return;
    const idx = filtered.findIndex((t) => t.id === themeId);
    if (idx >= 0 && idx + 1 > visibleCount) {
      const aligned = Math.ceil((idx + 1) / PAGE_SIZE) * PAGE_SIZE;
      setVisibleCount(aligned);
    }
  }, [open, themeId, filtered, visibleCount]);

  const visible = filtered.slice(0, visibleCount);
  const hasMore = visibleCount < filtered.length;

  // IntersectionObserver-driven "load more" when the sentinel scrolls
  // into the scroll container.
  //
  // NOTE: `visibleCount` is in the dep array on purpose. After each
  // increment new items render ABOVE the sentinel (the sentinel stays at
  // the bottom of the list). The DOM node never leaves the viewport, so
  // IntersectionObserver does NOT re-fire on subsequent pages — it only
  // fires on transitions. Re-attaching the observer (via dep change)
  // forces a fresh callback if the sentinel is still intersecting, which
  // is what lets the user keep paging without scrolling further.
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open || !hasMore) return;
    const sentinel = sentinelRef.current;
    const root = scrollRef.current;
    if (!sentinel || !root) return;

    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            setVisibleCount((n) => Math.min(n + PAGE_SIZE, filtered.length));
          }
        }
      },
      { root, rootMargin: '120px 0px', threshold: 0 },
    );
    io.observe(sentinel);
    return () => io.disconnect();
  }, [open, hasMore, filtered.length, visibleCount]);

  const activeTheme = themes.find((t) => t.id === themeId);
  const activeSwatch: Swatch =
    activeTheme?.colors ?? { primary: 'var(--primary)', secondary: 'var(--secondary)', accent: 'var(--accent)', muted: 'var(--muted)' };

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Choose theme" title="Choose theme">
          <Palette className="h-5 w-5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={6}
        className="w-72 p-0 max-h-[min(70vh,420px)] overflow-hidden flex flex-col"
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        <div className="px-3 pt-3 pb-2">
          <DropdownMenuLabel className="px-0 pb-2 text-xs uppercase tracking-wider text-muted-foreground">
            Theme
          </DropdownMenuLabel>
          <div className="relative">
            <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search themes…"
              className="h-8 pl-7 text-sm"
            />
          </div>
        </div>

        <DropdownMenuSeparator />

        <div
          ref={scrollRef}
          className="flex-1 overflow-y-auto overscroll-contain p-1"
          data-radix-scroll-area-bypass="true"
        >
          <ThemeRow
            id={DEFAULT_THEME_ID}
            name="Nexvert default"
            swatch={activeSwatch}
            active={themeId === DEFAULT_THEME_ID}
            onPick={setTheme}
          />
          {visible.map((t) => (
            <ThemeRow
              key={t.id}
              id={t.id}
              name={t.name}
              swatch={t.colors}
              active={themeId === t.id}
              onPick={setTheme}
            />
          ))}
          {filtered.length === 0 && (
            <p className="px-2 py-4 text-xs text-center text-muted-foreground">No themes match.</p>
          )}

          {hasMore && (
            <div ref={sentinelRef} className="py-3 text-center" aria-hidden="true">
              <div className="inline-flex items-center gap-2 text-xs text-muted-foreground">
                <span className="h-1 w-1 rounded-full bg-muted-foreground/40 animate-pulse" />
                Loading more…
              </div>
            </div>
          )}
        </div>

        <DropdownMenuSeparator />
        <div className="px-3 py-2 text-[10px] text-muted-foreground flex items-center justify-between">
          <span>{themes.length + 1} themes</span>
          {query && (
            <span aria-live="polite">
              {filtered.length} match{filtered.length === 1 ? '' : 'es'}
            </span>
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
