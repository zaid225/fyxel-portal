// /settings/preferences page — T-226 (PRD-15 §6.1).
//
// Single-column form binding the six preference fields PRD-15 lists in §6.1
// to LOCAL form state, then committed to the unified `preferencesStore`
// (T-223) via `usePreferences.set` on Save. The store's middleware fans the
// patch out to:
//
//   - localStorage `fyxel.preferences` (persist middleware, synchronous);
//   - sibling tabs via the `storage` event listener (T-223 §5.6);
//   - DOM apply via the `themeStore` facade subscriber (T-225 — runs
//     applyTheme + html.dark when `theme_preset` / `theme_mode` change);
//   - i18next via `setPreferences`'s side-effect (T-223 — runs
//     `i18n.changeLanguage` when `language` changes).
//
// Today the slice is FE-only. There is no `/api/users/me/preferences`
// PATCH hook yet (PRD-15 §8.1 / T-222 backend slot remains todo). When
// the backend lands, the Save handler grows a TanStack Mutation call that
// fires before the store write; the optimistic state already lives in
// the store, so failure handling is "rollback store + toast".
//
// Why a Save button instead of commit-on-change:
//   PRD-15 §6.1 explicitly mandates "[ Save changes ] ← disabled until
//   form dirty". §6.4 reinforces the optimistic-then-persist contract
//   that the future mutation will rely on. The form-local state is the
//   slot the future mutation needs.
//
// Cross-surface coordination:
//   The header ThemeSwitcher (T-225) commits a preset choice DIRECTLY to
//   the store (no Save button — preview-style UX). Per PRD-15 §5.3, those
//   header commits propagate into this page's form, and vice versa, within
//   the same tab. The useEffect re-seed below handles the in-bound flow.
//
// Surface owned by this page (matches PRD-15 §6.1 mock 1:1):
//   - Appearance: theme preset, mode (light/system/dark), density
//     (comfortable/compact).
//   - Language: en-US / es-ES / hi-IN endonym dropdown.
//   - Sidebar: default state (expanded/collapsed), show coming-soon toggle.
//
// Out of T-226 scope:
//   - PostHog `preferences_changed` event (PRD-15 §10) — lands with
//     PostHog init in Phase 4; the Save handler stays the single mutation
//     surface so the event emits once per click.
//   - Anonymous → auth merge call (POST /api/users/me/preferences/merge,
//     PRD-15 §8.1) — paired with the backend route landing (T-222).
//   - Keyboard shortcuts (PRD-15 §17.7) — separate task; the form fields
//     here are what the shortcuts mutate.
//   - i18n: no `settings.preferences` namespace exists yet. The page
//     ships with hardcoded English strings matching the rest of
//     `/settings/*` (Profile.tsx, Account.tsx, notifications/index.tsx).
//     Namespace authoring follows the T-200 chained-UI pass.
//
// Routing classification (matches /settings/notifications, PRD-13 §6):
//   - Protected — signed-in only. Wired in App.tsx alongside this file.
//   - NOT VerifiedEmailGated — adjusting preferences must remain
//     reachable for unverified users (same posture as /settings/account
//     and /settings/notifications; PRD-10 Q-PROF-AUG-03).
//
// Test-ids (stable selectors for the Playwright suite landing with T-416):
//   `preferences-page`,
//   `preferences-card-{appearance,language,sidebar}`,
//   `preferences-theme-trigger`,
//   `preferences-mode-{light,system,dark}`,
//   `preferences-density-{comfortable,compact}`,
//   `preferences-language-trigger`,
//   `preferences-sidebar-{expanded,collapsed}`,
//   `preferences-coming-soon-switch`,
//   `preferences-save-button`, `preferences-discard-button`.

import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Loader2, Palette, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import { getAllThemes, type Theme } from '@/lib/themes';
import { usePreferences, type Preferences } from '@/hooks/usePreferences';
import { DEFAULT_THEME_PRESET } from '@/stores/preferencesStore';
import { SUPPORTED_LANGUAGES, type SupportedLanguage } from '@/i18n';

const DEFAULT_THEME_LABEL = 'Fyxel default';

// Endonyms (PRD-17 §8.1) — render each language in its own script, NOT in
// English. Mirrors `LanguagePicker.tsx` so the two pickers feel like the
// same surface.
const ENDONYMS: Record<SupportedLanguage, string> = {
  'en-US': 'English',
  'es-ES': 'Español',
  'hi-IN': 'हिन्दी',
};

interface SwatchSet {
  primary: string;
  secondary: string;
  accent: string;
  muted: string;
}

const DEFAULT_SWATCH: SwatchSet = {
  primary: 'var(--primary)',
  secondary: 'var(--secondary)',
  accent: 'var(--accent)',
  muted: 'var(--muted)',
};

function Swatches({ swatch }: { swatch: SwatchSet }) {
  return (
    <div className="flex -space-x-1 shrink-0" aria-hidden="true">
      <span
        className="h-4 w-4 rounded-full border border-background"
        style={{ background: swatch.primary }}
      />
      <span
        className="h-4 w-4 rounded-full border border-background"
        style={{ background: swatch.accent }}
      />
      <span
        className="h-4 w-4 rounded-full border border-background"
        style={{ background: swatch.secondary }}
      />
      <span
        className="h-4 w-4 rounded-full border border-background"
        style={{ background: swatch.muted }}
      />
    </div>
  );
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
  swatch: SwatchSet;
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
      data-testid={`preferences-theme-row-${id}`}
    >
      <Swatches swatch={swatch} />
      <span className="flex-1 truncate text-left font-medium">{name}</span>
      {active && <Check className="h-4 w-4 text-primary" aria-hidden="true" />}
    </button>
  );
}

function ThemePicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (id: string) => void;
}) {
  const { t } = useTranslation('settings');
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const themes: Theme[] = useMemo(() => getAllThemes(), []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return themes;
    return themes.filter(
      (t) => t.name.toLowerCase().includes(q) || t.id.toLowerCase().includes(q),
    );
  }, [themes, query]);

  const active = themes.find((t) => t.id === value);
  const activeLabel =
    value === DEFAULT_THEME_PRESET ? DEFAULT_THEME_LABEL : active?.name ?? 'Custom theme';
  const activeSwatch: SwatchSet = active?.colors ?? DEFAULT_SWATCH;

  const pick = (id: string) => {
    onChange(id);
    setOpen(false);
    setQuery('');
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label="Choose theme preset"
          className="w-full justify-between font-normal"
          data-testid="preferences-theme-trigger"
        >
          <span className="flex items-center gap-3 min-w-0">
            <Swatches swatch={activeSwatch} />
            <span className="truncate">{activeLabel}</span>
          </span>
          <Palette className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={6}
        className="w-[var(--radix-popover-trigger-width)] min-w-[18rem] p-0 max-h-[min(70vh,420px)] overflow-hidden flex flex-col"
      >
        <div className="px-3 pt-3 pb-2">
          <div className="relative">
            <Search
              className="absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search themes…"
              className="h-8 pl-7 text-sm"
              aria-label="Search themes"
            />
          </div>
        </div>
        <div
          className="flex-1 overflow-y-auto overscroll-contain p-1"
          data-radix-scroll-area-bypass="true"
        >
          <ThemeRow
            id={DEFAULT_THEME_PRESET}
            name={DEFAULT_THEME_LABEL}
            swatch={activeSwatch}
            active={value === DEFAULT_THEME_PRESET}
            onPick={pick}
          />
          {filtered.map((t) => (
            <ThemeRow
              key={t.id}
              id={t.id}
              name={t.name}
              swatch={t.colors}
              active={value === t.id}
              onPick={pick}
            />
          ))}
          {filtered.length === 0 && (
            <p className="px-2 py-4 text-xs text-center text-muted-foreground">
              No themes match.
            </p>
          )}
        </div>
        <div className="px-3 py-2 text-[10px] text-muted-foreground border-t flex items-center justify-between">
          <span>
            {t('preferences.theme_picker.theme_count', {
              count: themes.length + 1,
              defaultValue: '{count, plural, one {# theme} other {# themes}}',
            })}
          </span>
          {query && (
            <span aria-live="polite">
              {t('preferences.theme_picker.match_count', {
                count: filtered.length,
                defaultValue: '{count, plural, one {# match} other {# matches}}',
              })}
            </span>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export default function PreferencesSettings() {
  const { t } = useTranslation('settings');
  const stored = usePreferences();
  const [form, setForm] = useState<Preferences>(stored);
  const [isSaving, setIsSaving] = useState(false);

  // Re-seed local form when the store snapshot changes externally
  // (cross-tab write, header ThemeSwitcher commit, future /api/me poll).
  // Watch individual primitives instead of the object identity so the
  // effect fires only on actual value diffs — useShallow inside
  // usePreferences already guarantees referential stability across renders
  // when nothing changed.
  useEffect(() => {
    setForm({
      theme_preset: stored.theme_preset,
      theme_mode: stored.theme_mode,
      language: stored.language,
      density: stored.density,
      sidebar_collapsed: stored.sidebar_collapsed,
      sidebar_show_coming_soon: stored.sidebar_show_coming_soon,
    });
  }, [
    stored.theme_preset,
    stored.theme_mode,
    stored.language,
    stored.density,
    stored.sidebar_collapsed,
    stored.sidebar_show_coming_soon,
  ]);

  const dirty = useMemo(
    () =>
      form.theme_preset !== stored.theme_preset ||
      form.theme_mode !== stored.theme_mode ||
      form.language !== stored.language ||
      form.density !== stored.density ||
      form.sidebar_collapsed !== stored.sidebar_collapsed ||
      form.sidebar_show_coming_soon !== stored.sidebar_show_coming_soon,
    [form, stored],
  );

  const handleSave = () => {
    setIsSaving(true);
    try {
      usePreferences.set(form);
      toast.success(t('preferences.toast.saved', { defaultValue: 'Preferences saved.' }));
    } catch {
      // localStorage write is synchronous & exceptional only when storage
      // is unavailable (incognito with strict mode). Surface a friendly
      // toast and keep the form state — user can retry.
      toast.error(
        t('preferences.toast.save_failed', {
          defaultValue: "Couldn't save preferences. Try again.",
        }),
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleDiscard = () => {
    setForm({
      theme_preset: stored.theme_preset,
      theme_mode: stored.theme_mode,
      language: stored.language,
      density: stored.density,
      sidebar_collapsed: stored.sidebar_collapsed,
      sidebar_show_coming_soon: stored.sidebar_show_coming_soon,
    });
  };

  const patchForm = (patch: Partial<Preferences>) =>
    setForm((prev) => ({ ...prev, ...patch }));

  return (
    <div
      className="max-w-3xl mx-auto py-10 px-4 sm:px-6 lg:px-8"
      data-testid="preferences-page"
    >
      <header className="mb-6">
        <h1 className="text-2xl md:text-3xl font-semibold tracking-tight">
          Preferences
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Personalize how Fyxel looks and behaves. Theme, mode, and language
          choices propagate across browser tabs instantly; cross-device sync
          arrives in the next release.
        </p>
      </header>

      <div className="space-y-6">
        {/* Appearance — theme preset, mode, density */}
        <Card data-testid="preferences-card-appearance">
          <CardHeader>
            <CardTitle>{t('preferences.card_appearance_title', { defaultValue: 'Appearance' })}</CardTitle>
            <CardDescription>
              Theme palette, light/dark mode, and UI density.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="space-y-2">
              <Label
                htmlFor="preferences-theme-trigger"
                className="text-sm font-medium"
              >
                Theme preset
              </Label>
              <ThemePicker
                value={form.theme_preset}
                onChange={(id) => patchForm({ theme_preset: id })}
              />
              <p className="text-xs text-muted-foreground">
                The header palette button applies a preset immediately for
                preview; saving here is what persists the choice across reloads.
              </p>
            </div>

            <div className="space-y-2">
              <Label className="text-sm font-medium" id="preferences-mode-label">
                Mode
              </Label>
              <RadioGroup
                value={form.theme_mode}
                onValueChange={(v) =>
                  patchForm({ theme_mode: v as Preferences['theme_mode'] })
                }
                aria-labelledby="preferences-mode-label"
                className="flex flex-wrap gap-x-6 gap-y-2"
              >
                {(['light', 'system', 'dark'] as const).map((mode) => (
                  <div key={mode} className="flex items-center gap-2">
                    <RadioGroupItem
                      value={mode}
                      id={`preferences-mode-${mode}`}
                      data-testid={`preferences-mode-${mode}`}
                    />
                    <Label
                      htmlFor={`preferences-mode-${mode}`}
                      className="text-sm font-normal capitalize"
                    >
                      {mode}
                    </Label>
                  </div>
                ))}
              </RadioGroup>
              <p className="text-xs text-muted-foreground">
                <span className="font-medium">
                  {t('preferences.mode_system_label', { defaultValue: 'System' })}
                </span>{' '}
                {t('preferences.mode_system_hint', {
                  defaultValue:
                    'follows your OS dark-mode setting and switches automatically when it changes.',
                })}
              </p>
            </div>

            <div className="space-y-2">
              <Label
                className="text-sm font-medium"
                id="preferences-density-label"
              >
                Density
              </Label>
              <RadioGroup
                value={form.density}
                onValueChange={(v) =>
                  patchForm({ density: v as Preferences['density'] })
                }
                aria-labelledby="preferences-density-label"
                className="flex flex-wrap gap-x-6 gap-y-2"
              >
                {(['comfortable', 'compact'] as const).map((d) => (
                  <div key={d} className="flex items-center gap-2">
                    <RadioGroupItem
                      value={d}
                      id={`preferences-density-${d}`}
                      data-testid={`preferences-density-${d}`}
                    />
                    <Label
                      htmlFor={`preferences-density-${d}`}
                      className="text-sm font-normal capitalize"
                    >
                      {d}
                    </Label>
                  </div>
                ))}
              </RadioGroup>
              <p className="text-xs text-muted-foreground">
                Compact tightens vertical spacing across catalog grids and
                lists. More surfaces honor this setting as new tool runners ship.
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Language */}
        <Card data-testid="preferences-card-language">
          <CardHeader>
            <CardTitle>{t('preferences.card_language_title', { defaultValue: 'Language' })}</CardTitle>
            <CardDescription>
              The language Fyxel renders its UI in. Per-tool output language
              is unaffected.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-2 max-w-sm">
              <Label
                htmlFor="preferences-language-trigger"
                className="text-sm font-medium"
              >
                Display language
              </Label>
              <Select
                value={form.language}
                onValueChange={(v) =>
                  patchForm({ language: v as SupportedLanguage })
                }
              >
                <SelectTrigger
                  id="preferences-language-trigger"
                  data-testid="preferences-language-trigger"
                  aria-label={t('preferences.language_select_aria', { defaultValue: 'Display language' })}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SUPPORTED_LANGUAGES.map((lng) => (
                    <SelectItem key={lng} value={lng}>
                      {ENDONYMS[lng]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        {/* Sidebar */}
        <Card data-testid="preferences-card-sidebar">
          <CardHeader>
            <CardTitle>{t('preferences.card_sidebar_title', { defaultValue: 'Sidebar' })}</CardTitle>
            <CardDescription>
              How the main navigation behaves on first load.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="space-y-2">
              <Label
                className="text-sm font-medium"
                id="preferences-sidebar-label"
              >
                Default state
              </Label>
              <RadioGroup
                value={form.sidebar_collapsed ? 'collapsed' : 'expanded'}
                onValueChange={(v) =>
                  patchForm({ sidebar_collapsed: v === 'collapsed' })
                }
                aria-labelledby="preferences-sidebar-label"
                className="flex flex-wrap gap-x-6 gap-y-2"
              >
                {(['expanded', 'collapsed'] as const).map((s) => (
                  <div key={s} className="flex items-center gap-2">
                    <RadioGroupItem
                      value={s}
                      id={`preferences-sidebar-${s}`}
                      data-testid={`preferences-sidebar-${s}`}
                    />
                    <Label
                      htmlFor={`preferences-sidebar-${s}`}
                      className="text-sm font-normal capitalize"
                    >
                      {s}
                    </Label>
                  </div>
                ))}
              </RadioGroup>
            </div>

            <div className="flex items-start justify-between gap-4">
              <div className="flex-1 min-w-0">
                <Label
                  htmlFor="preferences-coming-soon-switch"
                  className="text-sm font-medium"
                >
                  Show coming-soon items
                </Label>
                <p className="mt-1 text-sm text-muted-foreground">
                  Surface tools and categories that aren&rsquo;t available yet,
                  so you can preview what&rsquo;s on the roadmap.
                </p>
              </div>
              <div className="shrink-0 pt-1">
                <Switch
                  id="preferences-coming-soon-switch"
                  checked={form.sidebar_show_coming_soon}
                  onCheckedChange={(checked) =>
                    patchForm({ sidebar_show_coming_soon: checked })
                  }
                  data-testid="preferences-coming-soon-switch"
                  aria-label={t('preferences.coming_soon_switch_aria', {
                    defaultValue: 'Show coming-soon items in the sidebar',
                  })}
                />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 flex items-center justify-end gap-2">
        {dirty && (
          <span
            className="text-xs text-muted-foreground mr-auto"
            aria-live="polite"
            data-testid="preferences-dirty-indicator"
          >
            You have unsaved changes.
          </span>
        )}
        <Button
          type="button"
          variant="outline"
          onClick={handleDiscard}
          disabled={!dirty || isSaving}
          data-testid="preferences-discard-button"
        >
          Discard
        </Button>
        <Button
          type="button"
          onClick={handleSave}
          disabled={!dirty || isSaving}
          data-testid="preferences-save-button"
        >
          {isSaving ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
              Saving&hellip;
            </>
          ) : (
            'Save changes'
          )}
        </Button>
      </div>

      <p className="mt-6 text-xs text-muted-foreground">
        Preferences are stored locally in this browser until your account is
        synced. Cross-device sync rolls out with the next release alongside the
        <code className="font-mono mx-1">/api/me</code> integration.
      </p>
    </div>
  );
}
