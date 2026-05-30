import { describe, it, expect } from 'vitest';
import { flattenCatalog, createToolFuse, type SearchableTool } from '@/lib/global-search-fuse';
import type { PublicCategory } from '@/hooks/useToolsCatalog';

function cat(partial: Partial<PublicCategory> & { slug: string; tools: PublicCategory['tools'] }): PublicCategory {
  return {
    id: `cat-${partial.slug}`,
    name: partial.name ?? partial.slug,
    icon: null,
    description: null,
    sort_order: 0,
    is_active: true,
    metadata: null,
    ...partial,
  };
}

const CATEGORIES: PublicCategory[] = [
  cat({
    slug: 'json-data',
    name: 'JSON & Data',
    tools: [
      { id: 't1', slug: 'json-to-csv', category_id: 'cat-json-data', name: 'JSON to CSV', description_md: 'Convert JSON arrays to CSV.\nSecond line.', input_type: 'json', output_type: 'csv', plan_gate: 'free', metadata: { keywords: ['convert', 'export'], aliases: ['jsoncsv'] }, sort_order: 0, is_active: true },
      { id: 't2', slug: 'json-minify', category_id: 'cat-json-data', name: 'JSON Minify', description_md: 'Minify JSON.', input_type: 'json', output_type: 'json', plan_gate: 'pro', metadata: { featured: true }, sort_order: 1, is_active: true },
    ],
  }),
  cat({
    slug: 'ai',
    name: 'AI Tools',
    tools: [
      { id: 't3', slug: 'ai-summarize', category_id: 'cat-ai', name: 'AI Summarizer', description_md: 'Summarize text.', input_type: 'text', output_type: 'text', plan_gate: 'free', metadata: { comingSoon: true }, sort_order: 0, is_active: true },
    ],
  }),
];

describe('flattenCatalog', () => {
  it('flattens categories into SearchableTool[] with category context', () => {
    const tools = flattenCatalog(CATEGORIES);
    expect(tools).toHaveLength(3);
    const jsonToCsv = tools.find((t) => t.id === 't1')!;
    expect(jsonToCsv.categorySlug).toBe('json-data');
    expect(jsonToCsv.categoryName).toBe('JSON & Data');
    expect(jsonToCsv.descriptionFirstLine).toBe('Convert JSON arrays to CSV.');
    expect(jsonToCsv.keywords).toEqual(['convert', 'export']);
    expect(jsonToCsv.aliases).toEqual(['jsoncsv']);
  });
  it('derives flags: planGate→pro, comingSoon, isAi, featured', () => {
    const tools = flattenCatalog(CATEGORIES);
    const minify = tools.find((t) => t.id === 't2')!;
    const ai = tools.find((t) => t.id === 't3')!;
    expect(minify.planGate).toBe('pro');
    expect(minify.featured).toBe(true);
    expect(ai.isAi).toBe(true);
    expect(ai.comingSoon).toBe(true);
  });
  it('handles missing/malformed metadata without throwing', () => {
    const tools = flattenCatalog([
      cat({ slug: 'x', tools: [{ id: 'tx', slug: 'x-tool', category_id: 'cat-x', name: 'X', description_md: null, input_type: 't', output_type: 't', plan_gate: 'free', metadata: { keywords: 'not-array' as unknown as string[] }, sort_order: 0, is_active: true }] }),
    ]);
    expect(tools[0].keywords).toEqual([]);
    expect(tools[0].descriptionFirstLine).toBe('');
  });
});

describe('createToolFuse', () => {
  const fuse = createToolFuse(flattenCatalog(CATEGORIES));

  it('finds exact name matches', () => {
    const ids = fuse.search('JSON to CSV').map((r) => r.item.id);
    expect(ids[0]).toBe('t1');
  });
  it('is typo tolerant (jsno → JSON tools)', () => {
    const ids = fuse.search('jsno').map((r) => r.item.id);
    expect(ids).toContain('t1');
    expect(ids).toContain('t2');
  });
  it('matches on aliases', () => {
    const ids = fuse.search('jsoncsv').map((r) => r.item.id);
    expect(ids).toContain('t1');
  });
  it('ranks name hits above description-only hits', () => {
    const results = fuse.search('summar');
    expect(results[0].item.id).toBe('t3');
  });
});
