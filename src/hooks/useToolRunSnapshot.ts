// useHasToolRunSnapshot — reactive "has this tool recorded a run yet?" read.
//
// The run-snapshot registry (`lib/sharing/share-snapshot.ts`) is a plain
// module-level Map the shells write into on each successful run. The draft
// mount needs to REACT to the first write (its "Save draft" button should
// only appear once there is something to save), so this hook mirrors the
// `useToolHasRestoreListener` pattern: subscribe to registry change
// notifications and re-read a boolean snapshot.

import { useCallback, useSyncExternalStore } from 'react';
import {
  getToolRunSnapshot,
  subscribeToolRunSnapshots,
} from '@/lib/sharing/share-snapshot';

/** True once the tool (keyed by its full slug path) has a recorded run. */
export function useHasToolRunSnapshot(toolFullSlug: string): boolean {
  const getSnapshot = useCallback(
    () => getToolRunSnapshot(toolFullSlug) !== null,
    [toolFullSlug],
  );
  return useSyncExternalStore(subscribeToolRunSnapshots, getSnapshot, getSnapshot);
}
