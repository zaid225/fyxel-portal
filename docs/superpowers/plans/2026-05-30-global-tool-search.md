# Global Tool Search (Header) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an always-visible header tool search with an Amazon-style category-scope dropdown and fuse.js fuzzy matching over the prefetched tool catalog, opening a results panel on desktop and a full-screen modal on mobile.

**Architecture:** A pure data layer (`lib/global-search-fuse.ts`) flattens the `useToolsCatalog` payload into `SearchableTool[]` and builds one memoized Fuse index. Two hooks (`useToolSearchIndex`, `useGlobalSearch`) expose ranked, category-scoped, grouped results + empty-state sections. cmdk's `Command` owns roving focus / keyboard / ARIA combobox with `shouldFilter={false}`; we feed it fuse-ranked items. The desktop dropdown is an absolutely-positioned panel anchored under the input (cleaner cmdk integration than Radix Popover when the input lives outside the panel); mobile uses a full-screen `Dialog`. Recently-used tools persist in a new zustand store.

**Tech Stack:** React 19, TypeScript, Vite, Tailwind v4, shadcn/Radix, cmdk, fuse.js, zustand+persist, TanStack Query, react-router-dom v7, react-i18next, Vitest + RTL, Playwright.

**Spec:** `docs/superpowers/specs/2026-05-30-global-tool-search-design.md`

---

## File Structure

| File | Responsibility |
|---|---|
| `src/lib/is-editable-target.ts` | Shared guard: is an EventTarget a text-editable element (input/textarea/contenteditable)? Extracted from sidebar `SearchInput` for DRY reuse by the global shortcut. |
| `src/lib/global-search-fuse.ts` | `SearchableTool` type, `flattenCatalog()`, `FUSE_OPTIONS`, `createToolFuse()`. Pure, React-free, unit-tested. |
| `src/stores/recentToolsStore.ts` | zustand+persist store of last-5 opened tool ids (deduped, newest-first). |
| `src/hooks/useToolSearchIndex.ts` | Wraps `useToolsCatalog` → memoized `{ tools, fuse, byCategory }`. |
| `src/hooks/useGlobalSearch.ts` | Owns `{ query, scope }` (transient), debounced fuzzy search, grouped/ranked results, empty-state sections. |
| `src/components/ui/command.tsx` | shadcn `Command` primitive (cmdk wrapper). New. |
| `src/components/layout/header/GlobalSearch/types.ts` | Shared view types (`SearchScope`, `ResultGroup`, `EmptyStateSections`). |
| `src/components/layout/header/GlobalSearch/ResultRow.tsx` | One tool row: icon + highlighted name + 1-line desc + badges; inert when coming-soon. |
| `src/components/layout/header/GlobalSearch/EmptyState.tsx` | Recently used · Featured · AI Tools sections + "View all tools". |
| `src/components/layout/header/GlobalSearch/SearchResults.tsx` | cmdk `CommandList`: loading/error/empty/zero/results dispatcher. |
| `src/components/layout/header/GlobalSearch/CategoryScopeSelect.tsx` | Amazon-style scope dropdown (All + per-category). |
| `src/components/layout/header/GlobalSearch/SearchTrigger.tsx` | Desktop input shell (`CommandInput` + scope select + ⌘K hint); `/`+`⌘K` shortcuts. |
| `src/components/layout/header/GlobalSearch/MobileSearchModal.tsx` | Full-screen `Dialog` variant for `< lg`. |
| `src/components/layout/header/GlobalSearch/index.tsx` | Orchestrator: responsive switch, open state, `Command` root, click-outside, navigation. |
| `src/components/layout/Header.tsx` | Modify: mount `<GlobalSearch />` in the right cluster. |
| `public/locales/en-US/nav.json` | Modify: add `search.*` keys. |

Tests live in a `__tests__` folder beside each unit (repo convention), plus one Playwright spec under `tests/e2e/`.

---

## Task 0: Add dependencies + shadcn `command` primitive

**Files:**
- Modify: `package.json` (deps)
- Create: `src/components/ui/command.tsx`

- [ ] **Step 1: Install runtime deps**

Run:
```bash
cd nexvert-portal && pnpm add fuse.js cmdk
```
Expected: `fuse.js` and `cmdk` appear under `dependencies` in `package.json`; `pnpm-lock.yaml` updated.

- [ ] **Step 2: Create the shadcn Command primitive**

Create `src/components/ui/command.tsx`:
```tsx
// shadcn Command primitive (cmdk wrapper). Standard shadcn source adapted to
// this repo's `cn` helper + Tailwind v4 tokens. We use it with
// `shouldFilter={false}` and feed it fuse.js-ranked items — cmdk provides the
// roving focus, `aria-activedescendant`, and Enter/Arrow keyboard model.
//
// implements WAI-ARIA APG pattern: combobox (PRD §22.1)

import * as React from 'react';
import { Command as CommandPrimitive } from 'cmdk';
import { Search } from 'lucide-react';
import { cn } from '@/lib/utils';

const Command = React.forwardRef<
  React.ElementRef<typeof CommandPrimitive>,
  React.ComponentPropsWithoutRef<typeof CommandPrimitive>
>(({ className, ...props }, ref) => (
  <CommandPrimitive
    ref={ref}
    className={cn('flex h-full w-full flex-col overflow-hidden rounded-md bg-popover text-popover-foreground', className)}
    {...props}
  />
));
Command.displayName = CommandPrimitive.displayName;

const CommandInput = React.forwardRef<
  React.ElementRef<typeof CommandPrimitive.Input>,
  React.ComponentPropsWithoutRef<typeof CommandPrimitive.Input> & { hideIcon?: boolean }
>(({ className, hideIcon, ...props }, ref) => (
  <div className="flex items-center" cmdk-input-wrapper="">
    {!hideIcon && <Search className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
    <CommandPrimitive.Input
      ref={ref}
      className={cn(
        'flex h-9 w-full rounded-md bg-transparent py-3 text-sm outline-none',
        'placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    />
  </div>
));
CommandInput.displayName = CommandPrimitive.Input.displayName;

const CommandList = React.forwardRef<
  React.ElementRef<typeof CommandPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof CommandPrimitive.List>
>(({ className, ...props }, ref) => (
  <CommandPrimitive.List
    ref={ref}
    className={cn('max-h-[60vh] overflow-y-auto overflow-x-hidden', className)}
    {...props}
  />
));
CommandList.displayName = CommandPrimitive.List.displayName;

const CommandEmpty = React.forwardRef<
  React.ElementRef<typeof CommandPrimitive.Empty>,
  React.ComponentPropsWithoutRef<typeof CommandPrimitive.Empty>
>((props, ref) => <CommandPrimitive.Empty ref={ref} className="py-6 text-center text-sm" {...props} />);
CommandEmpty.displayName = CommandPrimitive.Empty.displayName;

const CommandGroup = React.forwardRef<
  React.ElementRef<typeof CommandPrimitive.Group>,
  React.ComponentPropsWithoutRef<typeof CommandPrimitive.Group>
>(({ className, ...props }, ref) => (
  <CommandPrimitive.Group
    ref={ref}
    className={cn(
      'overflow-hidden p-1 text-foreground',
      '[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-muted-foreground',
      className,
    )}
    {...props}
  />
));
CommandGroup.displayName = CommandPrimitive.Group.displayName;

const CommandItem = React.forwardRef<
  React.ElementRef<typeof CommandPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof CommandPrimitive.Item>
>(({ className, ...props }, ref) => (
  <CommandPrimitive.Item
    ref={ref}
    className={cn(
      "relative flex cursor-default select-none items-center gap-2 rounded-sm px-2 py-2 text-sm outline-none",
      "data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground",
      "data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50",
      className,
    )}
    {...props}
  />
));
CommandItem.displayName = CommandPrimitive.Item.displayName;

export { Command, CommandInput, CommandList, CommandEmpty, CommandGroup, CommandItem };
```

- [ ] **Step 3: Verify typecheck**

Run: `cd nexvert-portal && pnpm typecheck`
Expected: PASS (no type errors from the new file / deps).

- [ ] **Step 4: Commit**

```bash
cd nexvert-portal
git add package.json pnpm-lock.yaml src/components/ui/command.tsx
git commit -m "feat(search): add fuse.js + cmdk deps and shadcn Command primitive"
```

---

## Task 1: i18n keys for search (tri-locale — PRD-19)

**PRD-19 governance:** `nav.json` is eager-loaded chrome, and all three locales
(`en-US`, `es-ES`, `hi-IN`) are first-class. The `search.*` block MUST be added
to **all three** locale files in this same task (verbatim English is an
acceptable placeholder for `es-ES`/`hi-IN` per PRD-19 §6.1). Every `aria-label`
in the components flows through `t()` (already the case in this plan).

**Files:**
- Modify: `public/locales/en-US/nav.json`
- Modify: `public/locales/es-ES/nav.json`
- Modify: `public/locales/hi-IN/nav.json`

- [ ] **Step 1: Add the `search` block to ALL THREE locale files**

Add the same top-level `"search"` key (sibling of `"header"`) to
`public/locales/en-US/nav.json`, `public/locales/es-ES/nav.json`, and
`public/locales/hi-IN/nav.json`. Use the English values below verbatim in all
three for now (the translator picks up `es-ES`/`hi-IN` via missing-key
telemetry). If a paired `nav._meta.json` exists in any locale, add these key
paths to its `pendingKeys` list. Insert after the `"header"` object:
```json
  "search": {
    "trigger_label": "Search tools",
    "placeholder": "Search {{count}} tools…",
    "placeholder_hint": "Press / to search",
    "scope_all": "All categories",
    "scope_label": "Search scope",
    "section_recent": "Recently used",
    "section_featured": "Featured",
    "section_ai": "AI tools",
    "view_all_tools": "View all tools",
    "view_all_in": "View all in {{category}}",
    "group_count": "{{count}} results",
    "no_results": "No tools match \"{{query}}\".",
    "no_results_hint": "Try a broader term or browse a category:",
    "loading": "Loading tools…",
    "error_title": "Couldn't load tools.",
    "error_retry": "Retry",
    "close": "Close search",
    "results_status": "{{count}} results"
  },
```

- [ ] **Step 2: Regenerate i18n key types**

Run: `cd nexvert-portal && pnpm i18n:keys`
Expected: `src/i18n/keys.gen.ts` regenerates with the new `search.*` paths; no error.

- [ ] **Step 3: Verify JSON validity (all three) + typecheck**

Run: `cd nexvert-portal && for l in en-US es-ES hi-IN; do node -e "JSON.parse(require('fs').readFileSync('public/locales/$l/nav.json','utf8'));console.log('$l ok')"; done && pnpm typecheck`
Expected: prints `en-US ok`, `es-ES ok`, `hi-IN ok`; typecheck PASS.

- [ ] **Step 4: Commit**

```bash
cd nexvert-portal
git add public/locales/en-US/nav.json public/locales/es-ES/nav.json public/locales/hi-IN/nav.json src/i18n/keys.gen.ts
git commit -m "feat(search): add nav i18n keys for global search (tri-locale)"
```

---

## Task 2: Extract shared `isEditableTarget` util (DRY)

The sidebar `SearchInput` defines `isEditableTarget` privately. The global `/`+`⌘K` shortcut needs the identical guard. Extract it once.

**Files:**
- Create: `src/lib/is-editable-target.ts`
- Create: `src/lib/__tests__/is-editable-target.test.ts`
- Modify: `src/components/layout/sidebar/SearchInput.tsx`

- [ ] **Step 1: Write the failing test**

Create `src/lib/__tests__/is-editable-target.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { isEditableTarget } from '@/lib/is-editable-target';

describe('isEditableTarget', () => {
  it('returns false for null', () => {
    expect(isEditableTarget(null)).toBe(false);
  });
  it('returns true for an <input>', () => {
    const el = document.createElement('input');
    expect(isEditableTarget(el)).toBe(true);
  });
  it('returns true for a <textarea>', () => {
    const el = document.createElement('textarea');
    expect(isEditableTarget(el)).toBe(true);
  });
  it('returns true for a contenteditable element', () => {
    const el = document.createElement('div');
    el.setAttribute('contenteditable', 'true');
    // jsdom: isContentEditable reads the attribute
    Object.defineProperty(el, 'isContentEditable', { value: true });
    expect(isEditableTarget(el)).toBe(true);
  });
  it('returns false for a plain <button>', () => {
    const el = document.createElement('button');
    expect(isEditableTarget(el)).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd nexvert-portal && pnpm vitest run src/lib/__tests__/is-editable-target.test.ts`
Expected: FAIL — cannot resolve `@/lib/is-editable-target`.

- [ ] **Step 3: Implement the util**

Create `src/lib/is-editable-target.ts`:
```ts
// Shared guard used by keyboard-shortcut handlers (`/`, `⌘K`) to avoid
// hijacking keystrokes while the user is typing in a field. Extracted from
// the sidebar SearchInput so the sidebar and the header global search share
// one definition (DRY).

export function isEditableTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || el.isContentEditable;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd nexvert-portal && pnpm vitest run src/lib/__tests__/is-editable-target.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Refactor the sidebar SearchInput to use it**

In `src/components/layout/sidebar/SearchInput.tsx`: delete the local `function isEditableTarget(...) {...}` block and add the import near the top:
```tsx
import { isEditableTarget } from '@/lib/is-editable-target';
```

- [ ] **Step 6: Verify sidebar tests + typecheck still pass**

Run: `cd nexvert-portal && pnpm typecheck && pnpm vitest run src/hooks/__tests__/useSidebarSearch.test.ts`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
cd nexvert-portal
git add src/lib/is-editable-target.ts src/lib/__tests__/is-editable-target.test.ts src/components/layout/sidebar/SearchInput.tsx
git commit -m "refactor(search): extract shared isEditableTarget util"
```

---

## Task 3: `global-search-fuse.ts` — types, flatten, Fuse builder

**Files:**
- Create: `src/lib/global-search-fuse.ts`
- Create: `src/lib/__tests__/global-search-fuse.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/lib/__tests__/global-search-fuse.test.ts`:
```ts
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd nexvert-portal && pnpm vitest run src/lib/__tests__/global-search-fuse.test.ts`
Expected: FAIL — cannot resolve `@/lib/global-search-fuse`.

- [ ] **Step 3: Implement**

Create `src/lib/global-search-fuse.ts`:
```ts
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
  return line.trim();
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd nexvert-portal && pnpm vitest run src/lib/__tests__/global-search-fuse.test.ts`
Expected: PASS. If "ranks name above description" is flaky, adjust the `summar` fixture only — do not loosen weights.

- [ ] **Step 5: Commit**

```bash
cd nexvert-portal
git add src/lib/global-search-fuse.ts src/lib/__tests__/global-search-fuse.test.ts
git commit -m "feat(search): add tool catalog flatten + fuse.js index builder"
```

---

## Task 4: `recentToolsStore` — last-5 opened tools

**Files:**
- Create: `src/stores/recentToolsStore.ts`
- Create: `src/stores/__tests__/recentToolsStore.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/stores/__tests__/recentToolsStore.test.ts`:
```ts
import { describe, it, expect, beforeEach } from 'vitest';
import { useRecentToolsStore, RECENT_TOOLS_LIMIT } from '@/stores/recentToolsStore';

beforeEach(() => {
  localStorage.clear();
  useRecentToolsStore.setState({ recentToolIds: [] });
});

describe('recentToolsStore', () => {
  it('records a tool id at the front', () => {
    useRecentToolsStore.getState().recordToolOpen('a');
    expect(useRecentToolsStore.getState().recentToolIds).toEqual(['a']);
  });
  it('moves an already-recorded id to the front (dedupe)', () => {
    const { recordToolOpen } = useRecentToolsStore.getState();
    recordToolOpen('a');
    recordToolOpen('b');
    recordToolOpen('a');
    expect(useRecentToolsStore.getState().recentToolIds).toEqual(['a', 'b']);
  });
  it(`caps the list at ${RECENT_TOOLS_LIMIT}`, () => {
    const { recordToolOpen } = useRecentToolsStore.getState();
    for (let i = 0; i < RECENT_TOOLS_LIMIT + 3; i++) recordToolOpen(`t${i}`);
    const ids = useRecentToolsStore.getState().recentToolIds;
    expect(ids).toHaveLength(RECENT_TOOLS_LIMIT);
    expect(ids[0]).toBe(`t${RECENT_TOOLS_LIMIT + 2}`);
  });
  it('ignores empty ids', () => {
    useRecentToolsStore.getState().recordToolOpen('');
    expect(useRecentToolsStore.getState().recentToolIds).toEqual([]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd nexvert-portal && pnpm vitest run src/stores/__tests__/recentToolsStore.test.ts`
Expected: FAIL — cannot resolve `@/stores/recentToolsStore`.

- [ ] **Step 3: Implement (mirror sidebarStore persist conventions)**

Create `src/stores/recentToolsStore.ts`:
```ts
// Recent tools store — backs the global-search empty state "Recently used"
// section. Persists the last N opened tool ids (newest-first, deduped) to
// localStorage so the working set survives reloads and works for anonymous
// users (no backend coupling). Mirrors the persist/version/merge hardening
// of sidebarStore (reuse-map risk #7: hydration must never crash).

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export const RECENT_TOOLS_LIMIT = 5;
const STORAGE_KEY = 'nexvert-recent-tools-v1';
const PERSIST_VERSION = 1;

interface RecentToolsState {
  /** Tool ids, newest first. Deduped, capped at RECENT_TOOLS_LIMIT. */
  recentToolIds: string[];
  /** Record a tool as just-opened (front of list, deduped, capped). */
  recordToolOpen: (toolId: string) => void;
  /** Clear all recents (settings affordance later). */
  clearRecents: () => void;
}

function salvageIds(payload: unknown): string[] {
  const ids = (payload as { recentToolIds?: unknown } | null)?.recentToolIds;
  if (!Array.isArray(ids)) return [];
  return ids.filter((s): s is string => typeof s === 'string').slice(0, RECENT_TOOLS_LIMIT);
}

export const useRecentToolsStore = create<RecentToolsState>()(
  persist(
    (set) => ({
      recentToolIds: [],
      recordToolOpen: (toolId) =>
        set((s) => {
          if (!toolId) return s;
          const next = [toolId, ...s.recentToolIds.filter((id) => id !== toolId)].slice(0, RECENT_TOOLS_LIMIT);
          return { recentToolIds: next };
        }),
      clearRecents: () => set({ recentToolIds: [] }),
    }),
    {
      name: STORAGE_KEY,
      version: PERSIST_VERSION,
      partialize: (state) => ({ recentToolIds: state.recentToolIds }),
      migrate: (persisted) => ({ recentToolIds: salvageIds(persisted) }),
      merge: (persisted, current) => ({ ...current, recentToolIds: salvageIds(persisted) }),
    },
  ),
);
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd nexvert-portal && pnpm vitest run src/stores/__tests__/recentToolsStore.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
cd nexvert-portal
git add src/stores/recentToolsStore.ts src/stores/__tests__/recentToolsStore.test.ts
git commit -m "feat(search): add recentToolsStore (last-5 opened, persisted)"
```

---

## Task 5: `useToolSearchIndex` hook

**Files:**
- Create: `src/hooks/useToolSearchIndex.ts`
- Create: `src/hooks/__tests__/useToolSearchIndex.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/hooks/__tests__/useToolSearchIndex.test.ts`:
```ts
import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { UseQueryResult } from '@tanstack/react-query';
import type { PublicCategory } from '@/hooks/useToolsCatalog';

const catalog: PublicCategory[] = [
  {
    id: 'c1', slug: 'text', name: 'Text', icon: null, description: null, sort_order: 0, is_active: true, metadata: null,
    tools: [
      { id: 't1', slug: 'slugify', category_id: 'c1', name: 'Text to Slug', description_md: 'Slugify.', input_type: 'text', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 0, is_active: true },
    ],
  },
];

vi.mock('@/hooks/useToolsCatalog', async (orig) => {
  const actual = await orig<typeof import('@/hooks/useToolsCatalog')>();
  return { ...actual, useToolsCatalog: vi.fn() };
});

import { useToolsCatalog } from '@/hooks/useToolsCatalog';
import { useToolSearchIndex } from '@/hooks/useToolSearchIndex';

function asResult(data: PublicCategory[] | undefined): UseQueryResult<PublicCategory[], Error> {
  return { data, isLoading: false, isError: false } as unknown as UseQueryResult<PublicCategory[], Error>;
}

describe('useToolSearchIndex', () => {
  it('returns flattened tools + a working fuse instance', () => {
    vi.mocked(useToolsCatalog).mockReturnValue(asResult(catalog));
    const { result } = renderHook(() => useToolSearchIndex());
    expect(result.current.tools).toHaveLength(1);
    expect(result.current.fuse.search('slug').map((r) => r.item.id)).toContain('t1');
    expect(result.current.byId.get('t1')?.name).toBe('Text to Slug');
  });
  it('returns an empty index when the catalog is undefined', () => {
    vi.mocked(useToolsCatalog).mockReturnValue(asResult(undefined));
    const { result } = renderHook(() => useToolSearchIndex());
    expect(result.current.tools).toEqual([]);
    expect(result.current.fuse.search('x')).toEqual([]);
  });
  it('memoizes the fuse instance across re-renders with the same catalog', () => {
    vi.mocked(useToolsCatalog).mockReturnValue(asResult(catalog));
    const { result, rerender } = renderHook(() => useToolSearchIndex());
    const first = result.current.fuse;
    rerender();
    expect(result.current.fuse).toBe(first);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd nexvert-portal && pnpm vitest run src/hooks/__tests__/useToolSearchIndex.test.ts`
Expected: FAIL — cannot resolve `@/hooks/useToolSearchIndex`.

- [ ] **Step 3: Implement**

Create `src/hooks/useToolSearchIndex.ts`:
```ts
// useToolSearchIndex — bridges useToolsCatalog → a memoized search index.
//
// Builds the flat SearchableTool[] + fuse.js instance + an id→tool Map once
// per catalog identity (NOT per keystroke). Also surfaces query
// loading/error so the search UI can render the right state.

import { useMemo } from 'react';
import { useToolsCatalog } from '@/hooks/useToolsCatalog';
import { flattenCatalog, createToolFuse, type SearchableTool } from '@/lib/global-search-fuse';
import type Fuse from 'fuse.js';

export interface ToolSearchIndex {
  tools: SearchableTool[];
  fuse: Fuse<SearchableTool>;
  byId: Map<string, SearchableTool>;
  isLoading: boolean;
  isError: boolean;
  refetch: () => void;
}

export function useToolSearchIndex(): ToolSearchIndex {
  const query = useToolsCatalog();
  const categories = query.data;

  const { tools, fuse, byId } = useMemo(() => {
    const flat = flattenCatalog(categories);
    return {
      tools: flat,
      fuse: createToolFuse(flat),
      byId: new Map(flat.map((t) => [t.id, t])),
    };
  }, [categories]);

  return {
    tools,
    fuse,
    byId,
    isLoading: query.isLoading,
    isError: query.isError,
    refetch: () => void query.refetch(),
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd nexvert-portal && pnpm vitest run src/hooks/__tests__/useToolSearchIndex.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
cd nexvert-portal
git add src/hooks/useToolSearchIndex.ts src/hooks/__tests__/useToolSearchIndex.test.ts
git commit -m "feat(search): add useToolSearchIndex memoized index hook"
```

---

## Task 6: View types

**Files:**
- Create: `src/components/layout/header/GlobalSearch/types.ts`

- [ ] **Step 1: Create the shared types (no test — types only)**

Create `src/components/layout/header/GlobalSearch/types.ts`:
```ts
import type { SearchableTool } from '@/lib/global-search-fuse';

/** 'all' searches every category; otherwise the selected category id. */
export type SearchScope = 'all' | string;

/** Results for one category, capped + flagged when truncated. */
export interface ResultGroup {
  categoryId: string;
  categorySlug: string;
  categoryName: string;
  categoryIcon: string | null;
  tools: SearchableTool[];
  totalCount: number;
  truncated: boolean;
}

/** Empty-state (no query) content. */
export interface EmptyStateSections {
  recent: SearchableTool[];
  featured: SearchableTool[];
  ai: SearchableTool[];
}
```

- [ ] **Step 2: Verify typecheck**

Run: `cd nexvert-portal && pnpm typecheck`
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
cd nexvert-portal
git add src/components/layout/header/GlobalSearch/types.ts
git commit -m "feat(search): add global search view types"
```

---

## Task 7: `useGlobalSearch` hook

**Files:**
- Create: `src/hooks/useGlobalSearch.ts`
- Create: `src/hooks/__tests__/useGlobalSearch.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/hooks/__tests__/useGlobalSearch.test.ts`:
```ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { PublicCategory } from '@/hooks/useToolsCatalog';

const catalog: PublicCategory[] = [
  {
    id: 'c-json', slug: 'json-data', name: 'JSON & Data', icon: 'Braces', description: null, sort_order: 0, is_active: true, metadata: null,
    tools: [
      { id: 't1', slug: 'json-to-csv', category_id: 'c-json', name: 'JSON to CSV', description_md: 'Convert.', input_type: 'json', output_type: 'csv', plan_gate: 'free', metadata: { keywords: ['convert'] }, sort_order: 0, is_active: true },
      { id: 't2', slug: 'json-minify', category_id: 'c-json', name: 'JSON Minify', description_md: 'Minify.', input_type: 'json', output_type: 'json', plan_gate: 'pro', metadata: { featured: true }, sort_order: 1, is_active: true },
    ],
  },
  {
    id: 'c-ai', slug: 'ai', name: 'AI Tools', icon: 'Sparkles', description: null, sort_order: 1, is_active: true, metadata: null,
    tools: [
      { id: 't3', slug: 'ai-json', category_id: 'c-ai', name: 'AI JSON Fixer', description_md: 'Fix JSON with AI.', input_type: 'json', output_type: 'json', plan_gate: 'free', metadata: null, sort_order: 0, is_active: true },
    ],
  },
];

vi.mock('@/hooks/useToolsCatalog', async (orig) => {
  const actual = await orig<typeof import('@/hooks/useToolsCatalog')>();
  return { ...actual, useToolsCatalog: vi.fn(() => ({ data: catalog, isLoading: false, isError: false, refetch: vi.fn() })) };
});

import { useGlobalSearch } from '@/hooks/useGlobalSearch';
import { useRecentToolsStore } from '@/stores/recentToolsStore';

beforeEach(() => {
  vi.useRealTimers();
  localStorage.clear();
  useRecentToolsStore.setState({ recentToolIds: [] });
});

describe('useGlobalSearch', () => {
  it('empty query → empty-state sections (featured, ai, recent)', () => {
    useRecentToolsStore.setState({ recentToolIds: ['t1'] });
    const { result } = renderHook(() => useGlobalSearch());
    expect(result.current.isSearching).toBe(false);
    expect(result.current.empty.featured.map((t) => t.id)).toEqual(['t2']);
    expect(result.current.empty.ai.map((t) => t.id)).toEqual(['t3']);
    expect(result.current.empty.recent.map((t) => t.id)).toEqual(['t1']);
  });

  it('typing (debounced) produces category-grouped results', async () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useGlobalSearch());
    act(() => result.current.setQuery('json'));
    act(() => vi.advanceTimersByTime(160));
    expect(result.current.isSearching).toBe(true);
    const groupNames = result.current.groups.map((g) => g.categoryName);
    expect(groupNames).toContain('JSON & Data');
    const jsonGroup = result.current.groups.find((g) => g.categoryName === 'JSON & Data')!;
    expect(jsonGroup.tools.map((t) => t.id)).toContain('t1');
  });

  it('scope restricts results to one category', async () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useGlobalSearch());
    act(() => result.current.setScope('c-ai'));
    act(() => result.current.setQuery('json'));
    act(() => vi.advanceTimersByTime(160));
    const ids = result.current.groups.flatMap((g) => g.tools.map((t) => t.id));
    expect(ids).toEqual(['t3']);
  });

  it('zero matches → empty groups + suggestion categories', async () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useGlobalSearch());
    act(() => result.current.setQuery('zzzzzzz'));
    act(() => vi.advanceTimersByTime(160));
    expect(result.current.groups).toEqual([]);
    expect(result.current.suggestions.length).toBeGreaterThan(0);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd nexvert-portal && pnpm vitest run src/hooks/__tests__/useGlobalSearch.test.ts`
Expected: FAIL — cannot resolve `@/hooks/useGlobalSearch`.

- [ ] **Step 3: Implement**

Create `src/hooks/useGlobalSearch.ts`:
```ts
// useGlobalSearch — the stateful search controller for the header.
//
// Owns the transient { query, scope } state, debounces the query (150ms),
// runs the memoized fuse index, scopes + groups + caps results, and derives
// the empty-state sections (recent/featured/ai) and zero-match suggestions.

import { useMemo, useState } from 'react';
import { useDebounce } from '@/hooks/useDebounce';
import { useToolSearchIndex } from '@/hooks/useToolSearchIndex';
import { useRecentToolsStore } from '@/stores/recentToolsStore';
import type { SearchableTool } from '@/lib/global-search-fuse';
import type { EmptyStateSections, ResultGroup, SearchScope } from '@/components/layout/header/GlobalSearch/types';

const SEARCH_DEBOUNCE_MS = 150;
const MAX_PER_GROUP = 8;
const MAX_EMPTY_SECTION = 5;
const MAX_SUGGESTIONS = 3;

export interface CategoryOption {
  id: string;
  name: string;
  icon: string | null;
}

export interface GlobalSearchResult {
  query: string;
  setQuery: (q: string) => void;
  scope: SearchScope;
  setScope: (s: SearchScope) => void;
  isSearching: boolean;
  isLoading: boolean;
  isError: boolean;
  refetch: () => void;
  /** Distinct categories present in the index, for the scope dropdown. */
  categoryOptions: CategoryOption[];
  /** Total active-tool count, for the placeholder. */
  toolCount: number;
  groups: ResultGroup[];
  empty: EmptyStateSections;
  /** Nearby categories suggested on zero matches. */
  suggestions: CategoryOption[];
  reset: () => void;
}

export function useGlobalSearch(): GlobalSearchResult {
  const { tools, fuse, byId, isLoading, isError, refetch } = useToolSearchIndex();
  const recentToolIds = useRecentToolsStore((s) => s.recentToolIds);

  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<SearchScope>('all');
  const debouncedQuery = useDebounce(query, SEARCH_DEBOUNCE_MS);
  const normalized = debouncedQuery.trim();
  const isSearching = normalized.length > 0;

  const categoryOptions = useMemo<CategoryOption[]>(() => {
    const seen = new Map<string, CategoryOption>();
    for (const t of tools) {
      if (!seen.has(t.categoryId)) seen.set(t.categoryId, { id: t.categoryId, name: t.categoryName, icon: t.icon ?? null });
    }
    return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [tools]);

  const groups = useMemo<ResultGroup[]>(() => {
    if (!isSearching) return [];
    const ranked = fuse.search(normalized).map((r) => r.item);
    const scoped = scope === 'all' ? ranked : ranked.filter((t) => t.categoryId === scope);

    const byCategory = new Map<string, SearchableTool[]>();
    for (const t of scoped) {
      const arr = byCategory.get(t.categoryId) ?? [];
      arr.push(t);
      byCategory.set(t.categoryId, arr);
    }
    const out: ResultGroup[] = [];
    for (const [categoryId, all] of byCategory) {
      const head = all[0];
      out.push({
        categoryId,
        categorySlug: head.categorySlug,
        categoryName: head.categoryName,
        categoryIcon: head.icon ?? null,
        tools: all.slice(0, MAX_PER_GROUP),
        totalCount: all.length,
        truncated: all.length > MAX_PER_GROUP,
      });
    }
    // Groups keep fuse's relevance order (first appearance = best score).
    return out;
  }, [fuse, isSearching, normalized, scope]);

  const empty = useMemo<EmptyStateSections>(() => {
    const recent = recentToolIds.map((id) => byId.get(id)).filter((t): t is SearchableTool => Boolean(t)).slice(0, MAX_EMPTY_SECTION);
    const featured = tools.filter((t) => t.featured).slice(0, MAX_EMPTY_SECTION);
    const ai = tools.filter((t) => t.isAi).slice(0, MAX_EMPTY_SECTION);
    return { recent, featured, ai };
  }, [recentToolIds, byId, tools]);

  const suggestions = useMemo<CategoryOption[]>(
    () => (isSearching && groups.length === 0 ? categoryOptions.slice(0, MAX_SUGGESTIONS) : []),
    [isSearching, groups.length, categoryOptions],
  );

  return {
    query,
    setQuery,
    scope,
    setScope,
    isSearching,
    isLoading,
    isError,
    refetch,
    categoryOptions,
    toolCount: tools.length,
    groups,
    empty,
    suggestions,
    reset: () => {
      setQuery('');
      setScope('all');
    },
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd nexvert-portal && pnpm vitest run src/hooks/__tests__/useGlobalSearch.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
cd nexvert-portal
git add src/hooks/useGlobalSearch.ts src/hooks/__tests__/useGlobalSearch.test.ts
git commit -m "feat(search): add useGlobalSearch controller hook"
```

---

## Task 8: `ResultRow` component

**Files:**
- Create: `src/components/layout/header/GlobalSearch/ResultRow.tsx`
- Create: `src/components/layout/header/GlobalSearch/__tests__/ResultRow.test.tsx`

- [ ] **Step 1: Write the failing test**

Create `src/components/layout/header/GlobalSearch/__tests__/ResultRow.test.tsx`:
```tsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Command, CommandList } from '@/components/ui/command';
import { ResultRow } from '@/components/layout/header/GlobalSearch/ResultRow';
import type { SearchableTool } from '@/lib/global-search-fuse';

function tool(overrides: Partial<SearchableTool> = {}): SearchableTool {
  return {
    id: 't1', slug: 'json-to-csv', name: 'JSON to CSV', categoryId: 'c1', categorySlug: 'json-data',
    categoryName: 'JSON & Data', descriptionFirstLine: 'Convert JSON to CSV.', keywords: [], aliases: [],
    planGate: 'free', comingSoon: false, isAi: false, featured: false, icon: null, ...overrides,
  };
}

function renderRow(t: SearchableTool, onSelect = vi.fn()) {
  render(
    <Command shouldFilter={false}>
      <CommandList>
        <ResultRow tool={t} query="json" onSelect={onSelect} />
      </CommandList>
    </Command>,
  );
  return onSelect;
}

describe('ResultRow', () => {
  it('renders the tool name and description', () => {
    renderRow(tool());
    expect(screen.getByText('Convert JSON to CSV.')).toBeInTheDocument();
    expect(screen.getByText(/CSV/)).toBeInTheDocument();
  });
  it('shows a Pro badge for pro-gated tools', () => {
    renderRow(tool({ planGate: 'pro' }));
    expect(screen.getByLabelText('Pro tool')).toBeInTheDocument();
  });
  it('shows a Soon badge and is non-interactive for coming-soon tools', async () => {
    const onSelect = renderRow(tool({ comingSoon: true }));
    expect(screen.getByLabelText('Coming soon')).toBeInTheDocument();
    const item = screen.getByRole('option');
    expect(item).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(item);
    expect(onSelect).not.toHaveBeenCalled();
  });
  it('calls onSelect with the tool when an active row is clicked', async () => {
    const onSelect = renderRow(tool());
    await userEvent.click(screen.getByRole('option'));
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 't1' }));
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd nexvert-portal && pnpm vitest run src/components/layout/header/GlobalSearch/__tests__/ResultRow.test.tsx`
Expected: FAIL — cannot resolve `ResultRow`.

- [ ] **Step 3: Implement (reuse ToolBadges + resolveIcon; highlight via substring segmenter)**

Create `src/components/layout/header/GlobalSearch/ResultRow.tsx`:
```tsx
// One search-result row. Reuses the sidebar's resolveIcon + badge styling so
// results read identically to the nav. Coming-soon rows are inert (cmdk
// `disabled`, aria-disabled, click no-op). The matched run of the name is
// wrapped in <mark> via a plain substring segmenter (XSS-safe, no innerHTML).

import { CommandItem } from '@/components/ui/command';
import { resolveIcon } from '@/lib/lucide-icons';
import { ProBadge, SoonBadge } from '@/components/layout/sidebar/Badges';
import { Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { SearchableTool } from '@/lib/global-search-fuse';

function segments(text: string, query: string): Array<{ text: string; match: boolean }> {
  const q = query.trim().toLowerCase();
  if (!q) return [{ text, match: false }];
  const idx = text.toLowerCase().indexOf(q);
  if (idx === -1) return [{ text, match: false }];
  const out: Array<{ text: string; match: boolean }> = [];
  if (idx > 0) out.push({ text: text.slice(0, idx), match: false });
  out.push({ text: text.slice(idx, idx + q.length), match: true });
  if (idx + q.length < text.length) out.push({ text: text.slice(idx + q.length), match: false });
  return out;
}

interface ResultRowProps {
  tool: SearchableTool;
  query: string;
  onSelect: (tool: SearchableTool) => void;
}

export function ResultRow({ tool, query, onSelect }: ResultRowProps) {
  const Icon = resolveIcon(tool.icon);
  const parts = segments(tool.name, query);
  return (
    <CommandItem
      // cmdk uses `value` for its own bookkeeping; keep it unique per tool.
      value={`${tool.id}::${tool.name}`}
      disabled={tool.comingSoon}
      onSelect={() => {
        if (tool.comingSoon) return;
        onSelect(tool);
      }}
      className={cn(tool.comingSoon && 'opacity-60')}
    >
      <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      {tool.isAi ? <Sparkles className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" /> : null}
      <span className="flex min-w-0 flex-col">
        <span className="truncate font-medium">
          {parts.map((p, i) =>
            p.match ? (
              <mark key={i} className="rounded-[2px] bg-primary/20 text-inherit">{p.text}</mark>
            ) : (
              <span key={i}>{p.text}</span>
            ),
          )}
        </span>
        {tool.descriptionFirstLine ? (
          <span className="truncate text-xs text-muted-foreground">{tool.descriptionFirstLine}</span>
        ) : null}
      </span>
      <span className="ml-auto flex shrink-0 items-center gap-1">
        {!tool.comingSoon && tool.planGate !== 'free' ? <ProBadge /> : null}
        {tool.comingSoon ? <SoonBadge /> : null}
      </span>
    </CommandItem>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd nexvert-portal && pnpm vitest run src/components/layout/header/GlobalSearch/__tests__/ResultRow.test.tsx`
Expected: PASS (4 tests). Note: cmdk renders items with `role="option"`; the disabled item carries `aria-disabled="true"`.

- [ ] **Step 5: Commit**

```bash
cd nexvert-portal
git add src/components/layout/header/GlobalSearch/ResultRow.tsx src/components/layout/header/GlobalSearch/__tests__/ResultRow.test.tsx
git commit -m "feat(search): add ResultRow component"
```

---

## Task 9: `EmptyState` component

**Files:**
- Create: `src/components/layout/header/GlobalSearch/EmptyState.tsx`
- Create: `src/components/layout/header/GlobalSearch/__tests__/EmptyState.test.tsx`

- [ ] **Step 1: Write the failing test**

Create `src/components/layout/header/GlobalSearch/__tests__/EmptyState.test.tsx`:
```tsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Command, CommandList } from '@/components/ui/command';
import { EmptyState } from '@/components/layout/header/GlobalSearch/EmptyState';
import type { SearchableTool } from '@/lib/global-search-fuse';

function tool(id: string, over: Partial<SearchableTool> = {}): SearchableTool {
  return {
    id, slug: id, name: `Tool ${id}`, categoryId: 'c1', categorySlug: 'cat', categoryName: 'Cat',
    descriptionFirstLine: '', keywords: [], aliases: [], planGate: 'free', comingSoon: false, isAi: false, featured: false, icon: null, ...over,
  };
}

function renderEmpty(sections: { recent: SearchableTool[]; featured: SearchableTool[]; ai: SearchableTool[] }) {
  render(
    <MemoryRouter>
      <Command shouldFilter={false}>
        <CommandList>
          <EmptyState sections={sections} query="" onSelect={vi.fn()} />
        </CommandList>
      </Command>
    </MemoryRouter>,
  );
}

describe('EmptyState', () => {
  it('renders only non-empty sections with their headings', () => {
    renderEmpty({ recent: [tool('a')], featured: [], ai: [tool('b', { isAi: true })] });
    expect(screen.getByText('Recently used')).toBeInTheDocument();
    expect(screen.getByText('AI tools')).toBeInTheDocument();
    expect(screen.queryByText('Featured')).not.toBeInTheDocument();
  });
  it('always renders the "View all tools" link', () => {
    renderEmpty({ recent: [], featured: [], ai: [] });
    expect(screen.getByRole('option', { name: /View all tools/i })).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd nexvert-portal && pnpm vitest run src/components/layout/header/GlobalSearch/__tests__/EmptyState.test.tsx`
Expected: FAIL — cannot resolve `EmptyState`.

- [ ] **Step 3: Implement**

Create `src/components/layout/header/GlobalSearch/EmptyState.tsx`:
```tsx
// Empty state (focused, no query): Recently used · Featured · AI tools, each
// a cmdk group of ResultRows, plus a "View all tools" navigation item.

import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight } from 'lucide-react';
import { CommandGroup, CommandItem } from '@/components/ui/command';
import { ResultRow } from './ResultRow';
import type { EmptyStateSections } from './types';
import type { SearchableTool } from '@/lib/global-search-fuse';

interface EmptyStateProps {
  sections: EmptyStateSections;
  query: string;
  onSelect: (tool: SearchableTool) => void;
}

export function EmptyState({ sections, query, onSelect }: EmptyStateProps) {
  const { t } = useTranslation(['nav']);
  const navigate = useNavigate();

  const blocks: Array<{ key: string; heading: string; tools: SearchableTool[] }> = [
    { key: 'recent', heading: t('nav:search.section_recent', { defaultValue: 'Recently used' }), tools: sections.recent },
    { key: 'featured', heading: t('nav:search.section_featured', { defaultValue: 'Featured' }), tools: sections.featured },
    { key: 'ai', heading: t('nav:search.section_ai', { defaultValue: 'AI tools' }), tools: sections.ai },
  ];

  return (
    <>
      {blocks
        .filter((b) => b.tools.length > 0)
        .map((b) => (
          <CommandGroup key={b.key} heading={b.heading}>
            {b.tools.map((tool) => (
              <ResultRow key={`${b.key}-${tool.id}`} tool={tool} query={query} onSelect={onSelect} />
            ))}
          </CommandGroup>
        ))}
      <CommandGroup>
        <CommandItem value="__view_all_tools__" onSelect={() => navigate('/tools')}>
          <ArrowRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <span>{t('nav:search.view_all_tools', { defaultValue: 'View all tools' })}</span>
        </CommandItem>
      </CommandGroup>
    </>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd nexvert-portal && pnpm vitest run src/components/layout/header/GlobalSearch/__tests__/EmptyState.test.tsx`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
cd nexvert-portal
git add src/components/layout/header/GlobalSearch/EmptyState.tsx src/components/layout/header/GlobalSearch/__tests__/EmptyState.test.tsx
git commit -m "feat(search): add EmptyState component"
```

---

## Task 10: `SearchResults` component (state dispatcher)

**Files:**
- Create: `src/components/layout/header/GlobalSearch/SearchResults.tsx`
- Create: `src/components/layout/header/GlobalSearch/__tests__/SearchResults.test.tsx`

- [ ] **Step 1: Write the failing test**

Create `src/components/layout/header/GlobalSearch/__tests__/SearchResults.test.tsx`:
```tsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Command, CommandList } from '@/components/ui/command';
import { SearchResults } from '@/components/layout/header/GlobalSearch/SearchResults';
import type { GlobalSearchResult } from '@/hooks/useGlobalSearch';

function baseState(over: Partial<GlobalSearchResult> = {}): GlobalSearchResult {
  return {
    query: '', setQuery: vi.fn(), scope: 'all', setScope: vi.fn(), isSearching: false,
    isLoading: false, isError: false, refetch: vi.fn(), categoryOptions: [], toolCount: 0,
    groups: [], empty: { recent: [], featured: [], ai: [] }, suggestions: [], reset: vi.fn(), ...over,
  };
}

function renderResults(state: GlobalSearchResult) {
  render(
    <MemoryRouter>
      <Command shouldFilter={false}>
        <CommandList>
          <SearchResults state={state} onSelect={vi.fn()} />
        </CommandList>
      </Command>
    </MemoryRouter>,
  );
}

describe('SearchResults', () => {
  it('shows the error state with a retry button', () => {
    renderResults(baseState({ isError: true }));
    expect(screen.getByText("Couldn't load tools.")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Retry/i })).toBeInTheDocument();
  });
  it('shows the loading state', () => {
    renderResults(baseState({ isLoading: true }));
    expect(screen.getByText('Loading tools…')).toBeInTheDocument();
  });
  it('shows the empty state when not searching', () => {
    renderResults(baseState({ isSearching: false }));
    expect(screen.getByRole('option', { name: /View all tools/i })).toBeInTheDocument();
  });
  it('shows the zero-match copy when searching with no groups', () => {
    renderResults(baseState({ isSearching: true, query: 'zzz', groups: [], suggestions: [{ id: 'c1', name: 'JSON & Data', icon: null }] }));
    expect(screen.getByText(/No tools match/)).toBeInTheDocument();
    expect(screen.getByText('JSON & Data')).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd nexvert-portal && pnpm vitest run src/components/layout/header/GlobalSearch/__tests__/SearchResults.test.tsx`
Expected: FAIL — cannot resolve `SearchResults`.

- [ ] **Step 3: Implement**

Create `src/components/layout/header/GlobalSearch/SearchResults.tsx`:
```tsx
// SearchResults — picks the right view for the current state: loading,
// error (+retry), empty (no query), zero-match (+suggestion chips), or the
// category-grouped result list with "View all in <Category>" links.

import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, RefreshCw } from 'lucide-react';
import { resolveIcon } from '@/lib/lucide-icons';
import { CommandGroup, CommandItem } from '@/components/ui/command';
import { Button } from '@/components/ui/button';
import { ResultRow } from './ResultRow';
import { EmptyState } from './EmptyState';
import type { GlobalSearchResult } from '@/hooks/useGlobalSearch';
import type { SearchableTool } from '@/lib/global-search-fuse';

interface SearchResultsProps {
  state: GlobalSearchResult;
  onSelect: (tool: SearchableTool) => void;
}

export function SearchResults({ state, onSelect }: SearchResultsProps) {
  const { t } = useTranslation(['nav']);
  const navigate = useNavigate();

  if (state.isError) {
    return (
      <div className="flex flex-col items-center gap-3 px-4 py-8 text-sm">
        <p className="text-muted-foreground">{t('nav:search.error_title', { defaultValue: "Couldn't load tools." })}</p>
        <Button variant="outline" size="sm" onClick={() => state.refetch()}>
          <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
          {t('nav:search.error_retry', { defaultValue: 'Retry' })}
        </Button>
      </div>
    );
  }

  if (state.isLoading) {
    return (
      <div className="px-4 py-8 text-center text-sm text-muted-foreground">
        {t('nav:search.loading', { defaultValue: 'Loading tools…' })}
      </div>
    );
  }

  if (!state.isSearching) {
    return <EmptyState sections={state.empty} query="" onSelect={onSelect} />;
  }

  if (state.groups.length === 0) {
    return (
      <div className="px-4 py-8 text-sm">
        <p className="text-foreground">{t('nav:search.no_results', { defaultValue: 'No tools match "{{query}}".', query: state.query })}</p>
        {state.suggestions.length > 0 ? (
          <>
            <p className="mt-3 text-xs text-muted-foreground">
              {t('nav:search.no_results_hint', { defaultValue: 'Try a broader term or browse a category:' })}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {state.suggestions.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="rounded-full border border-border px-3 py-1 text-xs hover:bg-accent"
                  onClick={() => navigate(`/tools`)}
                >
                  {c.name}
                </button>
              ))}
            </div>
          </>
        ) : null}
      </div>
    );
  }

  return (
    <>
      {state.groups.map((group) => {
        const GroupIcon = resolveIcon(group.categoryIcon);
        return (
          <CommandGroup
            key={group.categoryId}
            heading={`${group.categoryName} · ${t('nav:search.group_count', { defaultValue: '{{count}} results', count: group.totalCount })}`}
          >
            <div className="sr-only">
              <GroupIcon aria-hidden="true" />
            </div>
            {group.tools.map((tool) => (
              <ResultRow key={tool.id} tool={tool} query={state.query} onSelect={onSelect} />
            ))}
            {group.truncated ? (
              <CommandItem
                value={`__view_all_${group.categorySlug}__`}
                onSelect={() => navigate(`/tools/${group.categorySlug}`)}
              >
                <ArrowRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                <span>{t('nav:search.view_all_in', { defaultValue: 'View all in {{category}}', category: group.categoryName })}</span>
              </CommandItem>
            ) : null}
          </CommandGroup>
        );
      })}
    </>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd nexvert-portal && pnpm vitest run src/components/layout/header/GlobalSearch/__tests__/SearchResults.test.tsx`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
cd nexvert-portal
git add src/components/layout/header/GlobalSearch/SearchResults.tsx src/components/layout/header/GlobalSearch/__tests__/SearchResults.test.tsx
git commit -m "feat(search): add SearchResults state dispatcher"
```

---

## Task 11: `CategoryScopeSelect` (Amazon-style scope dropdown)

**Files:**
- Create: `src/components/layout/header/GlobalSearch/CategoryScopeSelect.tsx`
- Create: `src/components/layout/header/GlobalSearch/__tests__/CategoryScopeSelect.test.tsx`

- [ ] **Step 1: Write the failing test**

Create `src/components/layout/header/GlobalSearch/__tests__/CategoryScopeSelect.test.tsx`:
```tsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CategoryScopeSelect } from '@/components/layout/header/GlobalSearch/CategoryScopeSelect';

const options = [
  { id: 'c1', name: 'JSON & Data', icon: null },
  { id: 'c2', name: 'Text', icon: null },
];

describe('CategoryScopeSelect', () => {
  it('defaults to "All categories"', () => {
    render(<CategoryScopeSelect scope="all" options={options} onChange={vi.fn()} />);
    expect(screen.getByRole('combobox')).toHaveTextContent('All categories');
  });
  it('calls onChange with the chosen category id', async () => {
    const onChange = vi.fn();
    render(<CategoryScopeSelect scope="all" options={options} onChange={onChange} />);
    await userEvent.click(screen.getByRole('combobox'));
    await userEvent.click(await screen.findByText('Text'));
    expect(onChange).toHaveBeenCalledWith('c2');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd nexvert-portal && pnpm vitest run src/components/layout/header/GlobalSearch/__tests__/CategoryScopeSelect.test.tsx`
Expected: FAIL — cannot resolve `CategoryScopeSelect`.

- [ ] **Step 3: Implement on the existing shadcn `Select`**

Create `src/components/layout/header/GlobalSearch/CategoryScopeSelect.tsx`:
```tsx
// Amazon-style scope dropdown that sits on the left edge of the search input.
// 'all' searches everything; choosing a category restricts search + results.
// Built on the existing shadcn Select (Radix) primitive.

import { useTranslation } from 'react-i18next';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { CategoryOption } from '@/hooks/useGlobalSearch';
import type { SearchScope } from './types';

interface CategoryScopeSelectProps {
  scope: SearchScope;
  options: CategoryOption[];
  onChange: (scope: SearchScope) => void;
  className?: string;
}

export function CategoryScopeSelect({ scope, options, onChange, className }: CategoryScopeSelectProps) {
  const { t } = useTranslation(['nav']);
  return (
    <Select value={scope} onValueChange={(v) => onChange(v as SearchScope)}>
      <SelectTrigger
        aria-label={t('nav:search.scope_label', { defaultValue: 'Search scope' })}
        className={className}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">{t('nav:search.scope_all', { defaultValue: 'All categories' })}</SelectItem>
        {options.map((o) => (
          <SelectItem key={o.id} value={o.id}>
            {o.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
```

> NOTE for the implementer: the shadcn `Select` renders the trigger with `role="combobox"` and shows the selected item text inside `SelectValue`. Because the default value `"all"` maps to the "All categories" item, `SelectValue` displays "All categories" with no `placeholder` needed.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd nexvert-portal && pnpm vitest run src/components/layout/header/GlobalSearch/__tests__/CategoryScopeSelect.test.tsx`
Expected: PASS (2 tests). If Radix Select's portal/pointer events misbehave under jsdom, the click-to-open assertion may need `{ pointerEventsCheck: 0 }` on `userEvent.setup()` — apply that, do not change the component.

- [ ] **Step 5: Commit**

```bash
cd nexvert-portal
git add src/components/layout/header/GlobalSearch/CategoryScopeSelect.tsx src/components/layout/header/GlobalSearch/__tests__/CategoryScopeSelect.test.tsx
git commit -m "feat(search): add CategoryScopeSelect scope dropdown"
```

---

## Task 12: `GlobalSearch` orchestrator + `SearchTrigger` (desktop) + `MobileSearchModal`

This task assembles the pieces. It is larger; keep the sub-steps tight.

**Files:**
- Create: `src/components/layout/header/GlobalSearch/SearchTrigger.tsx`
- Create: `src/components/layout/header/GlobalSearch/MobileSearchModal.tsx`
- Create: `src/components/layout/header/GlobalSearch/index.tsx`
- Create: `src/components/layout/header/GlobalSearch/__tests__/GlobalSearch.test.tsx`

- [ ] **Step 1: Implement `SearchTrigger` (desktop input shell + shortcuts)**

Create `src/components/layout/header/GlobalSearch/SearchTrigger.tsx`:
```tsx
// Desktop search shell: [ scope ▾ | CommandInput … | ⌘K hint ]. Registers the
// global `/` and ⌘K/Ctrl+K shortcuts (ignored while typing elsewhere).

import { useEffect, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { CommandInput } from '@/components/ui/command';
import { CategoryScopeSelect } from './CategoryScopeSelect';
import { isEditableTarget } from '@/lib/is-editable-target';
import { cn } from '@/lib/utils';
import type { CategoryOption } from '@/hooks/useGlobalSearch';
import type { SearchScope } from './types';

interface SearchTriggerProps {
  query: string;
  onQueryChange: (q: string) => void;
  scope: SearchScope;
  onScopeChange: (s: SearchScope) => void;
  categoryOptions: CategoryOption[];
  toolCount: number;
  onFocus: () => void;
  inputRef: RefObject<HTMLInputElement | null>;
}

export function SearchTrigger({
  query, onQueryChange, scope, onScopeChange, categoryOptions, toolCount, onFocus, inputRef,
}: SearchTriggerProps) {
  const { t } = useTranslation(['nav']);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const isCmdK = (e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K');
      const isSlash = e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey;
      if (!isCmdK && !isSlash) return;
      if (isSlash && isEditableTarget(e.target)) return;
      e.preventDefault();
      inputRef.current?.focus();
      onFocus();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [inputRef, onFocus]);

  return (
    <div className="flex w-full items-center gap-0 rounded-md border border-border bg-background focus-within:ring-2 focus-within:ring-ring">
      <CategoryScopeSelect
        scope={scope}
        options={categoryOptions}
        onChange={onScopeChange}
        className="h-9 w-[150px] shrink-0 rounded-r-none border-0 border-r border-border bg-muted/40 text-xs focus:ring-0"
      />
      <div className="flex flex-1 items-center px-2">
        <CommandInput
          ref={inputRef}
          value={query}
          onValueChange={onQueryChange}
          onFocus={onFocus}
          placeholder={t('nav:search.placeholder', { defaultValue: 'Search {{count}} tools…', count: toolCount })}
          aria-label={t('nav:search.trigger_label', { defaultValue: 'Search tools' })}
          className="h-9"
        />
        <kbd className={cn('ml-2 hidden shrink-0 select-none rounded border border-border bg-muted px-1.5 text-[10px] text-muted-foreground lg:inline-block')}>
          ⌘K
        </kbd>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Implement `MobileSearchModal`**

Create `src/components/layout/header/GlobalSearch/MobileSearchModal.tsx`:
```tsx
// Mobile full-screen search. A search icon button opens a Dialog containing
// the same scope select + CommandInput + SearchResults.

import { useRef } from 'react';
import { Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Dialog, DialogContent, DialogTrigger, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Command, CommandInput, CommandList } from '@/components/ui/command';
import { CategoryScopeSelect } from './CategoryScopeSelect';
import { SearchResults } from './SearchResults';
import type { GlobalSearchResult } from '@/hooks/useGlobalSearch';
import type { SearchableTool } from '@/lib/global-search-fuse';

interface MobileSearchModalProps {
  state: GlobalSearchResult;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (tool: SearchableTool) => void;
}

export function MobileSearchModal({ state, open, onOpenChange, onSelect }: MobileSearchModalProps) {
  const { t } = useTranslation(['nav']);
  const inputRef = useRef<HTMLInputElement | null>(null);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t('nav:search.trigger_label', { defaultValue: 'Search tools' })}>
          <Search className="h-5 w-5" />
        </Button>
      </DialogTrigger>
      <DialogContent className="top-0 left-0 h-[100dvh] w-screen max-w-none translate-x-0 translate-y-0 rounded-none p-0">
        <DialogTitle className="sr-only">{t('nav:search.trigger_label', { defaultValue: 'Search tools' })}</DialogTitle>
        <Command shouldFilter={false} className="h-full">
          <div className="flex items-center gap-2 border-b border-border p-3">
            <CategoryScopeSelect scope={state.scope} options={state.categoryOptions} onChange={state.setScope} className="h-9 w-[130px] shrink-0 text-xs" />
            <CommandInput
              ref={inputRef}
              value={state.query}
              onValueChange={state.setQuery}
              autoFocus
              placeholder={t('nav:search.placeholder', { defaultValue: 'Search {{count}} tools…', count: state.toolCount })}
              className="h-9 flex-1"
            />
          </div>
          <CommandList className="max-h-none flex-1">
            <SearchResults state={state} onSelect={onSelect} />
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
```

- [ ] **Step 3: Implement the orchestrator `index.tsx`**

Create `src/components/layout/header/GlobalSearch/index.tsx`:
```tsx
// GlobalSearch — header tool search orchestrator.
//
// Desktop (≥ lg): inline CommandInput + scope select; results render in an
// absolutely-positioned panel below the input, open on focus and closed on
// blur/Esc/click-outside/navigation. Mobile (< lg): a search icon opens a
// full-screen Dialog. Selecting a tool records it as recent and navigates.

import { useCallback, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Command, CommandList } from '@/components/ui/command';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useGlobalSearch } from '@/hooks/useGlobalSearch';
import { useRecentToolsStore } from '@/stores/recentToolsStore';
import { SearchTrigger } from './SearchTrigger';
import { SearchResults } from './SearchResults';
import { MobileSearchModal } from './MobileSearchModal';
import type { SearchableTool } from '@/lib/global-search-fuse';

export function GlobalSearch() {
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const state = useGlobalSearch();
  const navigate = useNavigate();
  const recordToolOpen = useRecentToolsStore((s) => s.recordToolOpen);

  const [open, setOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const handleSelect = useCallback(
    (tool: SearchableTool) => {
      recordToolOpen(tool.id);
      setOpen(false);
      setMobileOpen(false);
      state.reset();
      navigate(`/tools/${tool.categorySlug}/${tool.slug}`);
    },
    [navigate, recordToolOpen, state],
  );

  if (!isDesktop) {
    return (
      <MobileSearchModal
        state={state}
        open={mobileOpen}
        onOpenChange={(o) => {
          setMobileOpen(o);
          if (!o) state.reset();
        }}
        onSelect={handleSelect}
      />
    );
  }

  return (
    <div
      ref={containerRef}
      className="relative flex-1 max-w-xl"
      onBlur={(e) => {
        // Close only when focus leaves the whole search container.
        if (!containerRef.current?.contains(e.relatedTarget as Node)) setOpen(false);
      }}
    >
      <Command shouldFilter={false} className="overflow-visible bg-transparent">
        <SearchTrigger
          query={state.query}
          onQueryChange={(q) => {
            state.setQuery(q);
            setOpen(true);
          }}
          scope={state.scope}
          onScopeChange={state.setScope}
          categoryOptions={state.categoryOptions}
          toolCount={state.toolCount}
          onFocus={() => setOpen(true)}
          inputRef={inputRef}
        />
        {open ? (
          <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-50 rounded-md border border-border bg-popover shadow-lg motion-reduce:transition-none">
            <CommandList>
              <SearchResults state={state} onSelect={handleSelect} />
            </CommandList>
          </div>
        ) : null}
      </Command>
    </div>
  );
}
```

- [ ] **Step 4: Write the orchestrator integration test**

Create `src/components/layout/header/GlobalSearch/__tests__/GlobalSearch.test.tsx`:
```tsx
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import type { PublicCategory } from '@/hooks/useToolsCatalog';

const navigateMock = vi.fn();
vi.mock('react-router-dom', async (orig) => {
  const actual = await orig<typeof import('react-router-dom')>();
  return { ...actual, useNavigate: () => navigateMock };
});

// Force desktop layout.
vi.mock('@/hooks/useMediaQuery', () => ({ useMediaQuery: () => true }));

const catalog: PublicCategory[] = [
  {
    id: 'c-json', slug: 'json-data', name: 'JSON & Data', icon: 'Braces', description: null, sort_order: 0, is_active: true, metadata: null,
    tools: [
      { id: 't1', slug: 'json-to-csv', category_id: 'c-json', name: 'JSON to CSV', description_md: 'Convert.', input_type: 'json', output_type: 'csv', plan_gate: 'free', metadata: null, sort_order: 0, is_active: true },
    ],
  },
];
vi.mock('@/hooks/useToolsCatalog', async (orig) => {
  const actual = await orig<typeof import('@/hooks/useToolsCatalog')>();
  return { ...actual, useToolsCatalog: () => ({ data: catalog, isLoading: false, isError: false, refetch: vi.fn() }) };
});

import { GlobalSearch } from '@/components/layout/header/GlobalSearch';
import { useRecentToolsStore } from '@/stores/recentToolsStore';

beforeEach(() => {
  navigateMock.mockClear();
  localStorage.clear();
  useRecentToolsStore.setState({ recentToolIds: [] });
});

function renderSearch() {
  render(
    <MemoryRouter>
      <GlobalSearch />
    </MemoryRouter>,
  );
}

describe('GlobalSearch (desktop)', () => {
  it('opens the panel on focus and shows the empty state', async () => {
    renderSearch();
    await userEvent.click(screen.getByLabelText('Search tools'));
    expect(await screen.findByRole('option', { name: /View all tools/i })).toBeInTheDocument();
  });

  it('typing shows results; Enter navigates and records recent', async () => {
    const user = userEvent.setup();
    renderSearch();
    const input = screen.getByLabelText('Search tools');
    await user.click(input);
    await user.type(input, 'json');
    const row = await screen.findByText('JSON to CSV');
    await user.click(row);
    expect(navigateMock).toHaveBeenCalledWith('/tools/json-data/json-to-csv');
    expect(useRecentToolsStore.getState().recentToolIds).toEqual(['t1']);
  });

  it('focuses the input when "/" is pressed', async () => {
    renderSearch();
    await userEvent.keyboard('/');
    expect(screen.getByLabelText('Search tools')).toHaveFocus();
  });
});
```

- [ ] **Step 5: Run the orchestrator + sibling tests**

Run: `cd nexvert-portal && pnpm vitest run src/components/layout/header/GlobalSearch`
Expected: PASS across `ResultRow`, `EmptyState`, `SearchResults`, `CategoryScopeSelect`, and `GlobalSearch`. The debounce in `useGlobalSearch` is 150ms — the typing test relies on real timers via `userEvent`, which advances wall-clock; if it flakes, wrap the result assertion in `await screen.findByText(..., {}, { timeout: 1000 })`.

- [ ] **Step 6: Commit**

```bash
cd nexvert-portal
git add src/components/layout/header/GlobalSearch/SearchTrigger.tsx src/components/layout/header/GlobalSearch/MobileSearchModal.tsx src/components/layout/header/GlobalSearch/index.tsx src/components/layout/header/GlobalSearch/__tests__/GlobalSearch.test.tsx
git commit -m "feat(search): add SearchTrigger, MobileSearchModal, and GlobalSearch orchestrator"
```

---

## Task 13: Mount `GlobalSearch` in the Header

**Files:**
- Modify: `src/components/layout/Header.tsx`

- [ ] **Step 1: Import and render**

In `src/components/layout/Header.tsx`:

1. Add the import alongside the other header imports (after the `Logo` import line):
```tsx
import { GlobalSearch } from './header/GlobalSearch';
```

2. Insert the search between the left logo cluster and the right cluster. After the closing `</div>` of the left cluster (the block containing `<Logo size="md" />`, around line 78) and before the right-cluster comment, add:
```tsx
      {/* Center: global tool search (PRD §8). Inline on desktop; collapses to
          an icon → full-screen modal on mobile via GlobalSearch's own
          responsive switch. Authenticated + anonymous both get search. */}
      <div className="flex flex-1 justify-center px-2 md:px-4">
        <GlobalSearch />
      </div>
```

3. In the right cluster, the leading-edge `SearchInput` comment in the block is now satisfied — leave the cluster contents otherwise unchanged.

- [ ] **Step 2: Typecheck + run the header-adjacent suites**

Run: `cd nexvert-portal && pnpm typecheck && pnpm vitest run src/components/layout`
Expected: PASS. If a pre-existing `Header.test.tsx` snapshot exists and fails on the new node, update the snapshot intentionally (`pnpm vitest run -u src/components/layout`) and eyeball the diff to confirm only the search node was added.

- [ ] **Step 3: Manual smoke (dev server)**

Run: `cd nexvert-portal && pnpm dev`
Then in the browser: header shows the search; `⌘K`/`/` focuses it; typing shows grouped results; the scope dropdown filters; Enter/click navigates; resize < 1024px collapses to the icon → modal.

- [ ] **Step 4: Commit**

```bash
cd nexvert-portal
git add src/components/layout/Header.tsx
git commit -m "feat(search): mount GlobalSearch in the app header"
```

---

## Task 14: End-to-end test (Playwright)

**Files:**
- Create: `tests/e2e/global-search.spec.ts`

> Check existing specs under `tests/e2e/` first for the project's auth/setup helpers and base URL conventions; mirror them. If the catalog requires the dev API, ensure the e2e config starts both the app and `nexvert-backend` (or mock `/api/tools`). The skeleton below assumes an unauthenticated landing route renders the header.

- [ ] **Step 1: Write the e2e spec**

Create `tests/e2e/global-search.spec.ts`:
```ts
import { test, expect } from '@playwright/test';

test.describe('Global tool search', () => {
  test('Cmd+K opens search, typing filters, Enter navigates', async ({ page }) => {
    await page.goto('/');
    await page.keyboard.press('Meta+k');
    const input = page.getByLabel('Search tools');
    await expect(input).toBeFocused();
    await input.fill('json');
    const firstResult = page.getByRole('option').filter({ hasText: /json/i }).first();
    await expect(firstResult).toBeVisible();
    await firstResult.click();
    await expect(page).toHaveURL(/\/tools\/[^/]+\/[^/]+$/);
  });

  test('scope dropdown restricts results to a category', async ({ page }) => {
    await page.goto('/');
    await page.getByLabel('Search tools').click();
    await page.getByRole('combobox', { name: /Search scope/i }).click();
    await page.getByRole('option', { name: /JSON & Data/i }).click();
    await page.getByLabel('Search tools').fill('a');
    // Every visible result group header should be the scoped category.
    const headings = page.locator('[cmdk-group-heading]');
    await expect(headings.first()).toContainText('JSON & Data');
  });
});
```

- [ ] **Step 2: Run the e2e spec**

Run: `cd nexvert-portal && pnpm test:e2e global-search`
Expected: PASS. On a Linux CI without WebKit/meta-key support, use `Control+k` instead of `Meta+k`; adjust the spec to the platform if needed.

- [ ] **Step 3: Commit**

```bash
cd nexvert-portal
git add tests/e2e/global-search.spec.ts
git commit -m "test(search): add global search e2e spec"
```

---

## Task 15: Full verification gate

**Files:** none (verification only)

- [ ] **Step 1: Typecheck**

Run: `cd nexvert-portal && pnpm typecheck`
Expected: PASS.

- [ ] **Step 2: Unit + component suite**

Run: `cd nexvert-portal && pnpm test`
Expected: All green, including the new `global-search-fuse`, `recentToolsStore`, `useToolSearchIndex`, `useGlobalSearch`, `is-editable-target`, and the GlobalSearch component suite.

- [ ] **Step 3: i18n parity (other locales fall back to en-US, but check the linter)**

Run: `cd nexvert-portal && pnpm lint:i18n:gdrive:all || echo 'review parity output'`
Expected: New `search.*` keys exist in en-US; other locales may warn as missing (acceptable — runtime falls back to en-US per PRD-17 §5.5). Add translated stubs only if the parity gate is enforced in CI.

- [ ] **Step 4: Production build**

Run: `cd nexvert-portal && pnpm build`
Expected: `tsc -b` + `vite build` succeed; cmdk + fuse.js bundle without barrel-import warnings.

- [ ] **Step 5: Final commit (if any verification fixes were made)**

```bash
cd nexvert-portal
git add -A
git commit -m "chore(search): verification fixes for global tool search"
```

---

## Self-Review Notes (author)

- **Spec coverage:** §1 placement → Task 13; §2 input/placeholder/⌘K → Task 12 SearchTrigger; §3 dropdown empty/typing/zero → Tasks 9/10; §4 keyboard → cmdk (Task 0) + Task 12 shortcuts; §5/§6 coming-soon/pro → Task 8 ResultRow; §7 mobile → Task 12 MobileSearchModal; category scope (delta) → Tasks 7/11; recents → Tasks 4/7; fuzzy → Task 3. All §13 acceptance items mapped.
- **Type consistency:** `SearchableTool` (Task 3) is the single shared shape; `GlobalSearchResult` (Task 7) is consumed unchanged by `SearchResults`/`MobileSearchModal`/`index`; `CategoryOption` defined in Task 7, imported by Task 11; `SearchScope`/`ResultGroup`/`EmptyStateSections` in Task 6 used everywhere.
- **Known integration risks flagged inline:** Radix Select under jsdom (Task 11 Step 4), debounce vs real-timer flake (Task 12 Step 5), Header snapshot (Task 13 Step 2), meta-key on CI (Task 14 Step 2), i18n parity (Task 15 Step 3). Each has a concrete mitigation that does not alter component behavior.
- **YAGNI:** non-tool "actions", server-side search, and virtualization are explicitly out of scope (spec §11) and have no tasks.
```
