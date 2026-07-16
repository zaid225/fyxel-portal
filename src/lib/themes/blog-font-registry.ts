// Blog font registry — typed access over the frozen 39-font catalog shared
// byte-identically with the Worker (blog-font-registry.json). The portal uses
// it to power the AppearancePanel typography pickers (list + per-option preview)
// and to build the lazy css2 preview stylesheet. The Worker owns the
// authoritative `fontsHref` + baked font-family CSS at publish; the portal
// never writes font CSS into the reader.

import registry from './blog-font-registry.json';

export type BlogFontCategory = 'sans-serif' | 'serif';

export interface BlogFont {
  id: string;
  family: string;
  category: BlogFontCategory;
  weights: number[];
}

interface BlogFontRegistry {
  version: number;
  fonts: BlogFont[];
}

const REGISTRY = registry as BlogFontRegistry;

/** All fonts in registry (display) order. */
export const BLOG_FONTS: readonly BlogFont[] = REGISTRY.fonts;

const FONT_BY_ID: Map<string, BlogFont> = new Map(BLOG_FONTS.map((f) => [f.id, f]));

/** Fonts grouped by category (sans-serif first), preserving registry order. */
export const BLOG_FONTS_BY_CATEGORY: { category: BlogFontCategory; fonts: BlogFont[] }[] = [
  { category: 'sans-serif', fonts: BLOG_FONTS.filter((f) => f.category === 'sans-serif') },
  { category: 'serif', fonts: BLOG_FONTS.filter((f) => f.category === 'serif') },
];

export function getBlogFont(id: string | null | undefined): BlogFont | undefined {
  if (!id) return undefined;
  return FONT_BY_ID.get(id);
}

export function isKnownBlogFont(id: string | null | undefined): boolean {
  return !!id && FONT_BY_ID.has(id);
}

/**
 * A CSS `font-family` stack for previewing an option in its own face. Falls
 * back to the font's category generic so the preview still reads correctly
 * before the webfont finishes loading.
 */
export function blogFontFamilyStack(id: string | null | undefined): string | undefined {
  const font = getBlogFont(id);
  if (!font) return undefined;
  return `'${font.family}', ${font.category}`;
}

/**
 * Build a single Google Fonts css2 URL for the given font ids (deduped). Used
 * to lazily preview options in their own face — one request for all visible
 * options, only fired when the picker is opened (never on mount). Weight 400
 * keeps the preview payload small; the published post loads the full weights
 * via the Worker-resolved `fontsHref`. Returns null when nothing to load.
 */
export function blogFontsPreviewHref(ids: readonly string[]): string | null {
  const families: string[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    const font = getBlogFont(id);
    if (!font || seen.has(font.id)) continue;
    seen.add(font.id);
    families.push(`family=${encodeURIComponent(font.family).replace(/%20/g, '+')}:wght@400`);
  }
  if (families.length === 0) return null;
  return `https://fonts.googleapis.com/css2?${families.join('&')}&display=swap`;
}
