// Unit tests for `resolveIcon` (sidebar PRD §6 gap-closure; lib/lucide-icons.ts).
//
// Why this file matters
// ─────────────────────────────────────────────────────────────────────────
// `resolveIcon` is the single source of truth for turning a backend-provided
// lucide icon NAME (`tool_categories.icon`, `tool.metadata.icon`) into an
// actual React component. Both the sidebar (CategoryAccordion via
// `resolveCategoryIcon`, ToolLink directly) and the future public-catalog
// pages flow through it. Its load-bearing contract is the FALLBACK: a null,
// undefined, empty, or unknown name must resolve to `Box` so a slightly-off
// or absent backend value never crashes a row that renders `<Icon />`.
//
// The map is intentionally explicit (not `import * as Lucide`) for bundle
// tree-shaking, so the test also pins that a representative category-level
// AND a per-tool icon name both resolve to their distinct components — if a
// future edit drops a name from the curated map, the row silently falls back
// to Box and this test catches it.

import { describe, it, expect } from 'vitest';
import { Box, Type, FileJson, Image as ImageIcon, Link as LinkIcon } from 'lucide-react';
import { resolveIcon } from '@/lib/lucide-icons';
import { resolveCategoryIcon } from '@/lib/category-icons';

describe('resolveIcon()', () => {
  describe('known names → the correct icon component', () => {
    it('resolves a category-level PascalCase name (Type)', () => {
      expect(resolveIcon('Type')).toBe(Type);
    });

    it('resolves a per-tool icon name (FileJson)', () => {
      // FileJson is a "common per-tool icon" half of the map — distinct from
      // the category-level half. Pin it so the per-tool branch can't be
      // dropped without a failing test.
      expect(resolveIcon('FileJson')).toBe(FileJson);
    });

    it('resolves an aliased name where the lucide export was renamed (Image → ImageIcon)', () => {
      // `Image` is stored under the backend name but the lucide export is
      // imported `as ImageIcon` to avoid clashing with the DOM `Image`.
      expect(resolveIcon('Image')).toBe(ImageIcon);
    });

    it('resolves the Link alias (Link → LinkIcon)', () => {
      expect(resolveIcon('Link')).toBe(LinkIcon);
    });
  });

  describe('fallback to Box', () => {
    it('returns Box for an unknown name', () => {
      expect(resolveIcon('TotallyNotALucideIcon')).toBe(Box);
    });

    it('returns Box for null', () => {
      expect(resolveIcon(null)).toBe(Box);
    });

    it('returns Box for undefined (no argument)', () => {
      expect(resolveIcon()).toBe(Box);
      expect(resolveIcon(undefined)).toBe(Box);
    });

    it('returns Box for an empty string (falsy short-circuit)', () => {
      expect(resolveIcon('')).toBe(Box);
    });

    it('is case-sensitive — a lowercased known name does NOT resolve and falls back', () => {
      // The curated map keys are PascalCase; `type` is not a key, so the
      // ?? fallback fires. Pins the documented case-sensitivity so a future
      // "be lenient" refactor is a conscious decision, not a silent drift.
      expect(resolveIcon('type')).toBe(Box);
    });
  });

  describe('resolveCategoryIcon delegates to resolveIcon (single source of truth)', () => {
    it('resolves a known category icon name identically to resolveIcon', () => {
      expect(resolveCategoryIcon('Type')).toBe(resolveIcon('Type'));
      expect(resolveCategoryIcon('Type')).toBe(Type);
    });

    it('falls back to Box for null/undefined exactly like resolveIcon', () => {
      expect(resolveCategoryIcon(null)).toBe(Box);
      expect(resolveCategoryIcon(undefined)).toBe(Box);
    });
  });
});
