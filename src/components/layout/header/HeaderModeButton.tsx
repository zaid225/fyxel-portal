// HeaderModeButton — thin Header-chrome wrapper around <ModeToggle>.
// Created by T-HDR-01 (PRD-14 §13) as a stable composition slot. Behaviour
// is unchanged from the inline <ModeToggle /> previously rendered in
// Header.tsx.

import { ModeToggle } from '@/components/theme/ModeToggle';

export function HeaderModeButton() {
  return <ModeToggle />;
}
