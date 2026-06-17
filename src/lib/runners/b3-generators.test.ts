import { describe, expect, it } from 'vitest';
import { usernameGenerator, couponCodeGenerator, invoiceIdGenerator } from './generators-runner';

describe('usernameGenerator', () => {
  it('returns exactly count distinct usernames', async () => {
    const out = await usernameGenerator({ style: 'adjective_noun', count: 10, seed: 's' });
    expect(out.items).toHaveLength(10);
    expect(new Set(out.items).size).toBe(10);
  });
  it('deterministic for fixed seed, differs for different seed', async () => {
    const a = await usernameGenerator({ count: 8, seed: 's1' });
    const b = await usernameGenerator({ count: 8, seed: 's1' });
    const c = await usernameGenerator({ count: 8, seed: 's2' });
    expect(a.items).toEqual(b.items);
    expect(a.items).not.toEqual(c.items);
  });
  it('respects max_length', async () => {
    const out = await usernameGenerator({ count: 5, max_length: 10, seed: 'x' });
    expect(out.items.every((u) => u.length <= 10)).toBe(true);
  });
});

describe('couponCodeGenerator', () => {
  it('returns count distinct codes; no_ambiguous excludes 0/O/1/I/L', async () => {
    const out = await couponCodeGenerator({ count: 12, length: 8, charset: 'no_ambiguous', seed: 'c' });
    expect(out.items).toHaveLength(12);
    expect(new Set(out.items).size).toBe(12);
    expect(out.items.join('')).not.toMatch(/[0O1IL]/);
  });
  it('applies prefix and grouping', async () => {
    const out = await couponCodeGenerator({ count: 3, length: 8, prefix: 'SAVE', group_size: 4, seed: 'g' });
    expect(out.items.every((c) => c.startsWith('SAVE-'))).toBe(true);
    expect(out.items[0]).toMatch(/SAVE-[A-Z0-9]{4}-[A-Z0-9]{4}/);
  });
  it('numeric charset is digits only', async () => {
    const out = await couponCodeGenerator({ count: 4, length: 6, charset: 'numeric', seed: 'n' });
    expect(out.items.every((c) => /^[0-9]{6}$/.test(c))).toBe(true);
  });
});

describe('invoiceIdGenerator', () => {
  it('sequential, padded, with prefix', async () => {
    const out = await invoiceIdGenerator({ count: 3, prefix: 'INV', start_number: 1001, padding: 5, date_segment: 'none', separator: '-' });
    expect(out.items).toEqual(['INV-01001', 'INV-01002', 'INV-01003']);
  });
  it('includes a date segment when requested', async () => {
    const out = await invoiceIdGenerator({ count: 1, prefix: 'INV', start_number: 1, padding: 4, date_segment: 'YYYYMMDD', separator: '-', date: '2026-06-17T00:00:00Z' });
    expect(out.items[0]).toBe('INV-20260617-0001');
  });
  it('separator none concatenates', async () => {
    const out = await invoiceIdGenerator({ count: 1, prefix: 'INV', start_number: 7, padding: 3, date_segment: 'none', separator: 'none' });
    expect(out.items[0]).toBe('INV007');
  });
});
