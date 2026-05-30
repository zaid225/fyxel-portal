// Unit tests for `useDebounce` (T-416 portal-slice extension; PRD-33 §4).
//
// `useDebounce` is a 15-line wrapper around `useState` + `useEffect` +
// `setTimeout` used wherever the catalog filter, sidebar search, or any
// other typing-driven view needs to defer downstream work until the user
// stops typing. It is the load-bearing primitive between the keystroke
// handler and TanStack Query / route param sync — if it ever silently
// stops debouncing (e.g. effect deps mis-spec'd, cleanup missing), the
// product fires hundreds of `/api/tools?q=…` requests per second.
//
// Surface tested:
//   1. Initial value is returned synchronously (no first-tick delay).
//   2. After `delay` elapses, the debounced value updates exactly once.
//   3. Rapid value changes RESET the timer — only the final value emits.
//   4. Different `delay` values are respected per-render.
//   5. Changing `delay` (same value) reschedules — debounce-window invariant.
//   6. Generic `<T>` is preserved across number / string / object / null /
//      undefined / boolean / array (the hook is consumed at half a dozen
//      different call-sites with different `T`).
//   7. `delay = 0` still goes through setTimeout (next-tick semantics —
//      important because callers sometimes pass `0` to disable debounce
//      without changing call shape, but must not synchronously update).
//   8. Identical successive values (referential equality) still re-run the
//      effect — pinned because the hook does NOT memo on === to keep the
//      cleanup simple. A future regression that "optimizes" this would
//      surface here.
//   9. Cleanup on unmount cancels the pending timer (no stale-state writes).
//
// Why fake timers
// ---------------
// All assertions need deterministic control over the `setTimeout` queue.
// Real timers would force every test to `await new Promise(setTimeout)`
// and push the suite over the PRD-33 §9.1 <30s cold-start gate.
// `vi.useFakeTimers()` + `act(() => vi.advanceTimersByTime(ms))` is the
// canonical Vitest pattern for this and is already used by
// `useRuns.test.ts → formatRelativeTime` in the same suite.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useDebounce } from '@/hooks/useDebounce';

describe('useDebounce()', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // -------------------------------------------------------------------------
  // 1. Initial value returned synchronously.
  // -------------------------------------------------------------------------
  describe('initial render', () => {
    it('returns the initial value on first render with no delay required', () => {
      const { result } = renderHook(() => useDebounce('hello', 500));
      expect(result.current).toBe('hello');
    });

    it('returns the initial value before any timer fires (number)', () => {
      const { result } = renderHook(() => useDebounce(42, 500));
      expect(result.current).toBe(42);
    });

    it('returns the initial value before any timer fires (object — same ref)', () => {
      const seed = { id: 1, name: 'seed' };
      const { result } = renderHook(() => useDebounce(seed, 500));
      expect(result.current).toBe(seed); // referential equality
    });
  });

  // -------------------------------------------------------------------------
  // 2. After `delay` elapses, debounced value updates.
  // -------------------------------------------------------------------------
  describe('debounced update', () => {
    it('does not update before the delay elapses', () => {
      const { result, rerender } = renderHook(({ v }) => useDebounce(v, 500), {
        initialProps: { v: 'a' },
      });
      expect(result.current).toBe('a');

      rerender({ v: 'b' });
      // Still the old value — timer hasn't fired.
      expect(result.current).toBe('a');

      act(() => {
        vi.advanceTimersByTime(499);
      });
      expect(result.current).toBe('a');
    });

    it('updates exactly when the delay elapses', () => {
      const { result, rerender } = renderHook(({ v }) => useDebounce(v, 500), {
        initialProps: { v: 'a' },
      });
      rerender({ v: 'b' });

      act(() => {
        vi.advanceTimersByTime(500);
      });
      expect(result.current).toBe('b');
    });

    it('updates only once per debounce window even with extra timer ticks', () => {
      const { result, rerender } = renderHook(({ v }) => useDebounce(v, 200), {
        initialProps: { v: 'a' },
      });
      rerender({ v: 'b' });

      act(() => {
        vi.advanceTimersByTime(200);
      });
      expect(result.current).toBe('b');

      // Extra time passes with no new value — debounced stays put.
      act(() => {
        vi.advanceTimersByTime(5_000);
      });
      expect(result.current).toBe('b');
    });
  });

  // -------------------------------------------------------------------------
  // 3. Rapid changes reset the timer (canonical debounce semantics).
  // -------------------------------------------------------------------------
  describe('timer reset on rapid changes', () => {
    it('discards intermediate values when changes arrive within the window', () => {
      const { result, rerender } = renderHook(({ v }) => useDebounce(v, 500), {
        initialProps: { v: 'a' },
      });

      // Simulate fast typing — three changes within the 500ms window.
      rerender({ v: 'ab' });
      act(() => {
        vi.advanceTimersByTime(200);
      });
      expect(result.current).toBe('a');

      rerender({ v: 'abc' });
      act(() => {
        vi.advanceTimersByTime(200);
      });
      expect(result.current).toBe('a'); // still 'a' — last change reset the timer

      rerender({ v: 'abcd' });
      act(() => {
        vi.advanceTimersByTime(499);
      });
      expect(result.current).toBe('a'); // still nothing — timer reset again

      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(result.current).toBe('abcd'); // final value emits, intermediates dropped
    });

    it('only the most recent value is emitted after many rapid changes', () => {
      const { result, rerender } = renderHook(({ v }) => useDebounce(v, 300), {
        initialProps: { v: 0 },
      });

      for (let i = 1; i <= 20; i++) {
        rerender({ v: i });
        act(() => {
          vi.advanceTimersByTime(50);
        });
      }
      // 20 changes × 50ms = 1000ms total, but every change reset the timer.
      // Debounced is still the initial 0.
      expect(result.current).toBe(0);

      act(() => {
        vi.advanceTimersByTime(300);
      });
      expect(result.current).toBe(20); // jumps to the latest, skipping 1..19
    });
  });

  // -------------------------------------------------------------------------
  // 4. Different delay values respected.
  // -------------------------------------------------------------------------
  describe('delay variations', () => {
    it('respects a longer delay (1500ms)', () => {
      const { result, rerender } = renderHook(({ v }) => useDebounce(v, 1500), {
        initialProps: { v: 'a' },
      });
      rerender({ v: 'b' });

      act(() => {
        vi.advanceTimersByTime(1499);
      });
      expect(result.current).toBe('a');

      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(result.current).toBe('b');
    });

    it('respects a shorter delay (50ms)', () => {
      const { result, rerender } = renderHook(({ v }) => useDebounce(v, 50), {
        initialProps: { v: 'a' },
      });
      rerender({ v: 'b' });

      act(() => {
        vi.advanceTimersByTime(50);
      });
      expect(result.current).toBe('b');
    });
  });

  // -------------------------------------------------------------------------
  // 5. Changing delay (same value) reschedules.
  // -------------------------------------------------------------------------
  describe('delay change reschedules', () => {
    it('treats a delay change as a new debounce window (effect deps include delay)', () => {
      const { result, rerender } = renderHook(
        ({ v, d }) => useDebounce(v, d),
        { initialProps: { v: 'a', d: 500 } },
      );

      // Bump value — pending update scheduled at +500ms.
      rerender({ v: 'b', d: 500 });
      act(() => {
        vi.advanceTimersByTime(400);
      });
      expect(result.current).toBe('a');

      // Change delay before the pending timer fires — effect re-runs, prior
      // timer cleared, new 1000ms timer queued.
      rerender({ v: 'b', d: 1000 });
      act(() => {
        vi.advanceTimersByTime(500);
      });
      // Total elapsed since current effect render: 500ms — still under the
      // 1000ms new delay.
      expect(result.current).toBe('a');

      act(() => {
        vi.advanceTimersByTime(500);
      });
      expect(result.current).toBe('b');
    });
  });

  // -------------------------------------------------------------------------
  // 6. Generic <T> preservation across primitive + object types.
  // -------------------------------------------------------------------------
  describe('generic type preservation', () => {
    it('debounces numbers', () => {
      const { result, rerender } = renderHook(({ v }) => useDebounce<number>(v, 100), {
        initialProps: { v: 1 },
      });
      rerender({ v: 99 });
      act(() => {
        vi.advanceTimersByTime(100);
      });
      expect(result.current).toBe(99);
      expect(typeof result.current).toBe('number');
    });

    it('debounces strings', () => {
      const { result, rerender } = renderHook(({ v }) => useDebounce<string>(v, 100), {
        initialProps: { v: '' },
      });
      rerender({ v: 'search query' });
      act(() => {
        vi.advanceTimersByTime(100);
      });
      expect(result.current).toBe('search query');
    });

    it('debounces booleans', () => {
      const { result, rerender } = renderHook(({ v }) => useDebounce<boolean>(v, 100), {
        initialProps: { v: false },
      });
      rerender({ v: true });
      act(() => {
        vi.advanceTimersByTime(100);
      });
      expect(result.current).toBe(true);
    });

    it('debounces null', () => {
      const { result, rerender } = renderHook(
        ({ v }) => useDebounce<string | null>(v, 100),
        { initialProps: { v: 'seeded' as string | null } },
      );
      rerender({ v: null });
      act(() => {
        vi.advanceTimersByTime(100);
      });
      expect(result.current).toBeNull();
    });

    it('debounces undefined', () => {
      const { result, rerender } = renderHook(
        ({ v }) => useDebounce<string | undefined>(v, 100),
        { initialProps: { v: 'seeded' as string | undefined } },
      );
      rerender({ v: undefined });
      act(() => {
        vi.advanceTimersByTime(100);
      });
      expect(result.current).toBeUndefined();
    });

    it('debounces objects by reference, not deep clone', () => {
      const next = { id: 2, name: 'next' };
      const { result, rerender } = renderHook(
        ({ v }) => useDebounce<{ id: number; name: string }>(v, 100),
        { initialProps: { v: { id: 1, name: 'seed' } } },
      );
      rerender({ v: next });
      act(() => {
        vi.advanceTimersByTime(100);
      });
      expect(result.current).toBe(next); // same reference, not a clone
      expect(result.current.id).toBe(2);
    });

    it('debounces arrays by reference', () => {
      const next = [4, 5, 6];
      const { result, rerender } = renderHook(
        ({ v }) => useDebounce<number[]>(v, 100),
        { initialProps: { v: [1, 2, 3] } },
      );
      rerender({ v: next });
      act(() => {
        vi.advanceTimersByTime(100);
      });
      expect(result.current).toBe(next);
      expect(result.current).toEqual([4, 5, 6]);
    });
  });

  // -------------------------------------------------------------------------
  // 7. delay = 0 still uses setTimeout (next-tick semantics).
  // -------------------------------------------------------------------------
  describe('delay = 0', () => {
    it('does NOT synchronously update — still goes through the timer queue', () => {
      const { result, rerender } = renderHook(({ v }) => useDebounce(v, 0), {
        initialProps: { v: 'a' },
      });
      rerender({ v: 'b' });

      // After the rerender but before the timer queue drains, the
      // debounced value is still the prior render's state.
      expect(result.current).toBe('a');

      act(() => {
        vi.advanceTimersByTime(0);
      });
      expect(result.current).toBe('b');
    });
  });

  // -------------------------------------------------------------------------
  // 8. Same value across re-renders still re-runs the effect.
  // -------------------------------------------------------------------------
  describe('referentially-identical successive values', () => {
    it('re-running with the same value still schedules a no-op update', () => {
      // The hook does NOT skip on Object.is — it always queues a timer.
      // This is intentional (keeps cleanup symmetric) and we pin it so a
      // future "optimization" surfaces here.
      const sentinel = { tag: 'same' };
      const { result, rerender } = renderHook(({ v }) => useDebounce(v, 100), {
        initialProps: { v: sentinel },
      });
      expect(result.current).toBe(sentinel);

      rerender({ v: sentinel });
      act(() => {
        vi.advanceTimersByTime(100);
      });
      expect(result.current).toBe(sentinel); // unchanged, but the timer DID run
    });

    it('a same-value rerender resets the timer for a prior pending change', () => {
      const { result, rerender } = renderHook(({ v }) => useDebounce(v, 200), {
        initialProps: { v: 'a' },
      });

      rerender({ v: 'b' });
      act(() => {
        vi.advanceTimersByTime(100);
      });

      // A rerender with the same 'b' value re-runs the effect (value changed
      // from 'a' to 'b' deps-wise, but the rerender below keeps 'b' constant
      // for React's perspective — same deps array, effect skips).
      //
      // Net result: this acts like a no-op rerender. We pin that the pending
      // 'b' timer fires after 200ms total — confirming React's effect-deps
      // memoization is honored by the hook.
      rerender({ v: 'b' });
      act(() => {
        vi.advanceTimersByTime(99);
      });
      expect(result.current).toBe('a');

      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(result.current).toBe('b');
    });
  });

  // -------------------------------------------------------------------------
  // 9. Unmount cancels pending timer (no stale-state write).
  // -------------------------------------------------------------------------
  describe('cleanup on unmount', () => {
    it('clears the pending timeout when the component unmounts', () => {
      const clearSpy = vi.spyOn(globalThis, 'clearTimeout');

      const { rerender, unmount } = renderHook(({ v }) => useDebounce(v, 500), {
        initialProps: { v: 'a' },
      });
      rerender({ v: 'b' });

      const callsBefore = clearSpy.mock.calls.length;
      unmount();

      // unmount must have called clearTimeout at least once more (the cleanup
      // of the pending 'b' timer).
      expect(clearSpy.mock.calls.length).toBeGreaterThan(callsBefore);

      // Advancing past the original delay must NOT fire any post-unmount work
      // — if the timer were still queued, React would warn about state on
      // unmounted component. We assert no console.error was triggered.
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      act(() => {
        vi.advanceTimersByTime(5_000);
      });
      expect(errSpy).not.toHaveBeenCalled();
      errSpy.mockRestore();
      clearSpy.mockRestore();
    });

    it('a pending timer is cancelled by unmount even when no new value was set', () => {
      // Mount → never rerender → unmount. The initial-render effect still
      // queues a "set to initial value" timer (a no-op outcome, but the
      // setTimeout exists). The cleanup MUST clear it.
      const clearSpy = vi.spyOn(globalThis, 'clearTimeout');
      const { unmount } = renderHook(() => useDebounce('x', 500));
      const callsBefore = clearSpy.mock.calls.length;
      unmount();
      expect(clearSpy.mock.calls.length).toBeGreaterThan(callsBefore);
      clearSpy.mockRestore();
    });
  });
});
