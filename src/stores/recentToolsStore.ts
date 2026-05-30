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
