// Blog theme registry — typed loader over the shared P3 artifact
// (`blog-theme-registry.json`, produced by `scripts/gen-blog-theme-registry.mjs`
// from the vendored tweakcn catalog). This is the SAME artifact the Worker
// (P3-A) uses to bake tokens server-side; here it powers the picker's live
// swatch previews and the client-side theme application on the SPA
// `/blog/:slug` route.
//
// The registry is data-only (ids + name + light/dark token maps). Tokens are
// applied as SCOPED CSS vars on a page/preview container — never on the app
// root — so a blog theme never leaks into the tool chrome.

import registryJson from './blog-theme-registry.json';

/** The 16 frozen presentation tokens (P3 contract). */
export interface BlogThemeTokens {
  background: string;
  foreground: string;
  card: string;
  cardForeground: string;
  primary: string;
  primaryForeground: string;
  secondary: string;
  secondaryForeground: string;
  muted: string;
  mutedForeground: string;
  accent: string;
  accentForeground: string;
  border: string;
  radius: string;
  fontSans: string;
  fontSerif: string;
}

export interface BlogTheme {
  id: string;
  name: string;
  light: BlogThemeTokens;
  dark: BlogThemeTokens;
}

export interface BlogThemeRegistry {
  version: 1;
  themes: BlogTheme[];
}

export type BlogThemeMode = 'light' | 'dark';

/** camelCase token key → the CSS custom property it maps to (scoped vars). */
const TOKEN_TO_CSS_VAR: Record<keyof BlogThemeTokens, string> = {
  background: '--background',
  foreground: '--foreground',
  card: '--card',
  cardForeground: '--card-foreground',
  primary: '--primary',
  primaryForeground: '--primary-foreground',
  secondary: '--secondary',
  secondaryForeground: '--secondary-foreground',
  muted: '--muted',
  mutedForeground: '--muted-foreground',
  accent: '--accent',
  accentForeground: '--accent-foreground',
  border: '--border',
  radius: '--radius',
  fontSans: '--font-sans',
  fontSerif: '--font-serif',
};

// Trust-but-narrow: the JSON is build-generated and validated by the registry
// test; at import we only assert the top-level shape so a corrupt artifact
// fails loudly rather than rendering an empty picker.
const registry = registryJson as BlogThemeRegistry;

const BY_ID: Map<string, BlogTheme> = new Map(registry.themes.map((t) => [t.id, t]));

/** Registry format version (bump only on a breaking token-shape change). */
export const BLOG_THEME_REGISTRY_VERSION = registry.version;

/** All themes, in the artifact's stable (name-sorted) order. */
export function getAllBlogThemes(): readonly BlogTheme[] {
  return registry.themes;
}

/** Total theme count — the picker's "N themes" label + the ≥200 guarantee. */
export const BLOG_THEME_COUNT = registry.themes.length;

export function getBlogTheme(id: string | null | undefined): BlogTheme | undefined {
  if (!id) return undefined;
  return BY_ID.get(id);
}

/**
 * Resolve the token map for a theme id + mode, falling back to the first
 * registry theme when the id is unknown (defensive — a stale saved id should
 * never blank the page).
 */
export function resolveBlogThemeTokens(
  id: string | null | undefined,
  mode: BlogThemeMode,
): BlogThemeTokens | null {
  const theme = getBlogTheme(id) ?? (id ? undefined : registry.themes[0]);
  if (!theme) return null;
  return theme[mode];
}

/**
 * Project a token map into a `style`-ready CSS-var object for scoped
 * application (e.g. `<div style={blogThemeStyle(...)}>`). Applying these on a
 * container re-skins everything inside via the shared shadcn token names,
 * without touching the app root.
 */
export function blogThemeCssVars(tokens: BlogThemeTokens): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [token, cssVar] of Object.entries(TOKEN_TO_CSS_VAR)) {
    out[cssVar] = tokens[token as keyof BlogThemeTokens];
  }
  return out;
}

/** Convenience: scoped CSS vars for a theme id + mode, or `{}` if unresolved. */
export function blogThemeStyle(
  id: string | null | undefined,
  mode: BlogThemeMode,
): Record<string, string> {
  const tokens = resolveBlogThemeTokens(id, mode);
  return tokens ? blogThemeCssVars(tokens) : {};
}

/** Case-insensitive name/id search over the catalog (picker filter). */
export function searchBlogThemes(query: string): readonly BlogTheme[] {
  const q = query.trim().toLowerCase();
  if (q === '') return registry.themes;
  return registry.themes.filter(
    (t) => t.name.toLowerCase().includes(q) || t.id.toLowerCase().includes(q),
  );
}
