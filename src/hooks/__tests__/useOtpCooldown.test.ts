// Unit tests for `useOtpCooldown` (T-416 portal-slice extension; PRD-33 §4).
//
// `useOtpCooldown` is the shared 60s resend cooldown for email-code OTP
// flows — signup verification + password-reset code (PRD-15 §AUTH-INIT-09).
// Both surfaces gate their "Resend code" button on `canResend`, and both
// render the countdown via `remaining`. If the hook ever silently stops
// counting down (effect deps mis-spec'd, cleanup missing) OR runs the
// interval more than once per second OR forgets to clear at 0, the product
// fires excess email_code / reset_password_email_code requests at Clerk's
// rate-limiter (server returns 429 with a verbose error toast).
//
// Surface tested
// --------------
//   1. Idle defaults — `remaining=0`, `canResend=true`, `start` exists.
//   2. `start()` kicks the counter to the constructor `seconds` arg
//      (60 default) and flips `canResend=false` immediately.
//   3. Each 1000 ms tick decrements `remaining` by exactly 1.
//   4. The counter reaches 0 EXACTLY at `seconds * 1000` ms — pinned with
//      step-by-step assertions for a 3-second window so a future refactor
//      that drifts the tick (e.g. uses 999 ms or skips the final
//      decrement) surfaces immediately.
//   5. After reaching 0, `canResend` flips back to `true` and the
//      interval is cleared (no further state updates — pinned by
//      asserting that an extra 5000 ms of timer advance produces no
//      change to `remaining`).
//   6. `start()` can be called again post-cooldown to re-arm.
//   7. `start()` mid-cooldown RESETS the counter back to the full
//      `seconds` window (covers a user clicking Resend before the
//      cooldown expires — though both consumer surfaces disable the
//      button, the hook is defensive).
//   8. Custom `seconds` argument is respected (10 second cooldown
//      counts down through 10 → 0).
//   9. `seconds = 0` never starts the interval (`remaining` stays 0,
//      `canResend` stays true — degenerate-input safety).
//  10. Stable callback identity — `start` reference is preserved
//      across re-renders with the same `seconds` arg (so passing it
//      down to memoised consumers does not bust their memo); changing
//      `seconds` returns a NEW `start` reference (the useCallback dep
//      contract).
//  11. Cleanup on unmount cancels the pending interval (no stale-state
//      writes, no `act(...)` warnings post-unmount).
//
// Why fake timers
// ---------------
// The whole hook IS a `setInterval`-driven countdown. Real timers would
// force every test to `await new Promise(setTimeout)` and push the suite
// over the PRD-33 §9.1 <30s cold-start gate. `vi.useFakeTimers()` +
// `act(() => vi.advanceTimersByTime(ms))` is the canonical Vitest
// pattern for this and is already used by `useDebounce.test.ts` and
// `useNetworkStatus.test.ts` in the same suite.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useOtpCooldown } from '@/hooks/useOtpCooldown';

describe('useOtpCooldown()', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // -------------------------------------------------------------------------
  // 1. Idle defaults.
  // -------------------------------------------------------------------------
  describe('initial render', () => {
    it('returns remaining=0, canResend=true, and a callable start()', () => {
      const { result } = renderHook(() => useOtpCooldown());
      expect(result.current.remaining).toBe(0);
      expect(result.current.canResend).toBe(true);
      expect(typeof result.current.start).toBe('function');
    });

    it('does not schedule any interval on mount (no tick fires without start())', () => {
      const { result } = renderHook(() => useOtpCooldown(30));
      // Advance well past the default cooldown.
      act(() => {
        vi.advanceTimersByTime(60_000);
      });
      // No state change because start() was never called.
      expect(result.current.remaining).toBe(0);
      expect(result.current.canResend).toBe(true);
    });
  });

  // -------------------------------------------------------------------------
  // 2. start() seeds the counter and immediately flips canResend.
  // -------------------------------------------------------------------------
  describe('start()', () => {
    it('seeds remaining to the default 60 seconds and flips canResend=false', () => {
      const { result } = renderHook(() => useOtpCooldown());
      act(() => {
        result.current.start();
      });
      expect(result.current.remaining).toBe(60);
      expect(result.current.canResend).toBe(false);
    });

    it('seeds remaining to the explicit seconds argument when overridden', () => {
      const { result } = renderHook(() => useOtpCooldown(10));
      act(() => {
        result.current.start();
      });
      expect(result.current.remaining).toBe(10);
      expect(result.current.canResend).toBe(false);
    });
  });

  // -------------------------------------------------------------------------
  // 3 + 4. Per-second decrement; reaches 0 exactly at seconds*1000ms.
  // -------------------------------------------------------------------------
  describe('countdown', () => {
    it('decrements remaining by exactly 1 every 1000ms', () => {
      const { result } = renderHook(() => useOtpCooldown(3));
      act(() => {
        result.current.start();
      });
      expect(result.current.remaining).toBe(3);

      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(result.current.remaining).toBe(2);
      expect(result.current.canResend).toBe(false);

      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(result.current.remaining).toBe(1);
      expect(result.current.canResend).toBe(false);

      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(result.current.remaining).toBe(0);
      expect(result.current.canResend).toBe(true);
    });

    it('does not decrement between ticks (999ms produces no change)', () => {
      const { result } = renderHook(() => useOtpCooldown(5));
      act(() => {
        result.current.start();
      });
      expect(result.current.remaining).toBe(5);

      act(() => {
        vi.advanceTimersByTime(999);
      });
      expect(result.current.remaining).toBe(5);

      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(result.current.remaining).toBe(4);
    });

    it('counts down through the entire default 60-second window to exactly 0', () => {
      const { result } = renderHook(() => useOtpCooldown());
      act(() => {
        result.current.start();
      });
      expect(result.current.remaining).toBe(60);

      act(() => {
        vi.advanceTimersByTime(60_000);
      });
      expect(result.current.remaining).toBe(0);
      expect(result.current.canResend).toBe(true);
    });
  });

  // -------------------------------------------------------------------------
  // 5. Interval is cleared at 0 — no further ticks fire.
  // -------------------------------------------------------------------------
  describe('cleanup after reaching 0', () => {
    it('stops the interval at 0 (no negative values, no extra ticks)', () => {
      const { result } = renderHook(() => useOtpCooldown(2));
      act(() => {
        result.current.start();
      });
      act(() => {
        vi.advanceTimersByTime(2000);
      });
      expect(result.current.remaining).toBe(0);

      // Advance well past — counter must not go negative or change.
      act(() => {
        vi.advanceTimersByTime(5000);
      });
      expect(result.current.remaining).toBe(0);
      expect(result.current.canResend).toBe(true);
    });
  });

  // -------------------------------------------------------------------------
  // 6. start() can be called again post-cooldown to re-arm.
  // -------------------------------------------------------------------------
  describe('re-arm', () => {
    it('start() after a full cooldown re-arms the counter', () => {
      const { result } = renderHook(() => useOtpCooldown(2));

      // First cycle.
      act(() => {
        result.current.start();
      });
      act(() => {
        vi.advanceTimersByTime(2000);
      });
      expect(result.current.remaining).toBe(0);
      expect(result.current.canResend).toBe(true);

      // Second cycle.
      act(() => {
        result.current.start();
      });
      expect(result.current.remaining).toBe(2);
      expect(result.current.canResend).toBe(false);

      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(result.current.remaining).toBe(1);

      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(result.current.remaining).toBe(0);
      expect(result.current.canResend).toBe(true);
    });
  });

  // -------------------------------------------------------------------------
  // 7. start() mid-cooldown RESETS the counter back to seconds.
  // -------------------------------------------------------------------------
  describe('mid-cooldown reset', () => {
    it('start() while a countdown is in flight resets remaining to the full seconds', () => {
      const { result } = renderHook(() => useOtpCooldown(10));
      act(() => {
        result.current.start();
      });
      // Drain 7 seconds.
      act(() => {
        vi.advanceTimersByTime(7000);
      });
      expect(result.current.remaining).toBe(3);

      // Re-start mid-flight.
      act(() => {
        result.current.start();
      });
      expect(result.current.remaining).toBe(10);
      expect(result.current.canResend).toBe(false);

      // And the new cycle ticks down normally.
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(result.current.remaining).toBe(9);
    });
  });

  // -------------------------------------------------------------------------
  // 8. Custom seconds argument is respected.
  // -------------------------------------------------------------------------
  describe('custom seconds argument', () => {
    it('counts down through a 10-second window to exactly 0', () => {
      const { result } = renderHook(() => useOtpCooldown(10));
      act(() => {
        result.current.start();
      });
      expect(result.current.remaining).toBe(10);

      act(() => {
        vi.advanceTimersByTime(10_000);
      });
      expect(result.current.remaining).toBe(0);
      expect(result.current.canResend).toBe(true);
    });

    it('counts down through a 1-second window in a single tick', () => {
      const { result } = renderHook(() => useOtpCooldown(1));
      act(() => {
        result.current.start();
      });
      expect(result.current.remaining).toBe(1);

      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(result.current.remaining).toBe(0);
      expect(result.current.canResend).toBe(true);
    });
  });

  // -------------------------------------------------------------------------
  // 9. seconds = 0 is degenerate and never starts the interval.
  // -------------------------------------------------------------------------
  describe('degenerate seconds=0', () => {
    it('start() with seconds=0 keeps remaining=0 and canResend=true', () => {
      const { result } = renderHook(() => useOtpCooldown(0));
      act(() => {
        result.current.start();
      });
      // The hook's `useEffect` early-returns when `remaining <= 0`,
      // so no interval is scheduled.
      expect(result.current.remaining).toBe(0);
      expect(result.current.canResend).toBe(true);

      // Advancing timers produces no state change.
      act(() => {
        vi.advanceTimersByTime(10_000);
      });
      expect(result.current.remaining).toBe(0);
      expect(result.current.canResend).toBe(true);
    });
  });

  // -------------------------------------------------------------------------
  // 10. Stable `start` reference across re-renders with same seconds.
  //     Changing seconds returns a NEW start reference.
  // -------------------------------------------------------------------------
  describe('start() callback identity', () => {
    it('keeps the same start reference across re-renders with the same seconds', () => {
      const { result, rerender } = renderHook(({ s }) => useOtpCooldown(s), {
        initialProps: { s: 60 },
      });
      const firstStart = result.current.start;
      rerender({ s: 60 });
      expect(result.current.start).toBe(firstStart);
      rerender({ s: 60 });
      expect(result.current.start).toBe(firstStart);
    });

    it('returns a NEW start reference when seconds changes', () => {
      const { result, rerender } = renderHook(({ s }) => useOtpCooldown(s), {
        initialProps: { s: 60 },
      });
      const firstStart = result.current.start;
      rerender({ s: 30 });
      expect(result.current.start).not.toBe(firstStart);

      // The new start() seeds to the NEW seconds value.
      act(() => {
        result.current.start();
      });
      expect(result.current.remaining).toBe(30);
    });
  });

  // -------------------------------------------------------------------------
  // 11. Cleanup on unmount cancels the pending interval.
  // -------------------------------------------------------------------------
  describe('cleanup on unmount', () => {
    it('clears the interval on unmount (no late state writes)', () => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { result, unmount } = renderHook(() => useOtpCooldown(60));
      act(() => {
        result.current.start();
      });
      expect(result.current.remaining).toBe(60);

      unmount();

      // Advance well past the cooldown — if the interval leaked, React
      // would log an act(...) warning about state-on-unmounted-component.
      act(() => {
        vi.advanceTimersByTime(60_000);
      });

      expect(consoleErrorSpy).not.toHaveBeenCalled();
      consoleErrorSpy.mockRestore();
    });

    it('does not throw when advancing timers after unmount', () => {
      const { result, unmount } = renderHook(() => useOtpCooldown(5));
      act(() => {
        result.current.start();
      });
      unmount();
      expect(() =>
        act(() => {
          vi.advanceTimersByTime(10_000);
        }),
      ).not.toThrow();
    });
  });
});
