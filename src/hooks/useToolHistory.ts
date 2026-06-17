// useToolHistory — reactive read of a tool's persistent "recent runs" history.
//
// Thin `useSyncExternalStore` wrapper over the module-level store in
// `lib/tool-history.ts`. The store is the source of truth (hydrated from
// localStorage); this hook subscribes a component to it so the panel re-renders
// when a new run is recorded (the runner shell that recorded it is a SIBLING of
// the panel, so the store — not React state — is what bridges them).
//
// `getToolHistory(slug)` returns a stable array reference between mutations, so
// useSyncExternalStore won't loop.

import { useCallback, useSyncExternalStore } from 'react';
import {
  subscribeToolHistory,
  getToolHistory,
  clearToolHistory,
  removeToolHistoryEntry,
  type ToolHistoryEntry,
} from '@/lib/tool-history';

export interface UseToolHistoryResult {
  entries: ToolHistoryEntry[];
  clear: () => void;
  remove: (id: string) => void;
}

export function useToolHistory(toolFullSlug: string): UseToolHistoryResult {
  const subscribe = useCallback((onChange: () => void) => subscribeToolHistory(onChange), []);
  const getSnapshot = useCallback(() => getToolHistory(toolFullSlug), [toolFullSlug]);

  const entries = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  const clear = useCallback(() => clearToolHistory(toolFullSlug), [toolFullSlug]);
  const remove = useCallback((id: string) => removeToolHistoryEntry(toolFullSlug, id), [toolFullSlug]);

  return { entries, clear, remove };
}

export type { ToolHistoryEntry };
