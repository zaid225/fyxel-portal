// Pure-resolver coverage for the /blog hub per-user accent (Track C §5).
// The hook shells (network + DOM) are integration-tested elsewhere; here we pin
// the feature-detection + token-mapping logic that decides warm-default vs
// user-theme tint.
import { describe, it, expect } from 'vitest';

import { getAllBlogThemes } from '@/lib/themes/blog-theme-registry';
import { readUserBlogThemeId, resolveUserBlogAccent } from '../useBlogHubPersonalization';

const KNOWN_THEME = getAllBlogThemes()[0];

describe('readUserBlogThemeId — feature-detects a blog theme id in the prefs bag', () => {
  it('returns null for absent / malformed preferences', () => {
    expect(readUserBlogThemeId(null)).toBeNull();
    expect(readUserBlogThemeId(undefined)).toBeNull();
    expect(readUserBlogThemeId('nope')).toBeNull();
    expect(readUserBlogThemeId({})).toBeNull();
    expect(readUserBlogThemeId({ blogThemeId: '' })).toBeNull();
    expect(readUserBlogThemeId({ blogThemeId: 42 })).toBeNull();
  });

  it('reads any of the supported candidate keys (trimmed)', () => {
    expect(readUserBlogThemeId({ blogThemeId: '  x  ' })).toBe('x');
    expect(readUserBlogThemeId({ blog_theme_id: 'y' })).toBe('y');
    expect(readUserBlogThemeId({ defaultBlogThemeId: 'z' })).toBe('z');
  });
});

describe('resolveUserBlogAccent — warm default vs user-theme tint', () => {
  it('returns null (→ warm palette default) when no valid theme is set', () => {
    expect(resolveUserBlogAccent(null, false)).toBeNull();
    expect(resolveUserBlogAccent({ blogThemeId: 'does-not-exist' }, false)).toBeNull();
  });

  it('maps a known theme to --blog-accent* var overrides (light)', () => {
    const out = resolveUserBlogAccent({ blogThemeId: KNOWN_THEME.id }, false);
    expect(out).not.toBeNull();
    expect(out?.theme.id).toBe(KNOWN_THEME.id);
    expect(out?.style['--blog-accent']).toBe(KNOWN_THEME.light.primary);
    expect(out?.style['--blog-accent-contrast']).toBe(KNOWN_THEME.light.primaryForeground);
    // "strong" role is derived so active/hover states darken.
    expect(out?.style['--blog-accent-strong']).toContain('color-mix');
  });

  it('uses the dark token set when the app is in dark mode', () => {
    const out = resolveUserBlogAccent({ blogThemeId: KNOWN_THEME.id }, true);
    expect(out?.style['--blog-accent']).toBe(KNOWN_THEME.dark.primary);
  });
});
