// Smoke tests for the catalog slug normalizers (2026-05-30 routing bug fix).
//
// What this pins
// ─────────────────────────────────────────────────────────────────────────
// The backend's tool seeder writes slug values that don't match the FE
// routing contract:
//
//   - `tool_categories.slug` = inventory category_id verbatim. Categories
//     `json_data`, `encoding_security`, `time_date`, etc. land with
//     underscores. The FE route `/tools/:category/:slug` and sidebar
//     `to={`/tools/${slug}/...`}` both use these as URL segments — and
//     every existing test fixture in this repo uses hyphenated forms
//     (`json-data`, `encoding-security`).
//
//   - `tools.slug` retains the 2-segment shape from the inventory's
//     `slug` field (`/tools/code-dev/html-beautify` → DB stores
//     `code-dev/html-beautify` after `deriveSlug` strips just `/tools/`).
//     React Router's `:slug` param captures only ONE path segment, so
//     `<NavLink to="/tools/code/code-dev/html-beautify">` doesn't match
//     `/tools/:category/:slug` — every click hits the catch-all 404.
//
// `normalizeCategorySlug` and `normalizeToolSlug` apply at the catalog
// boundary so downstream consumers (sidebar, ToolDetailPage,
// breadcrumb, JSON-LD URL) see consistent shapes regardless of seed
// state.

import { describe, it, expect } from 'vitest';

import {
  normalizeCategorySlug,
  normalizeToolSlug,
} from '@/hooks/useToolsCatalog';

describe('normalizeCategorySlug', () => {
  it('replaces underscores with hyphens', () => {
    expect(normalizeCategorySlug('json_data')).toBe('json-data');
    expect(normalizeCategorySlug('encoding_security')).toBe('encoding-security');
    expect(normalizeCategorySlug('time_date')).toBe('time-date');
    expect(normalizeCategorySlug('file_conversion')).toBe('file-conversion');
    expect(normalizeCategorySlug('social_media')).toBe('social-media');
  });

  it('is a no-op for already-hyphenated slugs', () => {
    expect(normalizeCategorySlug('text')).toBe('text');
    expect(normalizeCategorySlug('code')).toBe('code');
    expect(normalizeCategorySlug('encoding-security')).toBe('encoding-security');
    expect(normalizeCategorySlug('json-data')).toBe('json-data');
  });

  it('is idempotent', () => {
    const once = normalizeCategorySlug('json_data');
    const twice = normalizeCategorySlug(once);
    expect(once).toBe(twice);
  });
});

describe('normalizeToolSlug', () => {
  it('takes the last path segment of a 2-segment slug', () => {
    // The backend seeds these verbatim from the inventory `/tools/` prefix
    // stripped: `/tools/text/case-converter` → `text/case-converter`
    expect(normalizeToolSlug('text/case-converter')).toBe('case-converter');
    expect(normalizeToolSlug('code-dev/html-beautify')).toBe('html-beautify');
    expect(normalizeToolSlug('encoding-security/md5-hash')).toBe('md5-hash');
    expect(normalizeToolSlug('json-data/json-format')).toBe('json-format');
  });

  it('is a no-op for already-single-segment slugs', () => {
    expect(normalizeToolSlug('case-converter')).toBe('case-converter');
    expect(normalizeToolSlug('html-beautify')).toBe('html-beautify');
    expect(normalizeToolSlug('md5-hash')).toBe('md5-hash');
  });

  it('is idempotent', () => {
    const once = normalizeToolSlug('code-dev/html-beautify');
    const twice = normalizeToolSlug(once);
    expect(once).toBe(twice);
  });

  it('falls back to the raw value for degenerate inputs', () => {
    // Empty string — defensive; shouldn't happen in practice.
    expect(normalizeToolSlug('')).toBe('');
    // Trailing slash — would otherwise produce an empty tail; we fall
    // back to the raw value so the consumer at least has SOMETHING to
    // look up.
    expect(normalizeToolSlug('code/')).toBe('code/');
  });

  it('handles 3+ segment slugs by taking the final segment', () => {
    // Future-proofing — if a tool ever lands with a deeper path, we
    // still extract a routable single-segment slug.
    expect(normalizeToolSlug('code/sub/html-beautify')).toBe('html-beautify');
  });
});

describe('end-to-end normalization scenario', () => {
  it('a backend payload with broken slugs becomes routable after normalization', () => {
    // Simulate the actual /api/tools shape for a code-formatter family tool.
    const raw = {
      slug: 'code', // category slug = data id; route convention
      tools: [
        {
          slug: 'code-dev/html-beautify', // 2-segment from seed
        },
        {
          slug: 'code-dev/css-beautify',
        },
      ],
    };
    const normalizedCat = normalizeCategorySlug(raw.slug);
    const normalizedTools = raw.tools.map((t) => normalizeToolSlug(t.slug));
    expect(normalizedCat).toBe('code');
    expect(normalizedTools).toEqual(['html-beautify', 'css-beautify']);

    // Now the sidebar emits these and React Router matches:
    for (const toolSlug of normalizedTools) {
      const url = `/tools/${normalizedCat}/${toolSlug}`;
      // route `/tools/:category/:slug` has exactly two `:`-segments after
      // the literal `/tools/` — our URL is exactly two segments long.
      const segments = url.split('/').filter(Boolean);
      expect(segments).toEqual(['tools', normalizedCat, toolSlug]);
      expect(segments).toHaveLength(3);
    }
  });

  it('a payload with underscored category survives normalization for routing', () => {
    const raw = {
      slug: 'json_data', // underscored from backend seed
      tools: [{ slug: 'json-data/json-format' }],
    };
    const cat = normalizeCategorySlug(raw.slug);
    const tool = normalizeToolSlug(raw.tools[0]!.slug);
    expect(cat).toBe('json-data');
    expect(tool).toBe('json-format');
    expect(`/tools/${cat}/${tool}`).toBe('/tools/json-data/json-format');
  });
});
