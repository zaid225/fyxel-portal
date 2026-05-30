// Unit tests for `useSidebarSearch` (sidebar PRD §6.3 — in-sidebar tool search).
//
// Why this file matters
// ─────────────────────────────────────────────────────────────────────────
// `useSidebarSearch` is the pure filtering brain behind the Tools section's
// search box. ToolsNav feeds it the catalog + the controlled query and trusts
// it for three load-bearing outputs:
//   - `filteredCategories` (what rows render while searching),
//   - `matchingCategorySlugs` (which accordions force-open transiently),
//   - `highlight()` (the <mark> segmentation for the matched run).
// A regression here silently breaks search UX without any TypeScript or
// backend signal. The hook is intentionally store- and router-free, so it
// can be tested as a plain `renderHook` over fixtures.
//
// Fake-timer discipline
// ─────────────────────────────────────────────────────────────────────────
// The hook debounces the query 150ms via `useDebounce`, so every assertion
// that depends on a NEW query value must advance timers inside `act()` past
// the 150ms window (matching the established `useDebounce.test.ts` pattern).
// Without advancing, the debounced query is still the prior value and the
// hook (correctly) reports the OLD filtering.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSidebarSearch } from '@/hooks/useSidebarSearch';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const DEBOUNCE_MS = 150;

// ─────────────────────────────────────────────────────────────────────────
// Fixtures. Two categories; tools cover name / slug / keyword / alias hits
// plus a category whose tools never match (so it must be dropped).
// ─────────────────────────────────────────────────────────────────────────

function makeTool(overrides: Partial<PublicTool> & Pick<PublicTool, 'id' | 'slug' | 'name'>): PublicTool {
  return {
    category_id: 'cat',
    description_md: null,
    input_type: 'text',
    output_type: 'text',
    plan_gate: 'free',
    metadata: null,
    sort_order: 0,
    is_active: true,
    ...overrides,
  };
}

function makeCategories(): PublicCategory[] {
  const text: PublicCategory = {
    id: 'cat_text',
    slug: 'text',
    name: 'Text Tools',
    icon: 'Type',
    description: null,
    sort_order: 10,
    is_active: true,
    metadata: null,
    tools: [
      // Matches by NAME ("Case Converter").
      makeTool({ id: 'text.case', slug: 'case-converter', name: 'Case Converter' }),
      // Matches by SLUG only ("text-to-slug"); name has no "slug" run.
      makeTool({ id: 'text.slug', slug: 'text-to-slug', name: 'URL Path Builder' }),
      // Matches by KEYWORD only.
      makeTool({
        id: 'text.lorem',
        slug: 'lorem-ipsum',
        name: 'Placeholder Generator',
        metadata: { keywords: ['lipsum', 'dummy'] },
      }),
      // Matches by ALIAS only.
      makeTool({
        id: 'text.count',
        slug: 'character-counter',
        name: 'Length Reporter',
        metadata: { aliases: ['wordcount'] },
      }),
    ],
  };

  const code: PublicCategory = {
    id: 'cat_code',
    slug: 'code',
    name: 'Code Tools',
    icon: 'Code2',
    description: null,
    sort_order: 20,
    is_active: true,
    metadata: null,
    tools: [makeTool({ id: 'code.beautify', slug: 'html-beautify', name: 'HTML Beautify' })],
  };

  return [text, code];
}

// Advance past the debounce window inside act() so the hook re-renders with
// the new debouncedQuery.
function flushDebounce() {
  act(() => {
    vi.advanceTimersByTime(DEBOUNCE_MS);
  });
}

describe('useSidebarSearch()', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // -------------------------------------------------------------------------
  // Empty / not-searching state.
  // -------------------------------------------------------------------------
  describe('empty query (not searching)', () => {
    it('reports isSearching=false and passes every tool + every category through', () => {
      const categories = makeCategories();
      const { result } = renderHook(() => useSidebarSearch(categories, ''));

      expect(result.current.isSearching).toBe(false);
      // Not searching → all categories returned untouched.
      expect(result.current.filteredCategories).toBe(categories);
      // matchesTool is permissive when idle so callers stay simple.
      expect(result.current.matchesTool('text.case')).toBe(true);
      expect(result.current.matchesTool('anything')).toBe(true);
      // Every category slug is "matching" so nothing collapses on idle.
      expect(result.current.matchingCategorySlugs).toEqual(new Set(['text', 'code']));
    });

    it('treats a whitespace-only query as not searching (trim)', () => {
      const categories = makeCategories();
      const { result } = renderHook(({ q }) => useSidebarSearch(categories, q), {
        initialProps: { q: '   ' },
      });
      flushDebounce();
      expect(result.current.isSearching).toBe(false);
    });

    it('returns an empty (but valid) result when categories is undefined', () => {
      const { result } = renderHook(() => useSidebarSearch(undefined, 'case'));
      expect(result.current.filteredCategories).toEqual([]);
      expect(result.current.matchingCategorySlugs).toEqual(new Set());
    });
  });

  // -------------------------------------------------------------------------
  // Debounce: filtering only applies AFTER the debounce window.
  // -------------------------------------------------------------------------
  describe('debounce', () => {
    it('does not filter until the 150ms debounce window elapses', () => {
      const categories = makeCategories();
      const { result, rerender } = renderHook(({ q }) => useSidebarSearch(categories, q), {
        initialProps: { q: '' },
      });

      // Type a query that should narrow to a single tool.
      rerender({ q: 'case' });

      // Before the window elapses, the debounced query is still '' → not
      // searching → all categories pass.
      expect(result.current.isSearching).toBe(false);
      expect(result.current.filteredCategories).toBe(categories);

      // Advance just under the window — still not searching.
      act(() => {
        vi.advanceTimersByTime(DEBOUNCE_MS - 1);
      });
      expect(result.current.isSearching).toBe(false);

      // Cross the window — now filtering applies.
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(result.current.isSearching).toBe(true);
      expect(result.current.filteredCategories).toHaveLength(1);
      expect(result.current.filteredCategories[0]?.slug).toBe('text');
    });
  });

  // -------------------------------------------------------------------------
  // Match surfaces: name, slug, keywords, aliases — all case-insensitive
  // substring.
  // -------------------------------------------------------------------------
  describe('match surfaces (case-insensitive substring)', () => {
    function searchFor(query: string) {
      const categories = makeCategories();
      const { result, rerender } = renderHook(({ q }) => useSidebarSearch(categories, q), {
        initialProps: { q: '' },
      });
      rerender({ q: query });
      flushDebounce();
      return result;
    }

    it('matches by name', () => {
      const result = searchFor('Converter');
      expect(result.current.matchesTool('text.case')).toBe(true);
    });

    it('matches by slug (when the name does not contain the query)', () => {
      const result = searchFor('text-to-slug');
      expect(result.current.matchesTool('text.slug')).toBe(true);
      // The name "URL Path Builder" has no "slug" run — proves it matched the slug.
      expect(result.current.matchesTool('text.case')).toBe(false);
    });

    it('matches by keyword', () => {
      const result = searchFor('lipsum');
      expect(result.current.matchesTool('text.lorem')).toBe(true);
    });

    it('matches by alias', () => {
      const result = searchFor('wordcount');
      expect(result.current.matchesTool('text.count')).toBe(true);
    });

    it('is case-insensitive (uppercase query matches lowercase haystack)', () => {
      const result = searchFor('CONVERTER');
      expect(result.current.matchesTool('text.case')).toBe(true);
    });

    it('matches a mid-word substring (not just a prefix)', () => {
      const result = searchFor('eautif'); // inside "Beautify"
      expect(result.current.matchesTool('code.beautify')).toBe(true);
    });
  });

  // -------------------------------------------------------------------------
  // matchingCategorySlugs + filteredCategories.
  // -------------------------------------------------------------------------
  describe('category + tool narrowing', () => {
    it('matchingCategorySlugs contains ONLY categories with ≥1 matching tool', () => {
      const categories = makeCategories();
      const { result, rerender } = renderHook(({ q }) => useSidebarSearch(categories, q), {
        initialProps: { q: '' },
      });
      // "converter" only exists in the text category.
      rerender({ q: 'converter' });
      flushDebounce();

      expect(result.current.matchingCategorySlugs).toEqual(new Set(['text']));
      expect(result.current.matchingCategorySlugs.has('code')).toBe(false);
    });

    it('filteredCategories drops non-matching categories AND non-matching tools', () => {
      const categories = makeCategories();
      const { result, rerender } = renderHook(({ q }) => useSidebarSearch(categories, q), {
        initialProps: { q: '' },
      });
      rerender({ q: 'converter' });
      flushDebounce();

      const filtered = result.current.filteredCategories;
      expect(filtered).toHaveLength(1);
      expect(filtered[0]?.slug).toBe('text');
      // Only the matching tool survives inside the category.
      expect(filtered[0]?.tools.map((t) => t.id)).toEqual(['text.case']);
    });

    it('returns no categories when nothing matches', () => {
      const categories = makeCategories();
      const { result, rerender } = renderHook(({ q }) => useSidebarSearch(categories, q), {
        initialProps: { q: '' },
      });
      rerender({ q: 'zzz-no-such-tool' });
      flushDebounce();

      expect(result.current.isSearching).toBe(true);
      expect(result.current.filteredCategories).toEqual([]);
      expect(result.current.matchingCategorySlugs).toEqual(new Set());
    });

    it('does not mutate the source categories (filtered tools are a copy)', () => {
      const categories = makeCategories();
      const originalTextToolCount = categories[0]?.tools.length;
      const { result, rerender } = renderHook(({ q }) => useSidebarSearch(categories, q), {
        initialProps: { q: '' },
      });
      rerender({ q: 'converter' });
      flushDebounce();

      // Source untouched.
      expect(categories[0]?.tools.length).toBe(originalTextToolCount);
    });
  });

  // -------------------------------------------------------------------------
  // highlight() segmentation.
  // -------------------------------------------------------------------------
  describe('highlight()', () => {
    function searchResult(query: string) {
      const categories = makeCategories();
      const { result, rerender } = renderHook(({ q }) => useSidebarSearch(categories, q), {
        initialProps: { q: '' },
      });
      rerender({ q: query });
      flushDebounce();
      return result;
    }

    it('marks the matched substring in the middle of the text', () => {
      const result = searchResult('Conv');
      const segments = result.current.highlight('Case Converter');
      expect(segments).toEqual([
        { text: 'Case ', match: false },
        { text: 'Conv', match: true },
        { text: 'erter', match: false },
      ]);
    });

    it('marks a leading match with no preceding segment', () => {
      const result = searchResult('Case');
      const segments = result.current.highlight('Case Converter');
      expect(segments).toEqual([
        { text: 'Case', match: true },
        { text: ' Converter', match: false },
      ]);
    });

    it('returns a single non-match segment when the text does not contain the query', () => {
      const result = searchResult('Conv');
      const segments = result.current.highlight('Unrelated Tool');
      expect(segments).toEqual([{ text: 'Unrelated Tool', match: false }]);
    });

    it('highlights case-insensitively while preserving the original casing of the match', () => {
      const result = searchResult('conv'); // lowercase query
      const segments = result.current.highlight('Case Converter');
      // The matched run keeps the source casing ("Conv"), not the query casing.
      expect(segments.find((s) => s.match)?.text).toBe('Conv');
    });

    it('when not searching, highlight returns the whole text as a single non-match', () => {
      const categories = makeCategories();
      const { result } = renderHook(() => useSidebarSearch(categories, ''));
      expect(result.current.highlight('Case Converter')).toEqual([
        { text: 'Case Converter', match: false },
      ]);
    });
  });
});
