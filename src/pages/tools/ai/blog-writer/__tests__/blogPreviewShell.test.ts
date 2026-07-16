// Pure helpers behind BlogPreviewShell — token/mode resolution, read-time
// estimate, and hero-title split. No DOM, no context.
import { describe, it, expect } from 'vitest';

import {
  estimatePreviewReadStats,
  resolvePreviewShellStyle,
  splitHeroTitle,
} from '../blog-preview-shell';
import type { BlogPresentation } from '@/lib/schemas/blog';
import { getAllBlogThemes } from '@/lib/themes/blog-theme-registry';
import { BLOG_FONTS, blogFontFamilyStack } from '@/lib/themes/blog-font-registry';

const THEME = getAllBlogThemes()[0]!;
const FONT = BLOG_FONTS[0]!;

function presentation(over: Partial<BlogPresentation> = {}): BlogPresentation {
  return { themeId: null, layoutId: 'classic', mode: 'auto', ...over };
}

describe('resolvePreviewShellStyle', () => {
  it('paints a chosen theme with the DARK tokens when mode is dark', () => {
    const style = resolvePreviewShellStyle(presentation({ themeId: THEME.id, mode: 'dark' }), 'light');
    expect(style.effectiveMode).toBe('dark');
    expect(style.themed).toBe(true);
    expect(style.cssVars['--background']).toBe(THEME.dark.background);
    expect(style.cssVars['--foreground']).toBe(THEME.dark.foreground);
  });

  it('mode:auto follows the app mode (dark)', () => {
    const style = resolvePreviewShellStyle(presentation({ themeId: THEME.id, mode: 'auto' }), 'dark');
    expect(style.effectiveMode).toBe('dark');
    expect(style.cssVars['--background']).toBe(THEME.dark.background);
  });

  it('mode:auto follows the app mode (light)', () => {
    const style = resolvePreviewShellStyle(presentation({ themeId: THEME.id, mode: 'auto' }), 'light');
    expect(style.effectiveMode).toBe('light');
    expect(style.cssVars['--background']).toBe(THEME.light.background);
  });

  it('an explicit light mode wins over a dark app', () => {
    const style = resolvePreviewShellStyle(presentation({ themeId: THEME.id, mode: 'light' }), 'dark');
    expect(style.effectiveMode).toBe('light');
    expect(style.cssVars['--background']).toBe(THEME.light.background);
  });

  it('no theme → no token block (inherits the app tokens)', () => {
    const style = resolvePreviewShellStyle(presentation({ themeId: null }), 'light');
    expect(style.themed).toBe(false);
    expect(style.cssVars['--background']).toBeUndefined();
    expect(style.fontsHref).toBeNull();
  });

  it('an unknown theme id degrades to not-themed (never throws)', () => {
    const style = resolvePreviewShellStyle(presentation({ themeId: 'definitely-not-a-theme' }), 'light');
    expect(style.themed).toBe(false);
    expect(style.cssVars['--background']).toBeUndefined();
  });

  it('font overrides win over theme fonts and produce a css2 href', () => {
    const style = resolvePreviewShellStyle(
      presentation({ themeId: THEME.id, fonts: { heading: FONT.id, body: FONT.id } }),
      'light',
    );
    expect(style.cssVars['--font-serif']).toBe(blogFontFamilyStack(FONT.id));
    expect(style.cssVars['--font-sans']).toBe(blogFontFamilyStack(FONT.id));
    expect(style.fontsHref).toContain('https://fonts.googleapis.com/css2');
  });

  it('a body-only font override sets --font-sans even with no theme', () => {
    const style = resolvePreviewShellStyle(presentation({ fonts: { body: FONT.id } }), 'light');
    expect(style.themed).toBe(false);
    expect(style.cssVars['--font-sans']).toBe(blogFontFamilyStack(FONT.id));
    expect(style.fontsHref).toContain('css2');
  });
});

describe('estimatePreviewReadStats', () => {
  it('counts prose words, ignoring markdown scaffolding', () => {
    const stats = estimatePreviewReadStats('# Title\n\nHello world foo bar baz');
    expect(stats.words).toBe(6); // Title + 5 body words
    expect(stats.minutes).toBe(1);
  });

  it('does not count image syntax or link URLs as words', () => {
    const stats = estimatePreviewReadStats('![alt text here](https://x.test/a.png)\n\nSee [the docs](https://x.test/docs).');
    // "See the docs" = 3 words (image alt + URLs stripped; link label kept).
    expect(stats.words).toBe(3);
  });

  it('rounds reading time up and floors at one minute', () => {
    const many = Array.from({ length: 450 }, () => 'word').join(' ');
    expect(estimatePreviewReadStats(many).minutes).toBe(2);
    expect(estimatePreviewReadStats('').words).toBe(0);
    expect(estimatePreviewReadStats('').minutes).toBe(1);
  });
});

describe('splitHeroTitle', () => {
  it('splits a leading H1 into the title and the remaining body', () => {
    const { title, body } = splitHeroTitle('# My Great Post\n\nFirst paragraph.\n\nSecond.');
    expect(title).toBe('My Great Post');
    expect(body).toBe('First paragraph.\n\nSecond.');
  });

  it('tolerates leading whitespace before the H1', () => {
    expect(splitHeroTitle('\n\n#   Spaced Title  \n\nbody').title).toBe('Spaced Title');
  });

  it('returns a null title when there is no top-level H1', () => {
    const { title, body } = splitHeroTitle('No heading, just body copy.');
    expect(title).toBeNull();
    expect(body).toBe('No heading, just body copy.');
  });

  it('does not treat an H2 as the title', () => {
    const { title, body } = splitHeroTitle('## A Section\n\nbody');
    expect(title).toBeNull();
    expect(body).toBe('## A Section\n\nbody');
  });
});
