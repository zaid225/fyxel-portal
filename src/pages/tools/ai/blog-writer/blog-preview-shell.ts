// Pure helpers behind the themed reader-parity preview (BlogPreviewShell).
//
// Kept framework-free so the token math, read-time estimate, and hero-title
// split are unit-testable without a DOM or the writer context. The component
// (BlogPreviewShell.tsx) is a thin wrapper over these.

import {
  blogThemeCssVars,
  resolveBlogThemeTokens,
  type BlogThemeMode,
} from '@/lib/themes/blog-theme-registry';
import { blogFontFamilyStack, blogFontsPreviewHref } from '@/lib/themes/blog-font-registry';
import type { BlogPresentation } from '@/lib/schemas/blog';

/** Resolved styling for the scoped preview surface. */
export interface PreviewShellStyle {
  /** Effective reader color mode (auto resolved against the app mode). */
  effectiveMode: BlogThemeMode;
  /** True when a blog theme is applied (paints the surface); false → inherits app. */
  themed: boolean;
  /**
   * Scoped CSS custom properties to apply on the `[data-blog-preview-scope]`
   * container. Includes the theme token block (when a theme is chosen) plus any
   * heading/body font-family overrides. Never applied to the app root.
   */
  cssVars: Record<string, string>;
  /** css2 stylesheet URL for the chosen font override(s), or null. */
  fontsHref: string | null;
}

/**
 * Resolve the scoped theme + font styling for the preview surface.
 *
 * - `mode: 'auto'` follows the app's current resolved mode (`appMode`); an
 *   explicit `light`/`dark` forces that look (mirrors the published reader).
 * - A chosen `themeId` paints the surface with that theme's tokens for the
 *   effective mode (so a dark theme previews dark inside a light app). No theme
 *   → no token block (the surface inherits the app's tokens, matching a post
 *   published without a theme).
 * - Font overrides win over the theme's fontSans/fontSerif by overriding the
 *   `--font-sans` (body) / `--font-serif` (heading) vars the shell reads.
 */
export function resolvePreviewShellStyle(
  presentation: BlogPresentation,
  appMode: BlogThemeMode,
): PreviewShellStyle {
  const effectiveMode: BlogThemeMode =
    presentation.mode === 'dark' ? 'dark' : presentation.mode === 'light' ? 'light' : appMode;

  // Unknown/absent theme id → null tokens → inherit the app's tokens (matches a
  // post published with no theme). A known id paints the surface.
  const tokens = presentation.themeId
    ? resolveBlogThemeTokens(presentation.themeId, effectiveMode)
    : null;
  const themed = tokens !== null;
  const cssVars: Record<string, string> = tokens ? { ...blogThemeCssVars(tokens) } : {};

  const headingStack = blogFontFamilyStack(presentation.fonts?.heading);
  const bodyStack = blogFontFamilyStack(presentation.fonts?.body);
  if (headingStack) cssVars['--font-serif'] = headingStack;
  if (bodyStack) cssVars['--font-sans'] = bodyStack;

  const fontsHref = blogFontsPreviewHref(
    [presentation.fonts?.heading, presentation.fonts?.body].filter(
      (id): id is string => Boolean(id),
    ),
  );

  return { effectiveMode, themed, cssVars, fontsHref };
}

/** Words-per-minute the published reader uses (BlogPublicPage.estimateReadMinutes). */
const WORDS_PER_MINUTE = 225;

export interface PreviewReadStats {
  words: number;
  minutes: number;
}

/**
 * Word count + reading time from the assembled draft markdown. Strips the
 * lightest markdown scaffolding (image syntax, link URLs, heading/list/emphasis
 * marks) so decoration isn't counted as prose, then splits on whitespace. Read
 * time is always at least one minute (parity with the reader).
 */
export function estimatePreviewReadStats(markdown: string): PreviewReadStats {
  const text = markdown
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ') // images → nothing
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1') // links → their label
    .replace(/[#>*_`~-]/g, ' ') // heading/list/emphasis/code marks
    .replace(/\s+/g, ' ')
    .trim();
  const words = text === '' ? 0 : text.split(' ').length;
  return { words, minutes: Math.max(1, Math.ceil(words / WORDS_PER_MINUTE)) };
}

export interface HeroSplit {
  /** The leading `# Title`, or null when the markdown has no top-level H1. */
  title: string | null;
  /** The markdown body with the leading H1 removed (rendered under the hero). */
  body: string;
}

/**
 * Split the leading `# Title` off the assembled markdown so the shell can render
 * it as a hero (the published reader shows the title above the body, never
 * inside it). Only an ATX `# ` heading on the first non-blank line is treated as
 * the title; anything else leaves the body untouched with a null title.
 */
export function splitHeroTitle(markdown: string): HeroSplit {
  const match = markdown.match(/^\s*#[ \t]+(.+?)[ \t]*(?:\r?\n|$)/);
  if (!match) return { title: null, body: markdown };
  const title = (match[1] ?? '').trim();
  if (title === '') return { title: null, body: markdown };
  const body = markdown.slice(match[0].length).replace(/^\s*\n/, '');
  return { title, body };
}
