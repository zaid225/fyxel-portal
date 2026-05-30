// Unit tests for the timezone catalogue helpers (PRD-10 §6.2 picker).
//
// The combobox + the Zod refine both read these; the backend validates the
// submitted value against the same `Intl.supportedValuesOf('timeZone')`
// source, so `isSupportedTimezone` must agree with the runtime.

import { describe, it, expect } from 'vitest';
import {
  getSupportedTimezones,
  isSupportedTimezone,
  formatTimezoneLabel,
  getUserTimezone,
} from '@/utils/timezone';

describe('timezone helpers', () => {
  it('returns a sorted, de-duplicated catalogue that includes UTC', () => {
    const zones = getSupportedTimezones();
    expect(zones.length).toBeGreaterThan(50);
    expect(zones).toContain('UTC');
    expect(zones).toContain('America/New_York');
    expect(new Set(zones).size).toBe(zones.length); // de-duplicated
    expect([...zones].sort((a, b) => a.localeCompare(b))).toEqual(zones); // sorted
  });

  it('accepts real zones and rejects junk', () => {
    expect(isSupportedTimezone('America/New_York')).toBe(true);
    expect(isSupportedTimezone('Asia/Kolkata')).toBe(true);
    expect(isSupportedTimezone('UTC')).toBe(true);
    expect(isSupportedTimezone('Mars/Phobos')).toBe(false);
    expect(isSupportedTimezone('')).toBe(false);
  });

  it('formats a label with the zone id and a GMT offset', () => {
    const label = formatTimezoneLabel('America/New_York');
    expect(label).toContain('America/New_York');
    expect(label).toMatch(/GMT[+-]\d{2}:\d{2}/);
  });

  it('getUserTimezone returns a supported zone', () => {
    expect(isSupportedTimezone(getUserTimezone())).toBe(true);
  });
});
