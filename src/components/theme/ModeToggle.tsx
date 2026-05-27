// ModeToggle (T-27 — slim Batch 01 version).
//
// Adapted from sketch-portal/src/components/theme/ModeToggle.tsx. Removed
// the Clerk-token backend sync (the slim themeStore doesn't sync to
// backend in MVP — full sync lands when user preferences endpoint exists).
//
// Uses the shadcn Button primitive (T-24) and lucide-react icons.

import { Moon, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useThemeStore } from '@/stores/themeStore';

export function ModeToggle() {
  const mode = useThemeStore((s) => s.mode);
  const toggleMode = useThemeStore((s) => s.toggleMode);

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={toggleMode}
      aria-label={`Switch to ${mode === 'light' ? 'dark' : 'light'} mode`}
    >
      {mode === 'light' ? <Moon className="h-5 w-5" /> : <Sun className="h-5 w-5" />}
    </Button>
  );
}
