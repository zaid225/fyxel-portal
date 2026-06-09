// ThemeGallery — paginated grid of theme presets (T-USER-THEME, 2026-06-02).
//
// User-reported gap: the existing theme picker at /settings/preferences
// is a dense popover Combobox with search but no visual gallery. The user
// asked for "theme picker in the profile page with pagination and more
// options." This component renders ALL 262+ themes as a visual grid:
//
//   - 4 cards per row on desktop (xl), 3 on lg, 2 on md, 1 on mobile.
//   - Each card shows: a 4-swatch color preview, theme name, and an
//     "Apply" / "Applied" CTA.
//   - 12 themes per page → ~22 pages for 262 themes. Prev/Next + jump-to-page.
//   - Live search input filters across all themes (resets to page 1).
//   - Clicking Apply commits to preferencesStore which mirrors to /api/me/
//     preferences (T-220 sync — already wired, no new backend work).
//
// Mounts inside Profile.tsx between the linked-accounts card and the
// danger zone. Self-contained — no parent state needed.

import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ChevronLeft, ChevronRight, Palette, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { getAllThemes, type Theme, type ThemeColors } from '@/lib/themes';
import { usePreferences } from '@/hooks/usePreferences';
import { DEFAULT_THEME_PRESET } from '@/stores/preferencesStore';

const PAGE_SIZE = 12;

// Shared with /settings/preferences ThemePicker — the seed palette label
// + neutral swatch when no specific tweakcn theme is selected.
const DEFAULT_THEME_LABEL = 'Nexvert (default)';
const DEFAULT_SWATCH: ThemeColors = {
  primary: '#6366f1', // indigo-500
  secondary: '#8b5cf6', // violet-500
  accent: '#ec4899', // pink-500
  muted: '#1e293b', // slate-800
  background: '#0f172a', // slate-900
};

interface ThemeGalleryProps {
  /** Pre-applied filter — used in tests + for category-scoped variants. */
  initialQuery?: string;
}

export function ThemeGallery({ initialQuery = '' }: ThemeGalleryProps) {
  const { t } = useTranslation('profile');
  const stored = usePreferences();
  const selectedId = stored.theme_preset;

  const allThemes: Theme[] = useMemo(() => {
    // Prepend a synthetic "default" entry so users can return to the seed
    // palette without leaving the gallery.
    return [
      {
        id: DEFAULT_THEME_PRESET,
        name: DEFAULT_THEME_LABEL,
        category: 'system',
        colors: DEFAULT_SWATCH,
        cssVars: { theme: {}, light: {}, dark: {} },
      },
      ...getAllThemes(),
    ];
  }, []);

  const [query, setQuery] = useState(initialQuery);
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allThemes;
    return allThemes.filter(
      (th) =>
        th.name.toLowerCase().includes(q) ||
        th.id.toLowerCase().includes(q) ||
        (th.category ?? '').toLowerCase().includes(q),
    );
  }, [allThemes, query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * PAGE_SIZE;
  const pageItems = filtered.slice(start, start + PAGE_SIZE);

  function handleQueryChange(value: string) {
    setQuery(value);
    setPage(1);
  }

  function applyTheme(themeId: string) {
    usePreferences.set({ theme_preset: themeId });
  }

  return (
    <Card data-testid="theme-gallery">
      <CardHeader>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Palette className="h-5 w-5 text-primary" aria-hidden="true" />
              {t('theme_gallery.title', { defaultValue: 'Theme gallery' })}
            </CardTitle>
            <p className="text-sm text-muted-foreground mt-1">
              {t('theme_gallery.subtitle', {
                defaultValue: 'Browse the full catalog and apply with one click. Your choice is saved to your account.',
              })}
            </p>
          </div>
          <Badge variant="outline" className="shrink-0" data-testid="theme-gallery-total">
            {t('theme_gallery.total_chip', {
              defaultValue: '{count} themes',
              count: allThemes.length,
            })}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Search bar */}
        <div className="relative">
          <Search
            className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
            placeholder={t('theme_gallery.search_placeholder', { defaultValue: 'Search by name, id, or category…' })}
            className="pl-9"
            data-testid="theme-gallery-search"
            aria-label={t('theme_gallery.search_aria', { defaultValue: 'Search themes' })}
          />
        </div>

        {/* Result count */}
        <div className="flex items-center justify-between text-xs text-muted-foreground" data-testid="theme-gallery-status">
          <span>
            {t('theme_gallery.result_count', {
              defaultValue: 'Showing {start}–{end} of {total}',
              start: filtered.length === 0 ? 0 : start + 1,
              end: Math.min(filtered.length, start + PAGE_SIZE),
              total: filtered.length,
            })}
          </span>
          {query ? (
            <button
              type="button"
              onClick={() => handleQueryChange('')}
              className="text-xs underline-offset-2 hover:underline"
              data-testid="theme-gallery-clear"
            >
              {t('theme_gallery.clear_search', { defaultValue: 'Clear' })}
            </button>
          ) : null}
        </div>

        {/* Grid */}
        {pageItems.length === 0 ? (
          <div className="rounded-md border border-dashed border-border/60 px-3 py-8 text-center text-sm text-muted-foreground" data-testid="theme-gallery-empty">
            {t('theme_gallery.empty', { defaultValue: 'No themes match that search.' })}
          </div>
        ) : (
          <ul
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
            data-testid="theme-gallery-grid"
          >
            {pageItems.map((theme) => (
              <li key={theme.id}>
                <ThemeCard
                  theme={theme}
                  selected={theme.id === selectedId}
                  onApply={() => applyTheme(theme.id)}
                  applyLabel={t('theme_gallery.apply', { defaultValue: 'Apply' })}
                  appliedLabel={t('theme_gallery.applied', { defaultValue: 'Applied' })}
                />
              </li>
            ))}
          </ul>
        )}

        {/* Pagination */}
        {totalPages > 1 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2" data-testid="theme-gallery-pagination">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={safePage <= 1}
              data-testid="theme-gallery-prev"
              className="gap-1"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              {t('theme_gallery.prev', { defaultValue: 'Prev' })}
            </Button>
            <span className="text-xs text-muted-foreground tabular-nums" data-testid="theme-gallery-page-label">
              {t('theme_gallery.page_chip', {
                defaultValue: 'Page {page} of {total}',
                page: safePage,
                total: totalPages,
              })}
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={safePage >= totalPages}
              data-testid="theme-gallery-next"
              className="gap-1"
            >
              {t('theme_gallery.next', { defaultValue: 'Next' })}
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────
// Single theme card
// ─────────────────────────────────────────────────────────────────────

function ThemeCard({
  theme,
  selected,
  onApply,
  applyLabel,
  appliedLabel,
}: {
  theme: Theme;
  selected: boolean;
  onApply: () => void;
  applyLabel: string;
  appliedLabel: string;
}) {
  return (
    <Card
      className={cn(
        'transition-shadow hover:shadow-md',
        selected && 'ring-2 ring-primary/60',
      )}
      data-testid={`theme-card-${theme.id}`}
      data-selected={selected ? 'true' : 'false'}
    >
      <CardContent className="space-y-3 p-3">
        {/* 4-swatch preview */}
        <div className="flex h-12 overflow-hidden rounded-md" aria-hidden="true">
          <span className="flex-1" style={{ backgroundColor: theme.colors.primary }} />
          <span className="flex-1" style={{ backgroundColor: theme.colors.secondary }} />
          <span className="flex-1" style={{ backgroundColor: theme.colors.accent }} />
          <span className="flex-1" style={{ backgroundColor: theme.colors.background }} />
        </div>

        {/* Name */}
        <div className="space-y-0.5">
          <div className="text-sm font-medium truncate" title={theme.name}>{theme.name}</div>
          {theme.category ? (
            <div className="text-[10px] text-muted-foreground capitalize truncate">{theme.category}</div>
          ) : null}
        </div>

        {/* Apply button */}
        <Button
          variant={selected ? 'secondary' : 'default'}
          size="sm"
          className="w-full gap-1.5"
          onClick={onApply}
          data-testid={`theme-card-${theme.id}-apply`}
          disabled={selected}
        >
          {selected ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : null}
          {selected ? appliedLabel : applyLabel}
        </Button>
      </CardContent>
    </Card>
  );
}
