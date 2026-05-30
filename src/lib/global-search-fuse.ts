// Global tool search — pure data layer (React-free, unit-tested).
//
// `flattenCatalog` turns the nested useToolsCatalog payload into a flat,
// search-ready `SearchableTool[]`. `createToolFuse` builds the fuse.js index
// with the field weights pinned in the design spec (§5). Keep this module
// free of React/router/store imports so it stays trivially testable.

import Fuse from 'fuse.js';
import type { IFuseOptions } from 'fuse.js';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface SearchableTool {
  id: string;
  slug: string;
  name: string;
  categoryId: string;
  categorySlug: string;
  categoryName: string;
  descriptionFirstLine: string;
  keywords: string[];
  aliases: string[];
  planGate: string;
  comingSoon: boolean;
  isAi: boolean;
  featured: boolean;
  icon: string | null;
}

function readStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

function readBool(metadata: PublicTool['metadata'], key: string): boolean {
  return (metadata as Record<string, unknown> | null)?.[key] === true;
}

function readString(metadata: PublicTool['metadata'], key: string): string | null {
  const v = (metadata as Record<string, unknown> | null)?.[key];
  return typeof v === 'string' ? v : null;
}

function firstLine(md: string | null): string {
  if (!md) return '';
  const line = md.split('\n', 1)[0] ?? '';
  return line
    .trim()
    // Strip leading heading markers, blockquote, horizontal-rule starters, and list markers.
    .replace(/^[#>*\-`]+\s*/, '')
    // Strip surrounding bold/italic emphasis (**text**, *text*, __text__, _text_).
    .replace(/^\*{1,2}(.*?)\*{1,2}$/, '$1')
    .replace(/^_{1,2}(.*?)_{1,2}$/, '$1')
    .trim();
}

export function flattenCatalog(categories: PublicCategory[] | undefined): SearchableTool[] {
  if (!categories) return [];
  const out: SearchableTool[] = [];
  for (const category of categories) {
    const isAi = category.slug === 'ai';
    for (const tool of category.tools) {
      const meta = (tool.metadata ?? {}) as Record<string, unknown>;
      out.push({
        id: tool.id,
        slug: tool.slug,
        name: tool.name,
        categoryId: category.id,
        categorySlug: category.slug,
        categoryName: category.name,
        descriptionFirstLine: firstLine(tool.description_md),
        keywords: readStringArray(meta.keywords),
        aliases: readStringArray(meta.aliases),
        planGate: tool.plan_gate,
        comingSoon: readBool(tool.metadata, 'comingSoon'),
        isAi,
        featured: readBool(tool.metadata, 'featured'),
        icon: readString(tool.metadata, 'icon'),
      });
    }
  }
  return out;
}

export const FUSE_OPTIONS: IFuseOptions<SearchableTool> = {
  includeScore: true,
  ignoreLocation: true,
  threshold: 0.4,
  minMatchCharLength: 2,
  keys: [
    { name: 'name', weight: 0.5 },
    { name: 'aliases', weight: 0.2 },
    { name: 'keywords', weight: 0.15 },
    { name: 'descriptionFirstLine', weight: 0.1 },
    { name: 'slug', weight: 0.05 },
  ],
};

export function createToolFuse(tools: SearchableTool[]): Fuse<SearchableTool> {
  return new Fuse(tools, FUSE_OPTIONS);
}
