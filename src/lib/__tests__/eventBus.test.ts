// Unit tests for the eventBus primitive (T-AUTH-09; T-416 portal-slice).
//
// Why these specs exist
// ────────────────────────────────────────────────────────────────────────
// `lib/eventBus.ts` is the cross-cutting pub-sub that `lib/api.ts` uses to
// signal `session.expired` without dragging React Router or Clerk context
// into module scope. `api.test.ts` already pins the integration behaviour
// (HTTP 401 → exactly one emit, 403/404/5xx → no emit, no retry loop on
// 401). These specs pin the **primitive contracts** directly:
//
//   - `on()` returns a working unsubscribe function
//   - multiple subscribers each receive the same payload
//   - `emit()` is a no-op when no listeners are registered
//   - unsubscribe is idempotent (calling it twice does not throw)
//   - a handler that throws does NOT suppress sibling handlers
//   - same handler registered twice → Set dedupe semantics, fired once
//   - payload values forward verbatim (no transformation)
//   - re-subscribing after unsubscribe works
//
// The file is byte-identical between `nexvert-portal/src/lib/eventBus.ts`
// and `nexvert-admin/src/lib/eventBus.ts` per the cross-repo mirror pattern
// (reuse-map §2). The same test surface can be ported to admin once admin
// adopts Vitest under the parent T-416 strategy.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { eventBus } from '@/lib/eventBus';

/**
 * The eventBus uses a module-scoped Map. Vitest does not reset module
 * state between tests, so we must track every subscription this file
 * creates and tear them down in `afterEach` — otherwise a leftover
 * handler from one test would fire when a later test emits the same
 * event, breaking isolation.
 */
const teardown: Array<() => void> = [];

function trackedOn<K extends Parameters<typeof eventBus.on>[0]>(
  event: K,
  handler: Parameters<typeof eventBus.on>[1],
): () => void {
  const off = eventBus.on(event, handler);
  teardown.push(off);
  return off;
}

afterEach(() => {
  while (teardown.length > 0) {
    const off = teardown.pop();
    try {
      off?.();
    } catch {
      // Some tests deliberately call unsubscribe early and we want to
      // verify idempotence; swallow any double-unsubscribe noise here.
    }
  }
});

describe('eventBus.on() — subscription', () => {
  it('returns a function (the unsubscribe handle)', () => {
    const off = trackedOn('session.expired', () => {});
    expect(typeof off).toBe('function');
  });

  it('the returned unsubscribe removes the handler from future emits', () => {
    const handler = vi.fn();
    const off = trackedOn('session.expired', handler);
    off();

    eventBus.emit('session.expired', { pathAtExpiry: '/foo' });
    expect(handler).not.toHaveBeenCalled();
  });

  it('unsubscribe is idempotent — calling it twice does not throw', () => {
    const off = eventBus.on('session.expired', () => {});
    off();
    // Second call should be a silent no-op, not throw.
    expect(() => off()).not.toThrow();
  });

  it('re-subscribing the same handler after unsubscribe works', () => {
    const handler = vi.fn();
    const off1 = eventBus.on('session.expired', handler);
    off1();

    const off2 = trackedOn('session.expired', handler);
    eventBus.emit('session.expired', { pathAtExpiry: '/replay' });
    expect(handler).toHaveBeenCalledTimes(1);

    off2();
  });

  it('registering the same handler twice → Set dedupes (fired once per emit)', () => {
    const handler = vi.fn();
    // Two on() calls with the same function reference — internally
    // stored in a Set, so the second add is a no-op.
    const off1 = trackedOn('session.expired', handler);
    const off2 = trackedOn('session.expired', handler);

    eventBus.emit('session.expired', { pathAtExpiry: '/once' });
    expect(handler).toHaveBeenCalledTimes(1);

    // Either unsubscribe call removes the single Set entry — verify
    // that after the FIRST off(), the handler is gone.
    off1();
    eventBus.emit('session.expired', { pathAtExpiry: '/gone' });
    expect(handler).toHaveBeenCalledTimes(1);

    off2();
  });
});

describe('eventBus.emit() — fan-out', () => {
  it('calls every subscribed handler with the payload', () => {
    const h1 = vi.fn();
    const h2 = vi.fn();
    const h3 = vi.fn();
    trackedOn('session.expired', h1);
    trackedOn('session.expired', h2);
    trackedOn('session.expired', h3);

    const payload = { pathAtExpiry: '/dashboard/tools/json-formatter' };
    eventBus.emit('session.expired', payload);

    expect(h1).toHaveBeenCalledTimes(1);
    expect(h2).toHaveBeenCalledTimes(1);
    expect(h3).toHaveBeenCalledTimes(1);
    expect(h1).toHaveBeenCalledWith(payload);
    expect(h2).toHaveBeenCalledWith(payload);
    expect(h3).toHaveBeenCalledWith(payload);
  });

  it('forwards the payload reference verbatim (no transformation)', () => {
    const handler = vi.fn();
    trackedOn('session.expired', handler);

    const payload = { pathAtExpiry: '/with-query?ref=email&utm_source=launch' };
    eventBus.emit('session.expired', payload);

    // The handler must receive the SAME object reference — the bus is a
    // pass-through, not a copy/clone layer. Mutation semantics are the
    // caller's responsibility.
    expect(handler.mock.calls[0]?.[0]).toBe(payload);
  });

  it('is a no-op when no listeners are registered for the event', () => {
    // No on() calls in this test — emit must not throw.
    expect(() =>
      eventBus.emit('session.expired', { pathAtExpiry: '/nobody-listening' }),
    ).not.toThrow();
  });

  it('is a no-op after every listener has been unsubscribed', () => {
    const handler = vi.fn();
    const off = eventBus.on('session.expired', handler);
    off();

    // After unsubscribing the only handler, the inner Set is empty
    // but still present in the listeners Map. Emit must take the
    // size-0 fast path and not throw.
    expect(() =>
      eventBus.emit('session.expired', { pathAtExpiry: '/empty-set' }),
    ).not.toThrow();
    expect(handler).not.toHaveBeenCalled();
  });

  it('fires handlers in insertion order (Set iteration is insertion-ordered)', () => {
    const order: string[] = [];
    trackedOn('session.expired', () => order.push('first'));
    trackedOn('session.expired', () => order.push('second'));
    trackedOn('session.expired', () => order.push('third'));

    eventBus.emit('session.expired', { pathAtExpiry: '/order' });
    expect(order).toEqual(['first', 'second', 'third']);
  });
});

describe('eventBus.emit() — handler exception isolation', () => {
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    errorSpy.mockRestore();
  });

  it('a throwing handler does NOT prevent sibling handlers from running', () => {
    const before = vi.fn();
    const thrower = vi.fn(() => {
      throw new Error('boom');
    });
    const after = vi.fn();
    trackedOn('session.expired', before);
    trackedOn('session.expired', thrower);
    trackedOn('session.expired', after);

    // emit() catches and logs handler exceptions internally — caller
    // must not see the throw bubble up.
    expect(() =>
      eventBus.emit('session.expired', { pathAtExpiry: '/isolation' }),
    ).not.toThrow();

    expect(before).toHaveBeenCalledTimes(1);
    expect(thrower).toHaveBeenCalledTimes(1);
    expect(after).toHaveBeenCalledTimes(1);
  });

  it('logs the thrown exception via console.error with a descriptive prefix', () => {
    trackedOn('session.expired', () => {
      throw new Error('inside-handler');
    });

    eventBus.emit('session.expired', { pathAtExpiry: '/log' });

    expect(errorSpy).toHaveBeenCalledTimes(1);
    const firstCall = errorSpy.mock.calls[0] ?? [];
    // First arg carries the diagnostic prefix; verify both the
    // "eventBus" marker and the event-name fragment so a future
    // refactor that drops either is caught.
    expect(String(firstCall[0])).toContain('eventBus');
    expect(String(firstCall[0])).toContain('session.expired');
    // The thrown Error itself is the second arg.
    expect(firstCall[1]).toBeInstanceOf(Error);
    expect((firstCall[1] as Error).message).toBe('inside-handler');
  });

  it('logs each thrown exception separately when multiple handlers throw', () => {
    trackedOn('session.expired', () => {
      throw new Error('first-throw');
    });
    trackedOn('session.expired', () => {
      throw new Error('second-throw');
    });

    eventBus.emit('session.expired', { pathAtExpiry: '/multi-throw' });

    expect(errorSpy).toHaveBeenCalledTimes(2);
    const messages = errorSpy.mock.calls.map((c) => (c[1] as Error)?.message);
    expect(messages).toContain('first-throw');
    expect(messages).toContain('second-throw');
  });

  it('subsequent emits still deliver to throwing handlers (no removal-on-throw policy)', () => {
    const handler = vi.fn(() => {
      throw new Error('always-throws');
    });
    trackedOn('session.expired', handler);

    eventBus.emit('session.expired', { pathAtExpiry: '/first' });
    eventBus.emit('session.expired', { pathAtExpiry: '/second' });
    eventBus.emit('session.expired', { pathAtExpiry: '/third' });

    // The bus deliberately does NOT evict throwing handlers — the
    // contract is "log and continue", not "auto-remove on first
    // failure". This matches React useEffect cleanup semantics and
    // keeps the unsubscribe path the sole removal trigger.
    expect(handler).toHaveBeenCalledTimes(3);
  });
});
