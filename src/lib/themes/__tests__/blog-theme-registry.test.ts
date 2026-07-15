// blog-theme-registry (P3-B) — validates the shared theme artifact + loader.
// The registry is the SAME JSON the Worker (P3-A) bakes from, so a schema/count
// regression here would silently desync the two repos.
import { describe, it, expect } from 'vitest';
import { z } from 'zod';

import registryJson from '../blog-theme-registry.json';
import {
  BLOG_THEME_COUNT,
  BLOG_THEME_REGISTRY_VERSION,
  blogThemeCssVars,
  blogThemeStyle,
  getAllBlogThemes,
  getBlogTheme,
  resolveBlogThemeTokens,
  searchBlogThemes,
} from '../blog-theme-registry';

// The frozen 16-token contract — every entry must carry all of them, non-empty,
// in BOTH light and dark.
const TOKEN_KEYS = [
  'background',
  'foreground',
  'card',
  'cardForeground',
  'primary',
  'primaryForeground',
  'secondary',
  'secondaryForeground',
  'muted',
  'mutedForeground',
  'accent',
  'accentForeground',
  'border',
  'radius',
  'fontSans',
  'fontSerif',
] as const;

const tokensSchema = z.object(
  Object.fromEntries(TOKEN_KEYS.map((k) => [k, z.string().min(1)])) as Record<
    (typeof TOKEN_KEYS)[number],
    z.ZodString
  >,
);

const registrySchema = z.object({
  version: z.literal(1),
  themes: z
    .array(
      z.object({
        id: z.string().min(1),
        name: z.string().min(1),
        light: tokensSchema.strict(),
        dark: tokensSchema.strict(),
      }),
    )
    .min(200),
});

describe('blog theme registry — artifact', () => {
  it('matches the frozen schema (version, ids, 16 tokens × light/dark)', () => {
    const parsed = registrySchema.safeParse(registryJson);
    expect(parsed.success, parsed.success ? '' : JSON.stringify(parsed.error?.issues?.slice(0, 4))).toBe(
      true,
    );
  });

  it('ships at least 200 themes (the P3 target)', () => {
    expect(BLOG_THEME_COUNT).toBeGreaterThanOrEqual(200);
    expect(getAllBlogThemes().length).toBe(BLOG_THEME_COUNT);
    expect(BLOG_THEME_REGISTRY_VERSION).toBe(1);
  });

  it('has unique theme ids', () => {
    const ids = getAllBlogThemes().map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('blog theme registry — loader helpers', () => {
  it('getBlogTheme resolves a known id and returns undefined otherwise', () => {
    const first = getAllBlogThemes()[0]!;
    expect(getBlogTheme(first.id)?.id).toBe(first.id);
    expect(getBlogTheme('does-not-exist')).toBeUndefined();
    expect(getBlogTheme(null)).toBeUndefined();
  });

  it('blogThemeCssVars maps every token to its CSS custom property', () => {
    const first = getAllBlogThemes()[0]!;
    const vars = blogThemeCssVars(first.light);
    expect(vars['--background']).toBe(first.light.background);
    expect(vars['--card-foreground']).toBe(first.light.cardForeground);
    expect(vars['--primary-foreground']).toBe(first.light.primaryForeground);
    expect(vars['--font-sans']).toBe(first.light.fontSans);
    expect(vars['--radius']).toBe(first.light.radius);
    // 16 tokens → 16 CSS vars, no leakage.
    expect(Object.keys(vars)).toHaveLength(TOKEN_KEYS.length);
  });

  it('resolveBlogThemeTokens: known id → mode map, unknown → null, null → default', () => {
    const first = getAllBlogThemes()[0]!;
    expect(resolveBlogThemeTokens(first.id, 'dark')).toEqual(first.dark);
    expect(resolveBlogThemeTokens('nope', 'light')).toBeNull();
    // null id falls back to the first theme (defensive default).
    expect(resolveBlogThemeTokens(null, 'light')).toEqual(first.light);
  });

  it('blogThemeStyle returns {} for an unknown id (no accidental theming)', () => {
    expect(blogThemeStyle('unknown-id', 'light')).toEqual({});
  });

  it('searchBlogThemes filters by name/id, empty query returns all', () => {
    expect(searchBlogThemes('').length).toBe(BLOG_THEME_COUNT);
    const first = getAllBlogThemes()[0]!;
    const hits = searchBlogThemes(first.name);
    expect(hits.some((t) => t.id === first.id)).toBe(true);
    expect(searchBlogThemes('zzzz-no-such-theme-zzzz')).toHaveLength(0);
  });
});
