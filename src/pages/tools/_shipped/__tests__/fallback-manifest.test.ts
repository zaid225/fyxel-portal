// Smoke tests for the shipped-tool fallback manifest.
//
// What this pins (2026-05-30 catalog-resilience bug fix)
// ─────────────────────────────────────────────────────────────────────────
//   1. The slug → tool_id inference rule round-trips for every entry in
//      SHIPPED_TOOL_PAGES — proves we don't accidentally ship a tool
//      whose URL slug can't be reversed to its registry key.
//   2. Every shipped tool has a fallback fixture (i.e. its category is
//      in CATEGORY_META). A new category that's never been added to the
//      meta map would trip this; ship-time canary.
//   3. The fixture data is non-trivial — name + description come from
//      the locale file, not the slug humanization fallback.
//   4. The inverse case (unknown slug pair) returns null so the caller
//      properly falls through to /not-found.

import { describe, it, expect } from 'vitest';

import {
  findShippedToolFallback,
  inferToolIdFromSlugs,
  FALLBACK_CATEGORY_SLUGS,
} from '@/pages/tools/_shipped/fallback-manifest';
import { SHIPPED_TOOL_PAGES } from '@/pages/tools/_shipped';

// ─────────────────────────────────────────────────────────────────────────
// Inference rule.
// ─────────────────────────────────────────────────────────────────────────

describe('inferToolIdFromSlugs', () => {
  it('round-trips every entry in SHIPPED_TOOL_PAGES', () => {
    // For every registered tool_id, derive (categorySlug, toolSlug),
    // run the inference back, and verify we get the same tool_id.
    const ids = Object.keys(SHIPPED_TOOL_PAGES);
    expect(ids.length).toBeGreaterThan(0);
    for (const toolId of ids) {
      const [catId, ...rest] = toolId.split('.');
      const localId = rest.join('.');
      expect(catId).toBeTruthy();
      expect(localId).toBeTruthy();
      const categorySlug = catId!.replace(/_/g, '-');
      const toolSlug = localId.replace(/_/g, '-');
      expect(inferToolIdFromSlugs(categorySlug, toolSlug)).toBe(toolId);
    }
  });

  it('replaces hyphens with underscores on both sides', () => {
    expect(inferToolIdFromSlugs('encoding-security', 'md5-hash')).toBe(
      'encoding_security.md5_hash',
    );
    expect(inferToolIdFromSlugs('json-data', 'json-format')).toBe(
      'json_data.json_format',
    );
    expect(inferToolIdFromSlugs('code', 'html-beautify')).toBe('code.html_beautify');
    expect(inferToolIdFromSlugs('text', 'case-converter')).toBe('text.case_converter');
  });
});

// ─────────────────────────────────────────────────────────────────────────
// Fallback fixtures cover every shipped tool.
// ─────────────────────────────────────────────────────────────────────────

describe('findShippedToolFallback — coverage', () => {
  it('returns a fixture for every entry in SHIPPED_TOOL_PAGES', () => {
    const ids = Object.keys(SHIPPED_TOOL_PAGES);
    const missing: string[] = [];
    for (const toolId of ids) {
      const [catId, ...rest] = toolId.split('.');
      const localId = rest.join('.');
      const categorySlug = catId!.replace(/_/g, '-');
      const toolSlug = localId.replace(/_/g, '-');
      const fb = findShippedToolFallback(categorySlug, toolSlug);
      if (!fb) missing.push(toolId);
    }
    expect(missing).toEqual([]);
  });

  it('every fixture wires (category.slug, tool.slug) back to the right tool_id', () => {
    for (const toolId of Object.keys(SHIPPED_TOOL_PAGES)) {
      const [catId, ...rest] = toolId.split('.');
      const localId = rest.join('.');
      const categorySlug = catId!.replace(/_/g, '-');
      const toolSlug = localId.replace(/_/g, '-');
      const fb = findShippedToolFallback(categorySlug, toolSlug)!;
      expect(fb.category.slug).toBe(categorySlug);
      expect(fb.tool.slug).toBe(toolSlug);
      expect(fb.tool.id).toBe(toolId);
    }
  });

  it('fixture tool.name and description come from the locale file (not the humanize fallback)', () => {
    // css_beautify has a known title in tools.json — proves we're
    // reading the locale block, not falling back to "Css Beautify".
    const fb = findShippedToolFallback('code', 'css-beautify');
    expect(fb).not.toBeNull();
    expect(fb!.tool.name).toBe('CSS Beautifier');
    expect(fb!.tool.description_md).toMatch(/Reformat|stylesheet|CSS/);
  });

  it('all known category slugs are present in CATEGORY_META', () => {
    expect(FALLBACK_CATEGORY_SLUGS).toContain('text');
    expect(FALLBACK_CATEGORY_SLUGS).toContain('json-data');
    expect(FALLBACK_CATEGORY_SLUGS).toContain('encoding-security');
    expect(FALLBACK_CATEGORY_SLUGS).toContain('code');
  });
});

// ─────────────────────────────────────────────────────────────────────────
// Inverse — unknown pairs return null so caller falls through to 404.
// ─────────────────────────────────────────────────────────────────────────

describe('findShippedToolFallback — null cases', () => {
  it('returns null for an unknown category slug', () => {
    expect(findShippedToolFallback('does-not-exist', 'something')).toBeNull();
  });

  it('returns null for a known category but unshipped tool slug', () => {
    // `code` is a known category but `does-not-exist` is not a shipped
    // tool — fallback should refuse to fabricate a shell.
    expect(findShippedToolFallback('code', 'does-not-exist')).toBeNull();
  });

  it('returns null for a slug pair whose inferred tool_id has no shipped page', () => {
    // Text P1 is now FULLY shipped — pulled from another category for the
    // sentinel: `css.cubic_bezier` is a P1 todo (runner exists, page not
    // shipped). Its slug pair must not produce a fallback.
    //
    // Sentinel history:
    //   - text-reverser (shipped 2026-05-30 via TOOL-text.text_reverser)
    //   - text-repeater (shipped 2026-05-30 via TOOL-text.text_repeater)
    //   - sort-lines (2026-05-30 batch ship, swapped immediately when
    //     TOOL-text.sort_lines also shipped in the same batch)
    //   - dedupe-lines (shipped 2026-05-30 via TOOL-text.dedupe_lines)
    //   - tab-to-space (2026-05-30 batch ship, swapped immediately when
    //     TOOL-text.tab_to_space also shipped in the same batch)
    //   - html-to-markdown (shipped 2026-05-30 via TOOL-text.html_to_markdown
    //     wiring turndown lazy-import)
    //   - ascii-art-generator (shipped 2026-05-30 via TOOL-text.ascii_art_generator
    //     with built-in 5×5 Block font — closes text P1 100%)
    //   - cubic-bezier (css category — shipped 2026-05-30 with the css
    //     batch 2 ship of TOOL-css.cubic_bezier)
    //   - preprocessor-converter (shipped 2026-06-02 with heuristic
    //     scss↔less + scss↔sass token transforms; css↔preprocessor still
    //     throws NotImplementedError but the page surface ships).
    //   - lighthouse-lite (shipped 2026-06-02 as a proxy-runner stub when
    //     the 41-tool server-bound batch landed).
    //   - hypothetical-tool (current): a slug we know does NOT exist in
    //     the inventory or registry. This is the most stable sentinel —
    //     no future Ralph iteration will ship a fictional tool, so the
    //     test is naturally future-proof.
    const fb = findShippedToolFallback('seo', 'hypothetical-tool');
    expect(fb).toBeNull();
  });
});
