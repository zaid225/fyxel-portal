// Sidebar store (T-68).
//
// Cross-session persistence of which category accordions are expanded in
// the registry-driven Sidebar. Per planning/sidebar-navigation-prd.md v2
// §6.5 + §8 the expand state survives reloads, deploys, and tab restarts
// so a user's working set is preserved.
//
// Persisted shape:
//   { expandedCategorySlugs: string[] }
//
// Storage: localStorage, key 'nexvert-sidebar', version 1.
//
// The sidebar PRD calls out a future storage name `nexvert-sidebar-v4`
// once pinned-tools / expanded-suites / per-suite-color-token caches land
// (sidebar-navigation-prd.md §6.5). For the T-68 scope we ship only the
// expanded-categories slice; later epics bump the version + name and add
// migration logic. Until then `version: 1` is the version buster the
// acceptance criterion requires — any malformed hydrate resets cleanly
// (reuse-map risk #7).
//
// Auto-expand-on-navigation is intentionally NOT wired here. The current
// Sidebar component handles it as an additive `useEffect` so the store
// stays a pure data layer (no router coupling at the store level).

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface SidebarState {
  /** Slugs of categories currently expanded by the user. Order is irrelevant. */
  expandedCategorySlugs: string[];
  /** Toggle a category's expanded state. */
  toggleCategory: (slug: string) => void;
  /** Idempotently add a category to the expanded set (used by auto-expand). */
  expandCategory: (slug: string) => void;
  /** Remove a category from the expanded set. */
  collapseCategory: (slug: string) => void;
  /** Replace the entire expanded set (e.g., "collapse all" affordance later). */
  setExpanded: (slugs: string[]) => void;
}

const STORAGE_KEY = 'nexvert-sidebar';
const PERSIST_VERSION = 1;

export const useSidebarStore = create<SidebarState>()(
  persist(
    (set) => ({
      expandedCategorySlugs: [],

      toggleCategory: (slug) =>
        set((s) =>
          s.expandedCategorySlugs.includes(slug)
            ? { expandedCategorySlugs: s.expandedCategorySlugs.filter((x) => x !== slug) }
            : { expandedCategorySlugs: [...s.expandedCategorySlugs, slug] },
        ),

      expandCategory: (slug) =>
        set((s) =>
          s.expandedCategorySlugs.includes(slug)
            ? s
            : { expandedCategorySlugs: [...s.expandedCategorySlugs, slug] },
        ),

      collapseCategory: (slug) =>
        set((s) => ({
          expandedCategorySlugs: s.expandedCategorySlugs.filter((x) => x !== slug),
        })),

      setExpanded: (slugs) => set({ expandedCategorySlugs: [...new Set(slugs)] }),
    }),
    {
      name: STORAGE_KEY,
      version: PERSIST_VERSION,
      partialize: (state) => ({ expandedCategorySlugs: state.expandedCategorySlugs }),
      // Defensive merge: if the persisted payload is malformed (manual
      // tampering, schema rev mid-deploy), drop it rather than crash.
      merge: (persisted, current) => {
        const slugs = (persisted as { expandedCategorySlugs?: unknown } | null)
          ?.expandedCategorySlugs;
        if (!Array.isArray(slugs)) return current;
        return {
          ...current,
          expandedCategorySlugs: slugs.filter((s): s is string => typeof s === 'string'),
        };
      },
    },
  ),
);
