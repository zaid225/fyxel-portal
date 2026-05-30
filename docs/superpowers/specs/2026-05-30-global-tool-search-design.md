# Global Tool Search (Header) — Design Spec

**Date:** 2026-05-30
**Repo:** `nexvert-portal`
**Status:** Approved (brainstorming) → ready for implementation plan
**Source PRD:** `planning/ui-architecture-prd.md` §8 (Global search), §6.3 (sidebar-vs-header split), §22 (fuse.js), §31 (mobile)

---

## 1. Summary

Add an always-visible **global tool search** to the app header — an Amazon-style
search bar with a **category-scope dropdown** on its left edge and **fuzzy
matching** across the full tool catalog. It is the primary *find* surface
(the sidebar remains the *browse* surface, per §6.3).

On desktop it renders inline in the header and opens a wide popover; on mobile
it collapses to an icon that opens a full-screen modal. Opened via click, the
`⌘K`/`Ctrl+K` shortcut, or `/`.

This fulfils the deferred `HeaderSearch` slot documented in
`src/components/layout/Header.tsx` (PRD-15 §6.2 right-cluster order) and the
PRD §8 spec, with one net-new addition beyond §8: the **category-scope
dropdown** (§8 originally specced an unscoped input).

## 2. Locked decisions

| Decision | Choice | Rationale |
|---|---|---|
| Category dropdown | **Scope filter** (Amazon-style) — restricts search + results to the selected category; "All categories" searches everything | True Amazon pattern; user-selected |
| Matching engine | **fuse.js** fuzzy with field weighting + typo tolerance | Matches PRD §22; resolves §8.3 ("substring") vs §22 ("fuse.js") conflict toward fuzzy |
| Recently-used source | New **`recentToolsStore`** (zustand + persist, localStorage, last 5, deduped) | Instant, offline, works for anonymous users; no backend coupling |
| Build scope | **Full §8 + category dropdown** in one pass | User-selected |
| Listbox/keyboard shell | **shadcn `Command` (cmdk)** with `shouldFilter={false}` | PRD §8.8; free roving focus + `aria-activedescendant`; we own ranking via fuse |

## 3. Component & file architecture

```
src/components/layout/header/GlobalSearch/
  index.tsx               # Orchestrator — owns open/query/scope state, glues hooks → UI
  SearchTrigger.tsx       # Desktop header shell: [ All categories ▾ | 🔍 input … ⌘K ]; / + ⌘K shortcuts
  CategoryScopeSelect.tsx # Amazon-style scope dropdown (All + per-category, with category icons)
  SearchResults.tsx       # cmdk Command.List: grouped results | empty | zero | error | loading
  ResultRow.tsx           # Tool row: icon + <mark> name + 1-line desc + Pro/Soon badges
  EmptyState.tsx          # Recently used · Featured · AI Tools sections
  MobileSearchModal.tsx   # Full-screen Dialog variant for < lg

src/hooks/
  useToolSearchIndex.ts   # Flatten catalog → SearchableTool[] + memoized Fuse instance
  useGlobalSearch.ts      # query+scope state, debounced fuzzy search, grouped/ranked results

src/stores/
  recentToolsStore.ts     # zustand + persist — recordToolOpen(id), recents (last 5, deduped)

src/lib/
  global-search-fuse.ts   # Fuse options + field weights (single source of truth)

src/components/ui/
  command.tsx             # NEW shadcn primitive (cmdk) — not present yet
```

**Integration point:** `Header.tsx` right-cluster (lines 80–91) — replace the
deferred-`SearchInput` comment with `<GlobalSearch />` at the leading edge of
the right cluster per PRD-15 §6.2.

**New dependencies:** `fuse.js`, `cmdk` (the latter pulled in by the shadcn
`command` component add).

## 4. Data model

```ts
// Derived in useToolSearchIndex from useToolsCatalog's PublicCategory[]
interface SearchableTool {
  id: string;
  slug: string;
  name: string;
  categoryId: string;
  categorySlug: string;          // for /tools/:category/:slug navigation
  categoryName: string;          // for result group headers
  descriptionFirstLine: string;  // first line of description_md, plain text
  keywords: string[];            // metadata.keywords (guarded)
  aliases: string[];             // metadata.aliases (guarded)
  planGate: string;              // 'free' | paid plan key → Pro badge when ≠ 'free'
  comingSoon: boolean;           // metadata.comingSoon === true → Soon badge, inert row
  isAi: boolean;                 // categorySlug === 'ai'
  featured: boolean;             // metadata.featured === true (new convention)
  icon: string | null;           // metadata.icon (resolved via lib/lucide-icons resolveIcon)
}
```

**Conventions defined here (new):** `metadata.featured === true` marks a tool for
the empty-state "Featured" section. AI tools are identified by
`categorySlug === 'ai'` (no separate flag).

## 5. Fuse configuration (`global-search-fuse.ts`)

```ts
{
  includeScore: true,
  ignoreLocation: true,        // match anywhere, not just string start
  threshold: 0.4,              // typo tolerance; tune in tests
  minMatchCharLength: 2,
  keys: [
    { name: 'name',                 weight: 0.5  },
    { name: 'aliases',              weight: 0.2  },
    { name: 'keywords',             weight: 0.15 },
    { name: 'descriptionFirstLine', weight: 0.1  },
    { name: 'slug',                 weight: 0.05 },
  ],
}
```

## 6. Data flow

1. `useToolsCatalog()` (already warmed by `CatalogPrefetcher`) returns
   `PublicCategory[]`. Single source of truth — no hardcoded lists (§ "Registry-driven").
2. `useToolSearchIndex` flattens categories → `SearchableTool[]` and builds **one**
   `Fuse` instance, **memoized on catalog identity** (rebuilt only when the catalog
   changes, never per keystroke).
3. `useGlobalSearch` holds `{ query, scope }`. On query change (debounced 150ms):
   - Run `fuse.search(query)`.
   - If `scope !== 'all'`, filter results to `r.item.categoryId === scope`
     (one global index; in-scope ranking preserved; no index rebuild).
   - Group surviving results by `categoryName`, sort groups by best in-group score,
     cap **8 rows/group** with a "View all in <Category> →" link →
     `/tools/<categorySlug>` (carrying the scope where useful).
4. **Empty state** (focused, empty query): three sections —
   - **Recently used** ← `recentToolsStore` (resolved against the live catalog; stale ids dropped).
   - **Featured** ← `featured === true`.
   - **AI Tools** ← `isAi === true` (each prefixed with a ✨ sparkle per the PRD AI-affordance rule: "Every AI tool reference in any list … gets a ✨ sparkle prefix").
   - "View all tools →" footer link → `/tools`.
5. **Select a result:** `recordToolOpen(tool.id)` → `navigate('/tools/${categorySlug}/${slug}')` → close popover/modal.
   - Coming-soon rows: inert (`aria-disabled`, `pointer-events-none`), Soon badge, click no-op.
   - Pro rows: clickable; upgrade gate handled on the destination tool page (§8.6).

## 7. Keyboard & accessibility

- **Open/focus:** `⌘K` / `Ctrl+K` and `/` from anywhere — **ignored** when an
  `input` / `textarea` / `contenteditable` is focused (reuse the sidebar
  `SearchInput`'s `isEditableTarget` guard; extract it to a shared util to avoid duplication).
- **Within open palette:** Arrow ↑/↓ move highlight, Enter activates, Esc closes + blurs.
  Provided by cmdk's roving focus + `aria-activedescendant`.
- The combobox component cites `// implements WAI-ARIA APG pattern: combobox`
  per PRD §22.1 release-checklist requirement.
- Reduced motion honoured on the popover open/close transition (`motion-reduce:`).

## 8. Mobile (< lg)

- Trigger collapses to a single search icon button in the header.
- Tap → `MobileSearchModal`: full-screen shadcn `Dialog`, auto-focus input,
  same `CategoryScopeSelect` + `SearchResults`, top-right close button.
- Tap a result → navigate + close.

## 9. States

| State | Behaviour |
|---|---|
| Catalog loading | Trigger renders; dropdown shows skeleton rows |
| Catalog error | Dropdown shows "Couldn't load tools." + Retry (`query.refetch`) |
| Empty query (focused) | Recently used · Featured · AI Tools (§6.4) |
| Zero matches | "No tools match '<query>'." + 3 nearby-category suggestion chips |
| Results | Grouped by category, capped 8/group, "View all in <Category> →" |

All user-facing copy via i18next `nav` namespace keys (with English defaults).
Placeholder: `Search <N> tools… (press /)` where N is the active-tool count.

## 10. Performance

- One memoized `Fuse` per catalog identity; debounced (150ms) queries.
- Target **< 15ms** filter per keystroke at ~313 tools (PRD §8.8 / §22).
- Result caps (8/group) bound DOM size; no virtualization needed at this scale
  (revisit only if a single group regularly exceeds the cap by a wide margin).

## 11. Out of scope (this pass)

- Non-tool search targets (actions like "Go to billing", recommendations beyond
  Featured/AI) — §8 mentions "actions"; deferred to a follow-up.
- Server-side search endpoint — search is fully client-side over the prefetched catalog.
- Result virtualization — unnecessary at current catalog size.

## 12. Testing strategy

- **Vitest (unit):**
  - `useToolSearchIndex` — flatten correctness, fuzzy ranking order, typo tolerance
    (`jsno → JSON`), scope filtering, stale-recents dropping.
  - `recentToolsStore` — last-5 cap, dedupe-to-front, persist/rehydrate, version buster.
  - `global-search-fuse` — weight/threshold behaviour on representative fixtures.
- **RTL (component):** `⌘K`/`/` open, arrow+Enter navigation, empty/zero/error/loading
  states, coming-soon inert, Pro clickable, scope dropdown filters results.
- **Playwright (e2e):** open via `⌘K` → type → scope-filter → Enter navigates to
  `/tools/:category/:slug`; mobile modal open/close + navigate.

## 13. Acceptance criteria

1. Header shows an inline search with a left-edge category-scope dropdown (desktop);
   collapses to an icon → full-screen modal (< lg).
2. `⌘K`, `Ctrl+K`, and `/` open + focus the search from anywhere (except while typing
   in another field). `Esc` closes.
3. Typing fuzzy-matches across name/aliases/keywords/description/slug with typo
   tolerance; results grouped by category, capped 8/group with "View all" links.
4. Selecting a category scopes search + results to it; "All categories" searches everything.
5. Empty state shows Recently used (localStorage) · Featured · AI Tools; opening a tool
   records it as recent.
6. Coming-soon results are inert with a Soon badge; Pro results are clickable with a Pro badge.
7. Zero-match shows the no-results copy + nearby-category chips; catalog error shows Retry.
8. All strings i18n-keyed; combobox cites the WAI-ARIA APG pattern; reduced motion honoured.
9. Typecheck + lint + unit + component + e2e green; no hardcoded tool lists (registry-driven).
```
