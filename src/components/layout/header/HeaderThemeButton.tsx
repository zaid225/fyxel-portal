// HeaderThemeButton — thin Header-chrome wrapper around <ThemeSwitcher>.
// Created by T-HDR-01 (PRD-14 §13) as a stable composition slot; the wrapper
// exists today purely so subsequent T-HDR tasks (e.g. T-HDR-05 inline group
// in the profile dropdown) have a single import surface to swap. Behaviour
// is unchanged from the inline <ThemeSwitcher /> previously rendered in
// Header.tsx.

import { ThemeSwitcher } from '@/components/theme/ThemeSwitcher';

export function HeaderThemeButton() {
  return <ThemeSwitcher />;
}
