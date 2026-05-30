// Unit tests for the pure helpers exported by `useRuns.ts` (T-416 seed; PRD-33 §4).
//
// The hook itself (`useRunsList` / `useRunDetail` / `useDeleteRun`) is a
// thin TanStack Query wrapper that needs a real `QueryClientProvider` +
// Clerk mock to test meaningfully; that lands in a follow-up. The helpers
// below are pure and feed the /history table's user-visible columns —
// they're the right place to start the unit-test pyramid.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { formatBytes, formatDuration, formatRelativeTime, isOutputExpired } from '@/hooks/useRuns';

describe('formatBytes()', () => {
  it('renders em-dash for null / undefined / non-finite / zero / negative', () => {
    expect(formatBytes(null)).toBe('—');
    expect(formatBytes(undefined)).toBe('—');
    expect(formatBytes(0)).toBe('—');
    expect(formatBytes(-1)).toBe('—');
    expect(formatBytes(Number.NaN)).toBe('—');
    expect(formatBytes(Number.POSITIVE_INFINITY)).toBe('—');
  });

  it('renders raw bytes when below 1 KiB', () => {
    expect(formatBytes(1)).toBe('1 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1023)).toBe('1023 B');
  });

  it('switches to KB at 1024 bytes', () => {
    expect(formatBytes(1024)).toBe('1.0 KB');
    expect(formatBytes(2048)).toBe('2.0 KB');
  });

  it('shows one decimal below 10 of a unit, no decimal at/above 10', () => {
    expect(formatBytes(1024 * 5)).toBe('5.0 KB');
    expect(formatBytes(1024 * 15)).toBe('15 KB');
  });

  it('promotes to MB and GB', () => {
    expect(formatBytes(1024 * 1024)).toBe('1.0 MB');
    expect(formatBytes(1024 * 1024 * 1024)).toBe('1.0 GB');
  });

  it('caps at GB (no TB unit in the formatter)', () => {
    expect(formatBytes(1024 * 1024 * 1024 * 5)).toBe('5.0 GB');
    // Above 1024 GB the formatter keeps using GB rather than overflowing.
    expect(formatBytes(1024 * 1024 * 1024 * 2048)).toBe('2048 GB');
  });
});

describe('formatDuration()', () => {
  it('returns em-dash for null / undefined / non-finite / negative', () => {
    expect(formatDuration(null)).toBe('—');
    expect(formatDuration(undefined)).toBe('—');
    expect(formatDuration(-1)).toBe('—');
    expect(formatDuration(Number.NaN)).toBe('—');
  });

  it('renders milliseconds below 1 second', () => {
    expect(formatDuration(0)).toBe('0ms');
    expect(formatDuration(350)).toBe('350ms');
    expect(formatDuration(999)).toBe('999ms');
  });

  it('renders seconds with one decimal below 10s', () => {
    expect(formatDuration(1000)).toBe('1.0s');
    expect(formatDuration(1200)).toBe('1.2s');
    expect(formatDuration(9500)).toBe('9.5s');
  });

  it('drops decimals at 10s and above', () => {
    expect(formatDuration(10_000)).toBe('10s');
    expect(formatDuration(59_499)).toBe('59s');
  });

  it('renders "Xm Ys" at 1 minute and above', () => {
    expect(formatDuration(60_000)).toBe('1m 0s');
    expect(formatDuration(72_000)).toBe('1m 12s');
    expect(formatDuration(125_000)).toBe('2m 5s');
  });
});

describe('formatRelativeTime()', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Pin Date.now() so the test is deterministic regardless of when it runs.
    vi.setSystemTime(new Date('2026-05-28T12:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns em-dash for null / undefined / unparseable input', () => {
    expect(formatRelativeTime(null)).toBe('—');
    expect(formatRelativeTime(undefined)).toBe('—');
    expect(formatRelativeTime('not-a-date')).toBe('—');
  });

  it('renders "Just now" within a minute', () => {
    expect(formatRelativeTime('2026-05-28T11:59:31.000Z')).toBe('Just now');
  });

  it('renders minutes for < 1 hour', () => {
    expect(formatRelativeTime('2026-05-28T11:55:00.000Z')).toBe('5m ago');
    expect(formatRelativeTime('2026-05-28T11:01:00.000Z')).toBe('59m ago');
  });

  it('renders hours for < 1 day', () => {
    expect(formatRelativeTime('2026-05-28T09:00:00.000Z')).toBe('3h ago');
    expect(formatRelativeTime('2026-05-27T13:00:00.000Z')).toBe('23h ago');
  });

  it('renders days for < 30 days', () => {
    expect(formatRelativeTime('2026-05-27T12:00:00.000Z')).toBe('1d ago');
    expect(formatRelativeTime('2026-05-01T12:00:00.000Z')).toBe('27d ago');
  });

  it('falls through to absolute date past 30 days', () => {
    // The localized format varies by host locale; assert structure rather
    // than exact string so the test stays deterministic across machines.
    const result = formatRelativeTime('2026-04-01T12:00:00.000Z');
    expect(result).toMatch(/\d/); // contains a digit
    expect(result).not.toMatch(/ago$/); // not the relative form
    expect(result).not.toBe('—');
  });
});

describe('isOutputExpired()', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-28T12:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns false when output_expires_at is null', () => {
    expect(isOutputExpired({ output_expires_at: null })).toBe(false);
  });

  it('returns true when the expiry timestamp has already passed', () => {
    expect(isOutputExpired({ output_expires_at: '2026-05-28T11:59:59.000Z' })).toBe(true);
  });

  it('returns false when the expiry is in the future', () => {
    expect(isOutputExpired({ output_expires_at: '2026-05-28T12:00:01.000Z' })).toBe(false);
  });

  it('returns false when the timestamp is unparseable (defensive)', () => {
    expect(isOutputExpired({ output_expires_at: 'not-a-date' })).toBe(false);
  });
});
