// AppearancePanel (P3-B) — the theme + layout + reader-mode picker surface for
// the blog writer. Reads/writes `presentation` on the shared BlogWriterContext
// (autosaved + sent on PATCH by useBlogDraftPersistence; the Worker bakes the
// authoritative token snapshot at publish).
//
// Gating: pro layouts unlock for super-admins and any paid plan (usePlan /
// usePermissions feature-detection of `/api/me`). Locked layouts stay visible
// but non-selectable with an upgrade tooltip — the server re-checks at publish.
//
// Rendered on the draft/audit/custom steps alongside PublishPanel.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Palette } from 'lucide-react';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { usePlan } from '@/hooks/usePlan';
import { usePermissions } from '@/hooks/usePermissions';
import type { BlogPresentationMode } from '@/lib/schemas/blog';
import { getBlogTheme, type BlogThemeMode } from '@/lib/themes/blog-theme-registry';
import { useBlogWriter } from './BlogWriterContext';
import { ThemePicker } from './ThemePicker';
import { LayoutPicker } from './LayoutPicker';
import { TypographyPicker } from './TypographyPicker';

const READER_MODES: BlogPresentationMode[] = ['auto', 'light', 'dark'];

export function AppearancePanel() {
  const { t } = useTranslation('tools');
  const { state, dispatch } = useBlogWriter();
  const { planKey, isLoaded } = usePlan();
  const { isSuperAdmin } = usePermissions();
  const { presentation } = state;

  // Pro unlocks for super-admins or any resolved paid plan. While the plan is
  // still loading we keep pro LOCKED (safer than briefly showing it unlocked).
  const isProUnlocked = isSuperAdmin || (isLoaded && planKey !== 'free');

  // Swatch preview mode — seeds from the reader mode (auto → light) but the user
  // can flip it to preview the theme's dark variant without changing publish.
  const [previewMode, setPreviewMode] = useState<BlogThemeMode>(
    presentation.mode === 'dark' ? 'dark' : 'light',
  );

  const selectedTheme = getBlogTheme(presentation.themeId);

  return (
    <Card data-testid="blog-appearance-panel" className="overflow-hidden">
      <div aria-hidden="true" className="h-1 w-full bg-gradient-to-r from-primary via-primary/40 to-transparent" />
      <CardHeader>
        <CardTitle className="flex items-center gap-2.5 text-lg">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary ring-1 ring-inset ring-primary/20">
            <Palette className="h-4 w-4" aria-hidden="true" />
          </span>
          {t('blog_writer.appearance_heading', { defaultValue: 'Appearance' })}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        <p className="text-sm text-muted-foreground">
          {t('blog_writer.appearance_description', {
            defaultValue: 'Choose how your published post looks. This changes only the post page, not the app.',
          })}
        </p>

        {/* Layout */}
        <section className="space-y-2">
          <Label>{t('blog_writer.layout_label', { defaultValue: 'Layout' })}</Label>
          <LayoutPicker
            value={presentation.layoutId}
            isProUnlocked={isProUnlocked}
            onChange={(layoutId) => dispatch({ type: 'SET_PRESENTATION', presentation: { layoutId } })}
          />
        </section>

        {/* Theme */}
        <section className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label>
              {t('blog_writer.theme_label', { defaultValue: 'Theme' })}
              {selectedTheme ? (
                <span className="ml-2 text-xs font-normal text-muted-foreground" data-testid="blog-theme-selected-name">
                  {selectedTheme.name}
                </span>
              ) : null}
            </Label>
            <Tabs value={previewMode} onValueChange={(v) => setPreviewMode(v as BlogThemeMode)}>
              <TabsList className="h-7">
                <TabsTrigger value="light" className="h-5 px-2 text-xs" data-testid="blog-theme-preview-light">
                  {t('blog_writer.theme_preview_light', { defaultValue: 'Light' })}
                </TabsTrigger>
                <TabsTrigger value="dark" className="h-5 px-2 text-xs" data-testid="blog-theme-preview-dark">
                  {t('blog_writer.theme_preview_dark', { defaultValue: 'Dark' })}
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
          <ThemePicker
            value={presentation.themeId}
            mode={previewMode}
            onChange={(themeId) => dispatch({ type: 'SET_PRESENTATION', presentation: { themeId } })}
          />
        </section>

        {/* Typography — Google Fonts override (free). Lazy-loads preview fonts. */}
        <TypographyPicker />

        {/* Reader color mode */}
        <section className="space-y-2">
          <Label htmlFor="blog-reader-mode">
            {t('blog_writer.reader_mode_label', { defaultValue: 'Reader color mode' })}
          </Label>
          <Select
            value={presentation.mode}
            onValueChange={(v) =>
              dispatch({ type: 'SET_PRESENTATION', presentation: { mode: v as BlogPresentationMode } })
            }
          >
            <SelectTrigger id="blog-reader-mode" className="w-full sm:w-56" data-testid="blog-reader-mode">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {READER_MODES.map((m) => (
                <SelectItem key={m} value={m}>
                  {m === 'auto'
                    ? t('blog_writer.reader_mode_auto', { defaultValue: 'Match reader’s system' })
                    : m === 'light'
                      ? t('blog_writer.reader_mode_light', { defaultValue: 'Always light' })
                      : t('blog_writer.reader_mode_dark', { defaultValue: 'Always dark' })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            {t('blog_writer.reader_mode_hint', {
              defaultValue: 'Auto follows each reader’s device setting. Light or dark forces one look for everyone.',
            })}
          </p>
        </section>
      </CardContent>
    </Card>
  );
}
