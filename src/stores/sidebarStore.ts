// Sidebar store (T-68 → sidebar PRD gap-closure rewrite; T-NAV-03 v5 bump).
//
// Cross-session persistence of:
//   1. Which category accordions are expanded in the registry-driven Sidebar.
//   2. Whether the desktop sidebar is collapsed to an icon-only rail.
//
// Per planning/sidebar-navigation-prd.md v2 §6.5 + §8 the expand state
// survives reloads, deploys, and tab restarts so a user's working set is
// preserved. Per planning/002-batch-02-core-platform/prds/prd-17-app-shell-sidebar-rail-and-collapse.md
// §7 the desktop collapse state is persisted under the same store with a
// migrator that salvages prior expand state on v-bump.
//
// Persisted shape (v5):
//   { expandedCategorySlugs: string[], desktopCollapsed: boolean }
//
// Storage: localStorage, key 'nexvert-sidebar-v5', version 5.
//
// The `migrate` callback salvages the `expandedCategorySlugs` slice from
// any older persisted payload (v1–v4) so users who already expanded
// categories don't lose their working set on upgrade, and drops every
// unknown field. New `desktopCollapsed` defaults to `false` (visible).
// The defensive `merge` is a second line of defence against a malformed
// payload (manual tampering, schema rev mid-deploy, partial sibling-tab
// write — reuse-map risk #7): hydration must never crash.
//
// Auto-expand-on-navigation is intentionally NOT wired here. The Sidebar
// components handle it as an additive `useEffect` so the store stays a pure
// data layer (no router coupling at the store level).

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface SidebarState {
  /** Slugs of categories currently expanded by the user. Order is irrelevant. */
  expandedCategorySlugs: string[];
  /** Desktop-only icon-rail mode. `false` = full expanded sidebar, `true` = icon rail. */
  desktopCollapsed: boolean;
  /** Toggle a category's expanded state. */
  toggleCategory: (slug: string) => void;
  /** Idempotently add a category to the expanded set (used by auto-expand). */
  expandCategory: (slug: string) => void;
  /** Remove a category from the expanded set. */
  collapseCategory: (slug: string) => void;
  /** Replace the entire expanded set (e.g., "collapse all" affordance later). */
  setExpanded: (slugs: string[]) => void;
  /** Flip the desktop icon-rail / full-sidebar state. */
  toggleDesktopCollapsed: () => void;
  /** Explicit setter for keyboard shortcuts and click-to-expand-from-rail flows. */
  setDesktopCollapsed: (collapsed: boolean) => void;
}

const STORAGE_KEY = 'nexvert-sidebar-v5';
const PERSIST_VERSION = 5;

/** Pull a clean `string[]` of expanded slugs out of any unknown payload. */
function salvageSlugs(payload: unknown): string[] {
  const slugs = (payload as { expandedCategorySlugs?: unknown } | null)?.expandedCategorySlugs;
  if (!Array.isArray(slugs)) return [];
  return slugs.filter((s): s is string => typeof s === 'string');
}

/** Pull a clean boolean for `desktopCollapsed` out of any unknown payload (defaults false). */
function salvageDesktopCollapsed(payload: unknown): boolean {
  const value = (payload as { desktopCollapsed?: unknown } | null)?.desktopCollapsed;
  return typeof value === 'boolean' ? value : false;
}

export const useSidebarStore = create<SidebarState>()(
  persist(
    (set) => ({
      expandedCategorySlugs: [],
      desktopCollapsed: false,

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

      toggleDesktopCollapsed: () =>
        set((s) => ({ desktopCollapsed: !s.desktopCollapsed })),

      setDesktopCollapsed: (collapsed) => set({ desktopCollapsed: collapsed }),
    }),
    {
      name: STORAGE_KEY,
      version: PERSIST_VERSION,
      partialize: (state) => ({
        expandedCategorySlugs: state.expandedCategorySlugs,
        desktopCollapsed: state.desktopCollapsed,
      }),
      // Migrate any older-versioned payload (v1–v4) forward: keep ONLY the
      // expandedCategorySlugs slice (salvaged + string-filtered) and the
      // desktopCollapsed boolean (default false for pre-v5 payloads which
      // lacked it). Drops every unknown field. Returns the partialized
      // shape; `merge` then folds it onto the live store (which carries
      // the action functions).
      migrate: (persisted) => ({
        expandedCategorySlugs: salvageSlugs(persisted),
        desktopCollapsed: salvageDesktopCollapsed(persisted),
      }),
      // Defensive merge: if the persisted payload is malformed (manual
      // tampering, schema rev mid-deploy), drop it rather than crash. We
      // re-validate here (not only in migrate) because same-version
      // hydration skips `migrate` entirely.
      merge: (persisted, current) => {
        const slugs = (persisted as { expandedCategorySlugs?: unknown } | null)
          ?.expandedCategorySlugs;
        if (!Array.isArray(slugs)) return current;
        return {
          ...current,
          expandedCategorySlugs: slugs.filter((s): s is string => typeof s === 'string'),
          desktopCollapsed: salvageDesktopCollapsed(persisted),
        };
      },
    },
  ),
);
