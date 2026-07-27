import { describe, it, expect } from 'vitest';
import { formatUsd, formatInrApprox, INR_PER_USD } from './domains-format';

describe('formatUsd', () => {
  it('drops the .00 for whole dollars', () => {
    expect(formatUsd(1284, 'en-US')).toBe('$1,284');
  });

  it('keeps 2 decimals for fractional dollars', () => {
    expect(formatUsd(1284.5, 'en-US')).toBe('$1,284.50');
  });

  it('formats zero as a whole dollar', () => {
    expect(formatUsd(0, 'en-US')).toBe('$0');
  });

  it('groups thousands', () => {
    expect(formatUsd(125000, 'en-US')).toBe('$125,000');
  });
});

describe('formatInrApprox', () => {
  it('applies the static INR_PER_USD approximation with no decimals', () => {
    expect(formatInrApprox(100, 'en-US')).toBe(`₹${(100 * INR_PER_USD).toLocaleString('en-US')}`);
  });

  it('is a display-only, non-billing approximation constant', () => {
    expect(INR_PER_USD).toBeGreaterThan(0);
  });
});
