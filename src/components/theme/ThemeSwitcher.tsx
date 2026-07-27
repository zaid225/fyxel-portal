// ThemeSwitcher (T-27 scaffold; T-225 completes the deferral by routing
// reads/writes through the unified `preferencesStore` via the `themeStore`
// facade — PRD-15 §5.3).
//
// Dropdown that swaps the active tweakcn preset at runtime. Reads the
// catalogue from `@/lib/themes`, persists the selection in the
// unified preferencesStore (under the `theme_preset` key — see
// `fyxel.preferences` localStorage entry), and shows a tiny 4-swatch
// preview per theme so users can pick by feel. The selection is the same
// dimension surfaced on `/settings/preferences` (T-226), so a change made
// here propagates to the settings page form and vice versa within the
// same tab. Cross-tab + cross-device propagation is handled by
// preferencesStore (storage events; future `/api/me` poll).
//
// Independent from ModeToggle (light/dark) — both can be applied in any
// combination.
//
// Catalog size: ~260 themes. We render the full filtered list eagerly inside
// a scrollable dropdown — IntersectionObserver paging was previously used
// but was unreliable inside Radix's portalled DropdownMenuContent (scroll
// events were occasionally captured by the portal, leaving the sentinel
// continuously intersecting without re-firing). At ~260 lightweight rows the
// DOM cost is negligible and the eager render eliminates the bug class.
//
// Implementation note (T-225): the component still imports `useThemeStore`
// + `DEFAULT_THEME_ID` for backwards-compatible call shape — the underlying
// store is now a thin selector facade that delegates to preferencesStore.
// No call-site changes were needed in this component.

import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight, Check, Palette, RotateCcw, Search } from 'lucide-react';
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

/**
 * Anchor target for the full paginated theme gallery on the profile
 * page. The Profile page mounts the `ThemeGallery` component (search +
 * pagination + larger cards) under `#profile-theme-gallery-slot` — see
 * `src/pages/settings/Profile.tsx`. The header dropdown stays compact;
 * users who want to browse all 262+ themes follow this link.
 */
const PROFILE_THEME_GALLERY_HREF = '/settings/profile#profile-theme-gallery-slot';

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
  const { t } = useTranslation('nav');
  const themeId = useThemeStore((s) => s.themeId);
  const setTheme = useThemeStore((s) => s.setTheme);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const themes: Theme[] = useMemo(() => getAllThemes(), []);
  const isDefaultActive = themeId === DEFAULT_THEME_ID;

  const handleResetDefault = () => {
    setTheme(DEFAULT_THEME_ID);
    setOpen(false);
  };

  const handleBrowseAll = () => {
    // <Link> handles the navigation; we just close the dropdown so the
    // popover doesn't linger on top of the profile page after the route
    // change.
    setOpen(false);
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return themes;
    return themes.filter((t) => t.name.toLowerCase().includes(q) || t.id.toLowerCase().includes(q));
  }, [themes, query]);

  const activeTheme = themes.find((t) => t.id === themeId);
  const activeSwatch: Swatch =
    activeTheme?.colors ?? { primary: 'var(--primary)', secondary: 'var(--secondary)', accent: 'var(--accent)', muted: 'var(--muted)' };

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('header.theme_choose', { defaultValue: 'Choose theme' })}
          title={t('header.theme_choose', { defaultValue: 'Choose theme' })}
        >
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
              placeholder={t('header.theme_search_placeholder', { defaultValue: 'Search themes…' })}
              className="h-8 pl-7 text-sm"
            />
          </div>
        </div>

        <DropdownMenuSeparator />

        <div
          className="flex-1 overflow-y-auto overscroll-contain p-1"
          data-radix-scroll-area-bypass="true"
        >
          <ThemeRow
            id={DEFAULT_THEME_ID}
            name="Fyxel default"
            swatch={activeSwatch}
            active={themeId === DEFAULT_THEME_ID}
            onPick={setTheme}
          />
          {filtered.map((t) => (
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
            <p className="px-2 py-4 text-xs text-center text-muted-foreground">
              {t('header.theme_no_matches', { defaultValue: 'No themes match.' })}
            </p>
          )}
        </div>

        <DropdownMenuSeparator />
        {/* Footer: quick actions ("Reset to default", "Browse all in
            profile") + theme counter. The "Browse all" Link navigates to
            the Profile page where <ThemeGallery /> mounts the full
            paginated grid (search + 4-up cards + pagination). The
            dropdown closes on either action so the popover doesn't
            linger on top of the destination. */}
        <div className="flex flex-col gap-1 px-2 py-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 justify-start gap-2 px-2 text-xs"
            onClick={handleResetDefault}
            disabled={isDefaultActive}
            data-testid="theme-switcher-reset-default"
            aria-label={t('header.theme_reset_default', {
              defaultValue: 'Reset to default theme',
            })}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="flex-1 text-left">
              {t('header.theme_reset_default', { defaultValue: 'Reset to default theme' })}
            </span>
          </Button>
          <Button
            asChild
            variant="secondary"
            size="sm"
            className="h-8 justify-start gap-2 px-2 text-xs"
            data-testid="theme-switcher-browse-all"
          >
            <Link to={PROFILE_THEME_GALLERY_HREF} onClick={handleBrowseAll}>
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="flex-1 text-left">
                {t('header.theme_browse_all', {
                  defaultValue: 'Browse all themes in profile',
                })}
              </span>
            </Link>
          </Button>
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
