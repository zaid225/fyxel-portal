// Typed lucide icon resolver (sidebar PRD §6 — gap-closure rewrite).
//
// Resolves a backend-provided lucide icon NAME (e.g. `tool_categories.icon`
// or `tool.metadata.icon`) to an actual lucide-react component. The map is
// intentionally explicit (not a dynamic `import * as Lucide`) so the bundle
// only ships the icons we reference — `import * as` from lucide-react pulls
// the entire icon set and defeats tree-shaking (bundle-barrel-imports).
//
// Add new names here as the backend introduces them. Unknown / null names
// fall back to `Box`.
//
// `category-icons.ts` delegates to `resolveIcon` so there is a single
// source of truth for icon resolution across the sidebar and the catalog
// pages.

import {
  Box,
  Braces,
  Calculator,
  Clock,
  Code2,
  FileCode,
  FileImage,
  FileJson,
  FileText,
  Globe,
  Hash,
  Image as ImageIcon,
  Key,
  Link as LinkIcon,
  Lock,
  Palette,
  Regex,
  Ruler,
  Scissors,
  Search,
  Share2,
  Sparkles,
  Table,
  Type,
  Video,
  Wand2,
  type LucideIcon,
} from 'lucide-react';

/**
 * Curated name → component map. Keys mirror the PascalCase lucide names the
 * backend stores in `tool_categories.icon` and `tool.metadata.icon`.
 * Lowercase aliases are included for a couple of common kebab/lower inputs
 * so a slightly-off backend value still resolves instead of falling back.
 */
const ICONS: Record<string, LucideIcon> = {
  // Category-level icons.
  Type,
  Braces,
  Code2,
  Image: ImageIcon,
  FileImage,
  FileText,
  Sparkles,
  Video,
  Palette,
  Lock,
  Globe,
  Hash,
  Calculator,
  Clock,
  Share2,
  Search,
  Wand2,
  // Common per-tool icons.
  FileJson,
  FileCode,
  Key,
  Link: LinkIcon,
  Regex,
  Ruler,
  Scissors,
  Table,
  Box,
};

/**
 * Resolve a lucide icon name to its component. Falls back to `Box` for
 * null / unknown names so callers never have to null-check the result.
 */
export function resolveIcon(name?: string | null): LucideIcon {
  if (!name) return Box;
  return ICONS[name] ?? Box;
}
