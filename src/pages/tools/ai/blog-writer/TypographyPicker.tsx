// TypographyPicker (fonts override, FREE feature) — two font pickers (Heading,
// Body) inside the AppearancePanel. Each option is previewed IN ITS OWN FONT and
// the preview webfonts load LAZILY: a single css2 <link> for all catalog fonts
// (weight 400) is injected only once the author opens a picker — never on mount,
// so the 39 fonts never cost the initial render.
//
// Selection dispatches SET_PRESENTATION { fonts: {...} } into the shared writer
// context and rides autosave via buildPatchBody (which omits fonts when unset).
// The reader loads the published fonts from the Worker-resolved `fontsHref`.

import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Type } from 'lucide-react';

import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  BLOG_FONTS,
  BLOG_FONTS_BY_CATEGORY,
  blogFontFamilyStack,
  blogFontsPreviewHref,
} from '@/lib/themes/blog-font-registry';
import { useBlogWriter } from './BlogWriterContext';

// Radix Select forbids empty-string item values — sentinel for "theme default".
const DEFAULT_FONT = '__default__';

/** Inject a one-shot css2 <link> for all catalog fonts (weight 400) once. */
function usePreviewFonts(active: boolean) {
  const injectedRef = useRef(false);
  useEffect(() => {
    if (!active || injectedRef.current) return;
    injectedRef.current = true;
    const href = blogFontsPreviewHref(BLOG_FONTS.map((f) => f.id));
    if (!href || typeof document === 'undefined') return;
    if (document.querySelector(`link[data-blog-font-preview]`)) return;
    // Preconnect first so the stylesheet + font files resolve fast.
    for (const [rel, url, cross] of [
      ['preconnect', 'https://fonts.googleapis.com', false],
      ['preconnect', 'https://fonts.gstatic.com', true],
    ] as const) {
      const link = document.createElement('link');
      link.rel = rel;
      link.href = url;
      if (cross) link.crossOrigin = 'anonymous';
      link.setAttribute('data-blog-font-preview', '');
      document.head.appendChild(link);
    }
    const sheet = document.createElement('link');
    sheet.rel = 'stylesheet';
    sheet.href = href;
    sheet.setAttribute('data-blog-font-preview', '');
    document.head.appendChild(sheet);
  }, [active]);
}

interface FontSelectProps {
  id: string;
  label: string;
  value: string | undefined;
  onChange: (fontId: string | undefined) => void;
  onOpen: () => void;
  /** Preview text rendered in the currently-selected face. */
  previewText: string;
}

function FontSelect({ id, label, value, onChange, onOpen, previewText }: FontSelectProps) {
  const { t } = useTranslation('tools');
  const stack = blogFontFamilyStack(value);
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select
        value={value ?? DEFAULT_FONT}
        onValueChange={(v) => onChange(v === DEFAULT_FONT ? undefined : v)}
        onOpenChange={(open) => open && onOpen()}
      >
        <SelectTrigger id={id} data-testid={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent className="max-h-72">
          <SelectItem value={DEFAULT_FONT}>
            {t('blog_writer.font_theme_default', { defaultValue: 'Theme default' })}
          </SelectItem>
          {BLOG_FONTS_BY_CATEGORY.map((group) => (
            <SelectGroup key={group.category}>
              <SelectLabel>
                {group.category === 'serif'
                  ? t('blog_writer.font_group_serif', { defaultValue: 'Serif' })
                  : t('blog_writer.font_group_sans', { defaultValue: 'Sans-serif' })}
              </SelectLabel>
              {group.fonts.map((font) => (
                <SelectItem
                  key={font.id}
                  value={font.id}
                  style={{ fontFamily: `'${font.family}', ${font.category}` }}
                >
                  {font.family}
                </SelectItem>
              ))}
            </SelectGroup>
          ))}
        </SelectContent>
      </Select>
      {stack ? (
        <p
          className="truncate rounded-md border bg-muted/30 px-3 py-2 text-sm"
          style={{ fontFamily: stack }}
          data-testid={`${id}-preview`}
        >
          {previewText}
        </p>
      ) : null}
    </div>
  );
}

export function TypographyPicker() {
  const { t } = useTranslation('tools');
  const { state, dispatch } = useBlogWriter();
  const fonts = state.presentation.fonts;
  const [opened, setOpened] = useState(false);
  usePreviewFonts(opened);

  const setFont = (slot: 'heading' | 'body', fontId: string | undefined) => {
    dispatch({ type: 'SET_PRESENTATION', presentation: { fonts: { [slot]: fontId } } });
  };

  const headingStack = blogFontFamilyStack(fonts?.heading);
  const bodyStack = blogFontFamilyStack(fonts?.body);
  const previewTitle = t('blog_writer.font_preview_title', { defaultValue: 'The quick brown fox' });
  const previewBody = t('blog_writer.font_preview_body', {
    defaultValue: 'Jumps over the lazy dog — a live preview of your reading experience.',
  });

  return (
    <section className="space-y-3" data-testid="blog-typography">
      <div className="flex items-center gap-2">
        <Type className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
        <Label className="text-sm font-semibold">
          {t('blog_writer.typography_label', { defaultValue: 'Typography' })}
        </Label>
      </div>
      <p className="text-xs text-muted-foreground">
        {t('blog_writer.typography_hint', {
          defaultValue: 'Override the fonts your published post uses. Leave on “Theme default” to follow the theme.',
        })}
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <FontSelect
          id="blog-font-heading"
          label={t('blog_writer.font_heading_label', { defaultValue: 'Heading font' })}
          value={fonts?.heading}
          onChange={(v) => setFont('heading', v)}
          onOpen={() => setOpened(true)}
          previewText={previewTitle}
        />
        <FontSelect
          id="blog-font-body"
          label={t('blog_writer.font_body_label', { defaultValue: 'Body font' })}
          value={fonts?.body}
          onChange={(v) => setFont('body', v)}
          onOpen={() => setOpened(true)}
          previewText={previewBody}
        />
      </div>
      {/* Live combined preview — heading + body in their chosen faces. */}
      {headingStack || bodyStack ? (
        <div className="rounded-lg border bg-card p-4" data-testid="blog-typography-preview">
          <p className="text-lg font-semibold" style={headingStack ? { fontFamily: headingStack } : undefined}>
            {previewTitle}
          </p>
          <p
            className="mt-1 text-sm text-muted-foreground"
            style={bodyStack ? { fontFamily: bodyStack } : undefined}
          >
            {previewBody}
          </p>
        </div>
      ) : null}
    </section>
  );
}
