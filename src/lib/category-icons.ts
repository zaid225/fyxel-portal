// Category icon resolver (T-69).
//
// Maps backend `tool_categories.icon` string values to lucide-react icon
// components. Mirrors the inline map in `components/layout/Sidebar.tsx`
// (T-68); the duplication is intentional for now — both surfaces resolve
// the same backend enum and we keep the lookup tree-shake-friendly by
// importing only the lucide icons we actually use.
//
// When backend adds a new icon name, add it here (and to Sidebar's copy).
// Unknown names fall back to `Box`.

import {
  Box,
  Braces,
  Code2,
  FileImage,
  FileText,
  Image as ImageIcon,
  Sparkles,
  Type,
  Video,
  type LucideIcon,
} from 'lucide-react';

const CATEGORY_ICONS: Record<string, LucideIcon> = {
  Type,
  Braces,
  Code2,
  Image: ImageIcon,
  FileImage,
  FileText,
  Sparkles,
  Video,
};

export function resolveCategoryIcon(name: string | null | undefined): LucideIcon {
  if (!name) return Box;
  return CATEGORY_ICONS[name] ?? Box;
}
