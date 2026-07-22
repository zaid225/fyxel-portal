// ThemePicker (P3-B) — searchable grid of live theme swatch previews.
//
//   • 262-entry catalog → windowed rendering (incremental slice grown by an
//     IntersectionObserver sentinel) so the grid stays fast without a heavy
//     virtualization dep. Search filters the full catalog, then the window
//     applies to the filtered set.
//   • Each swatch renders the theme's OWN token values client-side (this is a
//     PREVIEW only — the Worker bakes the authoritative tokens at publish).
//   • Light/Dark preview toggle re-renders swatches from the matching token
//     map. This previews the THEME, independent of the publish `mode`.
//
// All display strings resolve via t('blog_writer.*'); the component is
// controlled (value + onChange).

import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Search } from 'lucide-react';

import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import {
  BLOG_THEME_COUNT,
  searchBlogThemes,
  type BlogTheme,
  type BlogThemeMode,
} from '@/lib/themes/blog-theme-registry';

const WINDOW_STEP = 48;

interface ThemeSwatchProps {
  theme: BlogTheme;
  mode: BlogThemeMode;
  selected: boolean;
  onSelect: (id: string) => void;
}

function ThemeSwatch({ theme, mode, selected, onSelect }: ThemeSwatchProps) {
  const { t } = useTranslation('tools');
  const tokens = theme[mode];
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={() => onSelect(theme.id)}
      data-testid={`blog-theme-swatch-${theme.id}`}
      data-selected={selected ? 'true' : 'false'}
      title={theme.name}
      className={cn(
        'group relative flex flex-col overflow-hidden rounded-lg border text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        // ring-inset: the ring paints INSIDE the card, so the scroll container's
        // overflow can never clip the selection outline at the grid edges.
        selected ? 'border-primary ring-2 ring-inset ring-primary' : 'border-border hover:border-primary/50',
      )}
    >
      {/* Mini "post card" rendered from the theme's own tokens. */}
      <span
        aria-hidden="true"
        className="flex h-16 w-full flex-col justify-between p-2"
        style={{ backgroundColor: tokens.background, color: tokens.foreground }}
      >
        <span className="flex items-center gap-1">
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: tokens.primary }} />
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: tokens.accent }} />
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: tokens.muted }} />
        </span>
        <span className="space-y-1">
          <span className="block h-1.5 w-3/4 rounded-full" style={{ backgroundColor: tokens.foreground, opacity: 0.85 }} />
          <span className="block h-1.5 w-1/2 rounded-full" style={{ backgroundColor: tokens.mutedForeground, opacity: 0.7 }} />
        </span>
      </span>
      <span
        className="flex items-center justify-between gap-1 border-t px-2 py-1"
        style={{ backgroundColor: tokens.card, color: tokens.cardForeground, borderColor: tokens.border }}
      >
        <span className="truncate text-[11px] font-medium">{theme.name}</span>
        {selected ? (
          <Check className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
        ) : null}
      </span>
      {selected ? (
        <span className="sr-only">{t('blog_writer.theme_selected', { defaultValue: 'Selected' })}</span>
      ) : null}
    </button>
  );
}

export interface ThemePickerProps {
  value: string | null;
  mode: BlogThemeMode;
  onChange: (themeId: string) => void;
}

export function ThemePicker({ value, mode, onChange }: ThemePickerProps) {
  const { t } = useTranslation('tools');
  const [query, setQuery] = useState('');
  const [windowSize, setWindowSize] = useState(WINDOW_STEP);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const filtered = useMemo(() => searchBlogThemes(query), [query]);
  const visible = filtered.slice(0, windowSize);

  // Reset the window whenever the filter changes (fresh, short list first).
  useEffect(() => {
    setWindowSize(WINDOW_STEP);
  }, [query]);

  // Grow the window as the sentinel scrolls into view (dependency-free
  // incremental rendering; jsdom lacks IntersectionObserver so guard for it).
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    if (windowSize >= filtered.length) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setWindowSize((n) => Math.min(n + WINDOW_STEP, filtered.length));
        }
      },
      { rootMargin: '200px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [windowSize, filtered.length]);

  return (
    <div className="space-y-3" data-testid="blog-theme-picker">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="pl-8"
          data-testid="blog-theme-search"
          aria-label={t('blog_writer.theme_search_label', { defaultValue: 'Search themes' })}
          placeholder={t('blog_writer.theme_search_placeholder', {
            count: BLOG_THEME_COUNT,
            defaultValue: 'Search {count} themes…',
          })}
        />
      </div>

      {filtered.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground" data-testid="blog-theme-empty">
          {t('blog_writer.theme_no_results', { defaultValue: 'No themes match your search.' })}
        </p>
      ) : (
        <>
          <div
            role="radiogroup"
            aria-label={t('blog_writer.theme_grid_label', { defaultValue: 'Themes' })}
            className="blog-scroll grid max-h-72 grid-cols-3 gap-2 overflow-y-auto pr-1 sm:grid-cols-4 md:grid-cols-5"
            data-testid="blog-theme-grid"
          >
            {visible.map((theme) => (
              <ThemeSwatch
                key={theme.id}
                theme={theme}
                mode={mode}
                selected={value === theme.id}
                onSelect={onChange}
              />
            ))}
            {windowSize < filtered.length ? (
              <div ref={sentinelRef} aria-hidden="true" data-testid="blog-theme-sentinel" className="col-span-full h-1" />
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground" data-testid="blog-theme-count">
            {t('blog_writer.theme_showing', {
              shown: visible.length,
              total: filtered.length,
              defaultValue: 'Showing {shown} of {total}',
            })}
          </p>
        </>
      )}
    </div>
  );
}
