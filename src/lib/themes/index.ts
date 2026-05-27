// Public surface for the theme catalog.
//
// Merges the hand-curated tweakcn catalog (`tweakcn-themes.ts`, 43 themes
// lifted from sketch-portal) with the generator-produced catalog
// (`tweakcn-themes.generated.ts`, populated by `pnpm themes:sync`).
//
// Curated entries WIN on id collision. That way:
//   - You can hand-edit a theme in `tweakcn-themes.ts` and resync the
//     generator without losing your edits.
//   - You can add new themes by appending ids to `scripts/theme-ids.txt`
//     and running `pnpm themes:sync` — they show up here automatically.
//
// Consumers (`themeStore`, `ThemeSwitcher`) should import from this file,
// not from the raw catalogs.

import {
  TWEAKCN_THEMES,
  SUBJECT_THEME_MAP,
  applyTheme,
  getThemesByCategory,
  type Theme,
  type ThemeColors,
} from './tweakcn-themes';
import { GENERATED_TWEAKCN_THEMES } from './tweakcn-themes.generated';

/** Combined catalog: generated themes first, curated themes override on id collision. */
export const ALL_THEMES: Record<string, Theme> = {
  ...GENERATED_TWEAKCN_THEMES,
  ...TWEAKCN_THEMES,
};

export function getTheme(themeId: string): Theme | undefined {
  return ALL_THEMES[themeId];
}

export function getAllThemes(): Theme[] {
  return Object.values(ALL_THEMES);
}

// Re-export the bits consumers may also want.
export { applyTheme, getThemesByCategory, SUBJECT_THEME_MAP };
export type { Theme, ThemeColors };
