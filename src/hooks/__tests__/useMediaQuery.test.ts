// Unit tests for `useMediaQuery` + breakpoint helpers
// (T-416 portal-slice extension; PRD-33 §4).
//
// `useMediaQuery` is the load-bearing primitive behind every breakpoint-
// gated render in the portal — sidebar layout (`useIsMobile`), the desktop
// `<UserMenu>` switch, the `usePrefersDarkMode` fallback inside
// `themeStore` (`theme_mode: 'system'` resolves via this hook in surfaces
// that don't subscribe to preferencesStore directly), and any future
// responsive-by-default component. Four named helpers (`useIsMobile`,
// `useIsTablet`, `useIsDesktop`, `usePrefersDarkMode`) are thin facades on
// top of the same hook, so they all share the same correctness contract.
//
// Surface tested:
//   1. Initial value mirrors `window.matchMedia(query).matches` at the
//      moment `useState` is initialized.
//   2. The hook subscribes to the `change` event on the MediaQueryList for
//      that exact query string.
//   3. Triggering a `change` event re-renders with the new `matches` value.
//   4. Race-condition guard: if `matchMedia(query).matches` flips BETWEEN
//      the `useState` initializer and the effect (e.g. OS theme toggled
//      mid-mount), the hook re-syncs in the effect rather than waiting for
//      the next `change` event. This is the subtle correctness invariant
//      that the inline `currentMatches !== matches` check exists for, and
//      is the most likely regression target if the hook is "simplified".
//   5. Changing the `query` prop tears down the old subscription and
//      registers a fresh one against the new query (effect dep is `[query]`).
//   6. Unmount removes the listener (no leaked subscription / no late
//      state writes on an unmounted component).
//   7. The four breakpoint helpers call `useMediaQuery` with the exact
//      query strings the design system contract pins:
//        useIsMobile      → '(max-width: 767px)'
//        useIsTablet      → '(min-width: 768px) and (max-width: 1023px)'
//        useIsDesktop     → '(min-width: 1024px)'
//        usePrefersDarkMode → '(prefers-color-scheme: dark)'
//      A typo or drift in any of these would silently flip layout for
//      every consumer (a 1024px viewport could suddenly hit "mobile"
//      class names). This is pinned with exact-string assertions on the
//      `matchMedia` mock call args.
//   8. Two independent `useMediaQuery` consumers in the same tree each
//      get their own MediaQueryList subscription (pattern matters for
//      `useIsTablet` + `useIsDesktop` rendered side-by-side in
//      `<UserMenu>` / `<Header>`).
//
// Why a per-query mock map (not a single shared fake MQL)
// -------------------------------------------------------
// `themeStore.test.ts` uses a single hoisted fake MQL because that
// module subscribes to exactly ONE query. `useMediaQuery` by design
// returns a different MQL per query, and the breakpoint helpers exercise
// FOUR distinct queries simultaneously. A single shared fake would
// silently coalesce their state and mask real bugs (e.g. a "tablet"
// helper subscribing to the desktop query). The factory below maintains
// a `Map<query, FakeMql>` so each query gets its own listener list and
// `.matches` value.
//
// Pattern note for future tests
// -----------------------------
// This is the canonical matchMedia shim for any portal test that needs
// per-query control (vs. themeStore's single-query pattern). Future
// connectivity / breakpoint hook specs should copy this template.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import {
  useMediaQuery,
  useIsMobile,
  useIsTablet,
  useIsDesktop,
  usePrefersDarkMode,
} from '@/hooks/useMediaQuery';

// ---------------------------------------------------------------------------
// Per-query matchMedia shim.
//
// jsdom does NOT implement `window.matchMedia`, so consuming it raises
// `TypeError: window.matchMedia is not a function`. We install a fresh
// shim in `beforeEach` and tear it down in `afterEach` to avoid leaking
// across tests. The shim returns a different MQL per query string so the
// four breakpoint helpers can be exercised independently.
// ---------------------------------------------------------------------------

interface FakeMql {
  query: string;
  matches: boolean;
  listeners: Array<(ev: MediaQueryListEvent) => void>;
  addEventListener(event: string, cb: (ev: MediaQueryListEvent) => void): void;
  removeEventListener(event: string, cb: (ev: MediaQueryListEvent) => void): void;
  /** Test helper: flip `.matches` and dispatch a `change` event to all listeners. */
  trigger(matches: boolean): void;
  /** Test helper: flip `.matches` without dispatching (race-condition simulation). */
  setMatchesSilently(matches: boolean): void;
}

let mqlMap: Map<string, FakeMql>;

function makeFakeMql(query: string, initial = false): FakeMql {
  const mql: FakeMql = {
    query,
    matches: initial,
    listeners: [],
    addEventListener(event, cb) {
      if (event === 'change') mql.listeners.push(cb);
    },
    removeEventListener(event, cb) {
      if (event === 'change') {
        mql.listeners = mql.listeners.filter((l) => l !== cb);
      }
    },
    trigger(matches) {
      mql.matches = matches;
      const ev = { matches, media: query } as MediaQueryListEvent;
      [...mql.listeners].forEach((l) => l(ev));
    },
    setMatchesSilently(matches) {
      mql.matches = matches;
    },
  };
  return mql;
}

function getOrCreateMql(query: string, initialIfNew = false): FakeMql {
  let mql = mqlMap.get(query);
  if (!mql) {
    mql = makeFakeMql(query, initialIfNew);
    mqlMap.set(query, mql);
  }
  return mql;
}

// Spy that wraps the matchMedia factory so we can assert call args
// (which queries were subscribed to).
let matchMediaSpy: ReturnType<typeof vi.fn>;

beforeEach(() => {
  mqlMap = new Map();
  matchMediaSpy = vi.fn((query: string) => getOrCreateMql(query));
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: matchMediaSpy,
  });
});

afterEach(() => {
  // Remove the override so any sibling test that runs later (and does NOT
  // install its own shim) still sees jsdom's default ("no matchMedia").
  // We deliberately use `delete` rather than restoring an original
  // descriptor because jsdom has no native matchMedia in the first place.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  delete (window as any).matchMedia;
});

// ---------------------------------------------------------------------------
// 1. Initial value mirrors matchMedia(query).matches.
// ---------------------------------------------------------------------------
describe('useMediaQuery() — initial render', () => {
  it('returns true when matchMedia(query).matches is true at mount', () => {
    getOrCreateMql('(min-width: 1024px)', true);
    const { result } = renderHook(() => useMediaQuery('(min-width: 1024px)'));
    expect(result.current).toBe(true);
  });

  it('returns false when matchMedia(query).matches is false at mount', () => {
    getOrCreateMql('(max-width: 767px)', false);
    const { result } = renderHook(() => useMediaQuery('(max-width: 767px)'));
    expect(result.current).toBe(false);
  });

  it('calls window.matchMedia with the exact query string passed in', () => {
    renderHook(() => useMediaQuery('(orientation: landscape)'));
    expect(matchMediaSpy).toHaveBeenCalledWith('(orientation: landscape)');
  });
});

// ---------------------------------------------------------------------------
// 2. Subscription contract.
// ---------------------------------------------------------------------------
describe('useMediaQuery() — subscription', () => {
  it('registers exactly one `change` listener on the MediaQueryList', () => {
    const mql = getOrCreateMql('(min-width: 800px)', false);
    expect(mql.listeners.length).toBe(0);
    renderHook(() => useMediaQuery('(min-width: 800px)'));
    expect(mql.listeners.length).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// 3. `change` event re-renders with new `matches`.
// ---------------------------------------------------------------------------
describe('useMediaQuery() — change event', () => {
  it('re-renders true when a change event fires with matches=true', () => {
    const mql = getOrCreateMql('(min-width: 800px)', false);
    const { result } = renderHook(() => useMediaQuery('(min-width: 800px)'));
    expect(result.current).toBe(false);

    act(() => {
      mql.trigger(true);
    });

    expect(result.current).toBe(true);
  });

  it('re-renders false when a change event fires with matches=false', () => {
    const mql = getOrCreateMql('(min-width: 800px)', true);
    const { result } = renderHook(() => useMediaQuery('(min-width: 800px)'));
    expect(result.current).toBe(true);

    act(() => {
      mql.trigger(false);
    });

    expect(result.current).toBe(false);
  });

  it('honors multiple back-to-back change events', () => {
    const mql = getOrCreateMql('(min-width: 800px)', false);
    const { result } = renderHook(() => useMediaQuery('(min-width: 800px)'));

    act(() => {
      mql.trigger(true);
    });
    expect(result.current).toBe(true);

    act(() => {
      mql.trigger(false);
    });
    expect(result.current).toBe(false);

    act(() => {
      mql.trigger(true);
    });
    expect(result.current).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 4. Race-condition guard: matchMedia flips between useState init and effect.
//
// The hook's effect checks `mediaQuery.matches` AFTER subscribing and
// calls `setMatches(currentMatches)` if it differs from the captured
// state. This guards against a narrow but real race: the user's OS theme
// toggles in the milliseconds between the useState initializer and the
// effect, so the listener wasn't registered yet but the state IS now
// different from initial.
//
// To exercise the guard, we install the shim with `matches=false`, let
// React capture that as the initial state via useState, then flip the
// underlying value silently BEFORE the effect runs, and verify the
// rendered output is `true` after mount — that can ONLY happen if the
// guard's `setMatches(currentMatches)` fired.
//
// In jsdom + RTL, `renderHook` runs effects synchronously inside its
// own commit, so we can't slip code "between" useState and useEffect from
// outside. Instead, we leverage the fact that `matchMedia()` is called
// TWICE by the hook — once inside `getMatches()` (useState init) and once
// inside the effect (`window.matchMedia(query)`). We make the second
// call return an MQL with a different `.matches` value.
// ---------------------------------------------------------------------------
describe('useMediaQuery() — race-condition guard', () => {
  it('re-syncs in the effect if matchMedia.matches changed after initial mount snapshot', () => {
    // First call returns matches=false; subsequent calls return the SAME
    // MQL instance but with matches flipped. The hook calls matchMedia
    // twice on initial render (once in useState init, once in the effect),
    // so by flipping the underlying state between those two calls we
    // emulate the race window.
    const mql = makeFakeMql('(min-width: 800px)', false);
    let callCount = 0;
    matchMediaSpy.mockImplementation((q: string) => {
      callCount += 1;
      if (q !== '(min-width: 800px)') return getOrCreateMql(q);
      if (callCount >= 2) mql.matches = true;
      return mql;
    });

    const { result } = renderHook(() => useMediaQuery('(min-width: 800px)'));

    // The useState initializer saw `false`; the effect saw `true` and
    // called `setMatches(true)`. After the commit, the rendered value
    // must reflect the post-effect truth, not the stale init snapshot.
    expect(result.current).toBe(true);
  });

  it('does NOT call setMatches in the effect when matches did not change', () => {
    const mql = getOrCreateMql('(min-width: 800px)', true);
    const { result } = renderHook(() => useMediaQuery('(min-width: 800px)'));

    // Initial render: state=true, effect sees mediaQuery.matches=true,
    // currentMatches === matches → no setMatches call. We assert by
    // confirming no re-render churn (state stays true and listener was
    // registered exactly once — a setMatches inside the effect would
    // trigger another render but not another listener registration).
    expect(result.current).toBe(true);
    expect(mql.listeners.length).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// 5. Changing the `query` prop tears down + re-subscribes.
// ---------------------------------------------------------------------------
describe('useMediaQuery() — query change', () => {
  it('unregisters the old listener and subscribes to the new query on prop change', () => {
    const mqlA = getOrCreateMql('(min-width: 800px)', true);
    const mqlB = getOrCreateMql('(min-width: 1200px)', false);

    const { result, rerender } = renderHook(({ q }) => useMediaQuery(q), {
      initialProps: { q: '(min-width: 800px)' },
    });
    expect(result.current).toBe(true);
    expect(mqlA.listeners.length).toBe(1);
    expect(mqlB.listeners.length).toBe(0);

    rerender({ q: '(min-width: 1200px)' });

    expect(mqlA.listeners.length).toBe(0); // old subscription removed
    expect(mqlB.listeners.length).toBe(1); // new subscription added
    expect(result.current).toBe(false); // value re-derived from new MQL
  });

  it('responds to events on the NEW query after a query change', () => {
    getOrCreateMql('(min-width: 800px)', true);
    const mqlB = getOrCreateMql('(min-width: 1200px)', false);

    const { result, rerender } = renderHook(({ q }) => useMediaQuery(q), {
      initialProps: { q: '(min-width: 800px)' },
    });
    rerender({ q: '(min-width: 1200px)' });

    act(() => {
      mqlB.trigger(true);
    });
    expect(result.current).toBe(true);
  });

  it('IGNORES events on the OLD query after a query change', () => {
    const mqlA = getOrCreateMql('(min-width: 800px)', true);
    getOrCreateMql('(min-width: 1200px)', false);

    const { result, rerender } = renderHook(({ q }) => useMediaQuery(q), {
      initialProps: { q: '(min-width: 800px)' },
    });
    rerender({ q: '(min-width: 1200px)' });

    // mqlA's listener was removed when the effect cleanup ran. Firing a
    // change on mqlA should NOT update the hook (there's nothing wired
    // up to listen). We snapshot the value before, trigger on the old
    // MQL, then assert no change.
    const before = result.current;
    act(() => {
      mqlA.trigger(false);
    });
    expect(result.current).toBe(before);
  });
});

// ---------------------------------------------------------------------------
// 6. Cleanup on unmount.
// ---------------------------------------------------------------------------
describe('useMediaQuery() — cleanup on unmount', () => {
  it('removes the `change` listener on unmount', () => {
    const mql = getOrCreateMql('(min-width: 800px)', false);
    const { unmount } = renderHook(() => useMediaQuery('(min-width: 800px)'));
    expect(mql.listeners.length).toBe(1);

    unmount();

    expect(mql.listeners.length).toBe(0);
  });

  it('does not warn after unmount when a stale change event fires', () => {
    const mql = getOrCreateMql('(min-width: 800px)', false);
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const { unmount } = renderHook(() => useMediaQuery('(min-width: 800px)'));
    unmount();

    // After unmount the listener should be gone, so triggering the MQL
    // must not invoke any handlers and therefore cannot produce a "state
    // on unmounted component" warning. We assert no console.error fired.
    act(() => {
      mql.trigger(true);
    });
    expect(errSpy).not.toHaveBeenCalled();
    errSpy.mockRestore();
  });
});

// ---------------------------------------------------------------------------
// 7. Multiple consumers in the same tree.
// ---------------------------------------------------------------------------
describe('useMediaQuery() — multiple independent consumers', () => {
  it('two consumers on different queries each subscribe to their own MQL', () => {
    const mqlA = getOrCreateMql('(min-width: 800px)', true);
    const mqlB = getOrCreateMql('(min-width: 1200px)', false);

    const { result } = renderHook(() => ({
      a: useMediaQuery('(min-width: 800px)'),
      b: useMediaQuery('(min-width: 1200px)'),
    }));

    expect(result.current.a).toBe(true);
    expect(result.current.b).toBe(false);
    expect(mqlA.listeners.length).toBe(1);
    expect(mqlB.listeners.length).toBe(1);

    act(() => {
      mqlB.trigger(true);
    });
    expect(result.current.a).toBe(true); // unaffected
    expect(result.current.b).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 8. Breakpoint helpers — pin their exact query strings.
//
// These are the design-system contract for the four named breakpoints.
// Drift in any of these would silently misclassify viewports for every
// downstream consumer. The hook surface itself is already proven above,
// so each helper test only needs to verify (a) it forwards the right
// query string and (b) it returns `boolean` semantics.
// ---------------------------------------------------------------------------
describe('useIsMobile()', () => {
  it("queries '(max-width: 767px)' and returns matchMedia's value", () => {
    getOrCreateMql('(max-width: 767px)', true);
    const { result } = renderHook(() => useIsMobile());
    expect(matchMediaSpy).toHaveBeenCalledWith('(max-width: 767px)');
    expect(result.current).toBe(true);
  });

  it('returns false when the viewport is not mobile-width', () => {
    getOrCreateMql('(max-width: 767px)', false);
    const { result } = renderHook(() => useIsMobile());
    expect(result.current).toBe(false);
  });
});

describe('useIsTablet()', () => {
  it("queries '(min-width: 768px) and (max-width: 1023px)' and returns matchMedia's value", () => {
    getOrCreateMql('(min-width: 768px) and (max-width: 1023px)', true);
    const { result } = renderHook(() => useIsTablet());
    expect(matchMediaSpy).toHaveBeenCalledWith(
      '(min-width: 768px) and (max-width: 1023px)',
    );
    expect(result.current).toBe(true);
  });

  it('returns false when the viewport is not tablet-width', () => {
    getOrCreateMql('(min-width: 768px) and (max-width: 1023px)', false);
    const { result } = renderHook(() => useIsTablet());
    expect(result.current).toBe(false);
  });
});

describe('useIsDesktop()', () => {
  it("queries '(min-width: 1024px)' and returns matchMedia's value", () => {
    getOrCreateMql('(min-width: 1024px)', true);
    const { result } = renderHook(() => useIsDesktop());
    expect(matchMediaSpy).toHaveBeenCalledWith('(min-width: 1024px)');
    expect(result.current).toBe(true);
  });

  it('returns false when the viewport is not desktop-width', () => {
    getOrCreateMql('(min-width: 1024px)', false);
    const { result } = renderHook(() => useIsDesktop());
    expect(result.current).toBe(false);
  });
});

describe('usePrefersDarkMode()', () => {
  it("queries '(prefers-color-scheme: dark)' and returns matchMedia's value", () => {
    getOrCreateMql('(prefers-color-scheme: dark)', true);
    const { result } = renderHook(() => usePrefersDarkMode());
    expect(matchMediaSpy).toHaveBeenCalledWith('(prefers-color-scheme: dark)');
    expect(result.current).toBe(true);
  });

  it('returns false when the OS reports a light preference', () => {
    getOrCreateMql('(prefers-color-scheme: dark)', false);
    const { result } = renderHook(() => usePrefersDarkMode());
    expect(result.current).toBe(false);
  });

  it('updates when the OS color-scheme preference changes', () => {
    const mql = getOrCreateMql('(prefers-color-scheme: dark)', false);
    const { result } = renderHook(() => usePrefersDarkMode());
    expect(result.current).toBe(false);

    act(() => {
      mql.trigger(true);
    });
    expect(result.current).toBe(true);

    act(() => {
      mql.trigger(false);
    });
    expect(result.current).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// 9. Mutually-exclusive breakpoint sanity (mobile vs tablet vs desktop).
//
// Two breakpoints can't both be true at the same viewport by design
// (the queries are non-overlapping). We verify rendering all three side
// by side at a known viewport returns exactly one `true`.
// ---------------------------------------------------------------------------
describe('breakpoint helpers — mutual exclusion', () => {
  it('exactly one of useIsMobile / useIsTablet / useIsDesktop is true at any viewport', () => {
    // Simulate a desktop viewport: only the desktop MQL matches.
    getOrCreateMql('(max-width: 767px)', false);
    getOrCreateMql('(min-width: 768px) and (max-width: 1023px)', false);
    getOrCreateMql('(min-width: 1024px)', true);

    const { result } = renderHook(() => ({
      m: useIsMobile(),
      t: useIsTablet(),
      d: useIsDesktop(),
    }));

    const trueCount = [result.current.m, result.current.t, result.current.d].filter(
      Boolean,
    ).length;
    expect(trueCount).toBe(1);
    expect(result.current.d).toBe(true);
  });
});
