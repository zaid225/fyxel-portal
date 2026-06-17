// useToolRestore + requestToolRestore — the "restore a past run's inputs" seam.
//
// The per-tool history panel is a SIBLING of the runner shell in the dispatcher
// tree (it can't reach into the shell's input state directly). So restore is a
// tiny pub-sub: the panel calls `requestToolRestore(slug, input)`, and the
// shell — which owns its input state — subscribes via `useToolRestore(slug, apply)`
// and maps the recorded input back onto its own controlled fields.
//
// This lives in a portal-only module (NOT the cross-repo-mirrored `eventBus.ts`)
// so the shared bus stays byte-identical with nexvert-admin.
//
// Heterogeneous shells: each shell knows its own input shape, so `apply` is
// shell-specific (e.g. AiPromptShell pulls `input.text`; a transform shell pulls
// `input.<inputKey>`). A shell that doesn't wire `useToolRestore` simply won't
// react — the panel still shows history + lets the user re-open the tool.

import { useCallback, useEffect, useSyncExternalStore } from 'react';

type RestoreHandler = (input: Record<string, unknown>) => void;

const handlers = new Map<string, Set<RestoreHandler>>();

// Listener-set changes are themselves observable so the history panel can
// REACTIVELY show/hide its "Restore" button: a shell registers in an effect
// AFTER the panel's first render, so a non-reactive check would render the
// button hidden forever. We bump these on add/remove and let consumers
// subscribe via `useToolHasRestoreListener`.
const changeListeners = new Set<() => void>();
function notifyChange(): void {
  changeListeners.forEach((l) => {
    try {
      l();
    } catch {
      /* ignore */
    }
  });
}

/** Broadcast a restore request for a tool. No-op if no shell is listening. */
export function requestToolRestore(toolFullSlug: string, input: Record<string, unknown>): void {
  const set = handlers.get(toolFullSlug);
  if (!set || set.size === 0) return;
  set.forEach((h) => {
    try {
      h(input);
    } catch {
      /* shell handler threw — ignore */
    }
  });
}

/** True if at least one shell is currently listening for restores on this tool. */
export function hasToolRestoreListener(toolFullSlug: string): boolean {
  const set = handlers.get(toolFullSlug);
  return !!set && set.size > 0;
}

/**
 * Subscribe a runner shell to restore requests for its tool. `apply` receives
 * the recorded input record; the shell maps it onto its own state. Keep `apply`
 * stable (wrap in `useCallback`) so the effect doesn't resubscribe each render.
 */
export function useToolRestore(toolFullSlug: string, apply: RestoreHandler): void {
  useEffect(() => {
    if (!toolFullSlug) return;
    let set = handlers.get(toolFullSlug);
    if (!set) {
      set = new Set();
      handlers.set(toolFullSlug, set);
    }
    set.add(apply);
    notifyChange();
    return () => {
      set!.delete(apply);
      if (set!.size === 0) handlers.delete(toolFullSlug);
      notifyChange();
    };
  }, [toolFullSlug, apply]);
}

/**
 * Reactively read whether a shell is currently listening for restores on this
 * tool. Drives the history panel's "Restore" button visibility — true only once
 * a wired shell (e.g. AiPromptShell) has mounted and subscribed.
 */
export function useToolHasRestoreListener(toolFullSlug: string): boolean {
  const subscribe = useCallback((onChange: () => void) => {
    changeListeners.add(onChange);
    return () => {
      changeListeners.delete(onChange);
    };
  }, []);
  const getSnapshot = useCallback(() => hasToolRestoreListener(toolFullSlug), [toolFullSlug]);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
