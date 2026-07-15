import { describe, it, expect } from 'vitest';
import { formatRelativeTime } from '../relativeTime';

const NOW = new Date('2026-07-14T12:00:00Z').getTime();

describe('formatRelativeTime', () => {
  it('formats seconds/minutes/hours/days in the past', () => {
    expect(formatRelativeTime(new Date(NOW - 30_000).toISOString(), 'en-US', NOW)).toMatch(/second|now/i);
    expect(formatRelativeTime(new Date(NOW - 5 * 60_000).toISOString(), 'en-US', NOW)).toMatch(/minute/i);
    expect(formatRelativeTime(new Date(NOW - 3 * 3600_000).toISOString(), 'en-US', NOW)).toMatch(/hour/i);
    expect(formatRelativeTime(new Date(NOW - 2 * 86_400_000).toISOString(), 'en-US', NOW)).toMatch(/day/i);
  });

  it('falls back to an absolute date beyond ~30 days', () => {
    const old = new Date(NOW - 90 * 86_400_000).toISOString();
    const out = formatRelativeTime(old, 'en-US', NOW);
    // Absolute localized date includes the year.
    expect(out).toMatch(/2026|Apr|April/);
    expect(out).not.toMatch(/ago/);
  });

  it('returns empty string for an invalid date', () => {
    expect(formatRelativeTime('not-a-date', 'en-US', NOW)).toBe('');
  });
});
