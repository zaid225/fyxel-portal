// Shipped-tool dispatcher registry (phase-5 TOOL-* iterations).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// A `tool_id` → lazy-loaded React component map. The generic per-tool
// route (`/tools/:category/:slug` → `pages/tools/[category]/[slug]/index.tsx`)
// consults this registry FIRST. If the looked-up `tool.id` has a shipped
// page component registered, that component renders. Otherwise the route
// falls through to the existing Runner placeholder (T-69) which advertises
// the "Runner UI coming in a future release" copy.
//
// Why this pattern (not per-tool App.tsx routes)
// ─────────────────────────────────────────────────────────────────────────
//   - Adding a `<Route path="/tools/text/case-converter" ... />` to
//     App.tsx for every one of the 148 P0+P1 client-side tools would
//     bloat the App.tsx switch + the initial bundle (every lazy() is its
//     own chunk anchor) + couple the route table to inventory changes.
//   - A flat registry keyed by inventory `tool_id` lets each TOOL-*
//     iteration touch exactly TWO files (the new page + this registry)
//     and ZERO routing code.
//   - The dispatcher lazy-imports the component on first navigation, so
//     bundles for unshipped tools never load and the catalog placeholder
//     stays cheap.
//
// Registry shape contract
// ─────────────────────────────────────────────────────────────────────────
// Every shipped page MUST default-export a React component that accepts
// `{ category: PublicCategory; tool: PublicTool }` props. The dispatcher
// supplies those from the catalog query — pages must not re-fetch the
// catalog (and the smoke test verifies the prop shape).

import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

/** Common prop shape every shipped tool page accepts. */
export interface ShippedToolPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

type ShippedToolPage = LazyExoticComponent<ComponentType<ShippedToolPageProps>>;

/**
 * Map of inventory `tool_id` → lazy-loaded page component. Adding a new
 * shipped tool means appending one line here + creating the per-tool
 * page file. The dispatcher in `[category]/[slug]/index.tsx` looks the
 * tool up by `tool.id` and renders the matching component (or falls
 * through to the placeholder when there's no entry).
 */
export const SHIPPED_TOOL_PAGES: Readonly<Record<string, ShippedToolPage>> = Object.freeze({
  'text.case_converter': lazy(
    () => import('@/pages/tools/text/case-converter/CaseConverterPage'),
  ),
  'text.word_counter': lazy(
    () => import('@/pages/tools/text/word-counter/WordCounterPage'),
  ),
  'text.character_counter': lazy(
    () => import('@/pages/tools/text/character-counter/CharacterCounterPage'),
  ),
  'text.find_replace': lazy(
    () => import('@/pages/tools/text/find-replace/FindReplacePage'),
  ),
  'text.text_diff': lazy(
    () => import('@/pages/tools/text/text-diff/TextDiffPage'),
  ),
  'text.text_to_slug': lazy(
    () => import('@/pages/tools/text/text-to-slug/TextToSlugPage'),
  ),
});

/**
 * Return the shipped page component for an inventory `tool_id`, or
 * `undefined` when the tool is not yet shipped (caller should render the
 * existing placeholder).
 */
export function getShippedToolPage(toolId: string): ShippedToolPage | undefined {
  return SHIPPED_TOOL_PAGES[toolId];
}

/** Total count — used by smoke tests + debug surfaces. */
export const SHIPPED_TOOL_COUNT = Object.keys(SHIPPED_TOOL_PAGES).length;
