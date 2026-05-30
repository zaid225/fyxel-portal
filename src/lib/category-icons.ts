// Category icon resolver (T-69; sidebar PRD gap-closure rewrite).
//
// Thin delegation layer over `lib/lucide-icons.ts`. Previously this file
// held its own inline name→component map; that map now lives in
// `resolveIcon` so the sidebar, the catalog pages, and per-tool surfaces
// all resolve icons through one source of truth (no drift when the backend
// adds a new icon name).
//
// Kept as a named export so existing imports
// (`import { resolveCategoryIcon } from '@/lib/category-icons'`) stay valid.

import type { LucideIcon } from 'lucide-react';
import { resolveIcon } from '@/lib/lucide-icons';

export function resolveCategoryIcon(name: string | null | undefined): LucideIcon {
  return resolveIcon(name);
}

export { resolveIcon };
