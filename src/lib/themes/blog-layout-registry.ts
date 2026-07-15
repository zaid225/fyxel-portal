// Blog layout registry — the frozen 12 layout templates (P3 contract).
//
// IDs are the SINGLE source of truth shared with the Worker (P3-A), which owns
// the canonical HTML render function per id. The portal only needs: the id,
// the free/pro tier (for the picker's lock badges + gating), and a small set of
// presentation hints the SPA `/blog/:slug` route uses to APPROXIMATE the
// Worker's rendering client-side (measure width, hero treatment, body type).
//
// Names/descriptions are i18n keys resolved by the picker via
// `t('blog_writer.<key>')` — never hardcoded copy here.

export type BlogLayoutTier = 'free' | 'pro';

/** Reading-measure width bucket used by the SPA approximation. */
export type BlogLayoutMeasure = 'narrow' | 'default' | 'wide' | 'full';

/** Body typography family the layout leans on. */
export type BlogLayoutBodyFont = 'sans' | 'serif' | 'mono';

/** Hero treatment the SPA approximates for the layout. */
export type BlogLayoutHero = 'standard' | 'full-bleed' | 'minimal' | 'split' | 'none';

export interface BlogLayout {
  id: string;
  tier: BlogLayoutTier;
  /** i18n key suffix under `blog_writer.layout_*` for the label. */
  nameKey: string;
  defaultName: string;
  /** i18n key suffix for the one-line description. */
  descKey: string;
  defaultDesc: string;
  /** SPA approximation hints (the Worker render is canonical). */
  measure: BlogLayoutMeasure;
  bodyFont: BlogLayoutBodyFont;
  hero: BlogLayoutHero;
}

/**
 * The frozen 12. Free = 3 (classic, minimal, editorial); Pro = 9. Order is the
 * picker's display order (free first).
 */
export const BLOG_LAYOUTS: readonly BlogLayout[] = [
  {
    id: 'classic',
    tier: 'free',
    nameKey: 'layout_classic_name',
    defaultName: 'Classic',
    descKey: 'layout_classic_desc',
    defaultDesc: 'Balanced editorial column — the default reading experience.',
    measure: 'default',
    bodyFont: 'sans',
    hero: 'standard',
  },
  {
    id: 'minimal',
    tier: 'free',
    nameKey: 'layout_minimal_name',
    defaultName: 'Minimal',
    descKey: 'layout_minimal_desc',
    defaultDesc: 'Type-only, no hero image — pure focus on the words.',
    measure: 'narrow',
    bodyFont: 'sans',
    hero: 'none',
  },
  {
    id: 'editorial',
    tier: 'free',
    nameKey: 'layout_editorial_name',
    defaultName: 'Editorial',
    descKey: 'layout_editorial_desc',
    defaultDesc: 'Large serif headings with a generous lead paragraph.',
    measure: 'default',
    bodyFont: 'serif',
    hero: 'standard',
  },
  {
    id: 'magazine',
    tier: 'pro',
    nameKey: 'layout_magazine_name',
    defaultName: 'Magazine',
    descKey: 'layout_magazine_desc',
    defaultDesc: 'Full-bleed hero, drop caps, and pull-quotes.',
    measure: 'wide',
    bodyFont: 'serif',
    hero: 'full-bleed',
  },
  {
    id: 'split',
    tier: 'pro',
    nameKey: 'layout_split_name',
    defaultName: 'Split',
    descKey: 'layout_split_desc',
    defaultDesc: 'Side-by-side title and hero, then a focused column.',
    measure: 'default',
    bodyFont: 'sans',
    hero: 'split',
  },
  {
    id: 'feature',
    tier: 'pro',
    nameKey: 'layout_feature_name',
    defaultName: 'Feature',
    descKey: 'layout_feature_desc',
    defaultDesc: 'Benefit-led hero with repeated calls to action.',
    measure: 'default',
    bodyFont: 'sans',
    hero: 'full-bleed',
  },
  {
    id: 'longform',
    tier: 'pro',
    nameKey: 'layout_longform_name',
    defaultName: 'Long-form',
    descKey: 'layout_longform_desc',
    defaultDesc: 'Sticky contents rail with per-section read times.',
    measure: 'wide',
    bodyFont: 'serif',
    hero: 'standard',
  },
  {
    id: 'gallery',
    tier: 'pro',
    nameKey: 'layout_gallery_name',
    defaultName: 'Gallery',
    descKey: 'layout_gallery_desc',
    defaultDesc: 'Image-forward, edge-to-edge figures for photo essays.',
    measure: 'full',
    bodyFont: 'sans',
    hero: 'full-bleed',
  },
  {
    id: 'brutalist',
    tier: 'pro',
    nameKey: 'layout_brutalist_name',
    defaultName: 'Brutalist',
    descKey: 'layout_brutalist_desc',
    defaultDesc: 'Hard borders, high contrast, oversized headings.',
    measure: 'default',
    bodyFont: 'sans',
    hero: 'minimal',
  },
  {
    id: 'terminal',
    tier: 'pro',
    nameKey: 'layout_terminal_name',
    defaultName: 'Terminal',
    descKey: 'layout_terminal_desc',
    defaultDesc: 'Monospace accents with copy-code buttons for technical posts.',
    measure: 'default',
    bodyFont: 'mono',
    hero: 'minimal',
  },
  {
    id: 'zine',
    tier: 'pro',
    nameKey: 'layout_zine_name',
    defaultName: 'Zine',
    descKey: 'layout_zine_desc',
    defaultDesc: 'Playful, asymmetric composition with bold accents.',
    measure: 'wide',
    bodyFont: 'sans',
    hero: 'split',
  },
  {
    id: 'serif',
    tier: 'pro',
    nameKey: 'layout_serif_name',
    defaultName: 'Serif',
    descKey: 'layout_serif_desc',
    defaultDesc: 'Book-like serif throughout with numbered sections.',
    measure: 'narrow',
    bodyFont: 'serif',
    hero: 'minimal',
  },
];

/** The default layout id (free) applied until the user picks another. */
export const DEFAULT_BLOG_LAYOUT_ID = 'classic';

const LAYOUT_BY_ID: Map<string, BlogLayout> = new Map(BLOG_LAYOUTS.map((l) => [l.id, l]));

export function getBlogLayout(id: string | null | undefined): BlogLayout | undefined {
  if (!id) return undefined;
  return LAYOUT_BY_ID.get(id);
}

/** Whether a layout id requires a paid plan. Unknown ids are treated as free. */
export function isProLayout(id: string | null | undefined): boolean {
  return getBlogLayout(id)?.tier === 'pro';
}

/** Valid, known layout id (for reducer/patch guards). */
export function isKnownBlogLayout(id: string | null | undefined): boolean {
  return !!id && LAYOUT_BY_ID.has(id);
}
