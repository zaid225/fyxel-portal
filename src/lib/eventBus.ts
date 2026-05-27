// eventBus (T-AUTH-09).
//
// Tiny strongly-typed pub-sub used by `lib/api.ts` to signal cross-cutting
// auth events to React listeners without dragging React Router or Clerk
// context into module-scope code. Listeners are added via `on(...)` (which
// returns an unsubscribe function) and the producer fires with `emit(...)`.
//
// Currently the only event is `session.expired`, emitted by api.ts when a
// backend response carries `status:401` or `error.code === 'UNAUTHORIZED'`.
// PRD-13 §8 ("Session recovery flow") is the canonical spec.
//
// This file is intentionally byte-identical between nexvert-portal and
// nexvert-admin (same as api.ts, useSessionExpiry, useAuth, authStore —
// the cross-repo mirror pattern from reuse-map §2).

type EventMap = {
  'session.expired': { pathAtExpiry: string };
};

type Handler<K extends keyof EventMap> = (payload: EventMap[K]) => void;

// Use a Map keyed by the (untyped) event string under the hood; the public
// `on` / `emit` methods provide the strong typing.
const listeners = new Map<keyof EventMap, Set<(payload: EventMap[keyof EventMap]) => void>>();

export const eventBus = {
  /** Subscribe; returns an unsubscribe function. */
  on<K extends keyof EventMap>(event: K, handler: Handler<K>): () => void {
    let set = listeners.get(event);
    if (!set) {
      set = new Set();
      listeners.set(event, set);
    }
    // Cast at the storage boundary; type discipline is enforced by the public API.
    set.add(handler as (payload: EventMap[keyof EventMap]) => void);
    return () => {
      set!.delete(handler as (payload: EventMap[keyof EventMap]) => void);
    };
  },

  /** Fire `event` to every subscribed handler. Handler exceptions are caught and logged. */
  emit<K extends keyof EventMap>(event: K, payload: EventMap[K]): void {
    const set = listeners.get(event);
    if (!set || set.size === 0) return;
    set.forEach((h) => {
      try {
        (h as Handler<K>)(payload);
      } catch (e) {
        // eslint-disable-next-line no-console
        console.error(`[eventBus] handler for "${event}" threw:`, e);
      }
    });
  },
};
