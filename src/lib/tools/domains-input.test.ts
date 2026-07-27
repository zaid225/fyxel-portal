import { describe, it, expect } from 'vitest';
import { parseDomainsInput, parseBulkDomainsInput, MAX_DOMAINS_PER_LOOKUP } from './domains-input';

describe('parseDomainsInput', () => {
  it('splits on commas', () => {
    expect(parseDomainsInput('example.com,foo.org,bar.net')).toMatchObject({
      items: ['example.com', 'foo.org', 'bar.net'],
      totalCount: 3,
      wasCapped: false,
    });
  });

  it('splits on newlines', () => {
    expect(parseDomainsInput('example.com\nfoo.org\nbar.net').items).toEqual([
      'example.com',
      'foo.org',
      'bar.net',
    ]);
  });

  it('splits on plain whitespace', () => {
    expect(parseDomainsInput('example.com foo.org   bar.net').items).toEqual([
      'example.com',
      'foo.org',
      'bar.net',
    ]);
  });

  it('splits on a mix of separators in one blob', () => {
    expect(parseDomainsInput('example.com, foo.org\nbar.net  baz.io').items).toEqual([
      'example.com',
      'foo.org',
      'bar.net',
      'baz.io',
    ]);
  });

  it('trims whitespace around tokens', () => {
    expect(parseDomainsInput('  example.com  ,  foo.org  ').items).toEqual([
      'example.com',
      'foo.org',
    ]);
  });

  it('drops empty tokens from repeated separators', () => {
    expect(parseDomainsInput('example.com,,,foo.org\n\n\nbar.net').items).toEqual([
      'example.com',
      'foo.org',
      'bar.net',
    ]);
  });

  it('returns empty for blank input', () => {
    expect(parseDomainsInput('')).toEqual({ items: [], totalCount: 0, wasCapped: false });
    expect(parseDomainsInput('   \n  ')).toEqual({ items: [], totalCount: 0, wasCapped: false });
  });

  it('dedupes case-insensitively, first occurrence wins', () => {
    const result = parseDomainsInput('Example.com, example.com, EXAMPLE.COM, other.org');
    expect(result.items).toEqual(['Example.com', 'other.org']);
    expect(result.totalCount).toBe(2);
  });

  it('caps at MAX_DOMAINS_PER_LOOKUP and flags the overflow', () => {
    const twelve = Array.from({ length: 12 }, (_, i) => `d${i}.com`).join(',');
    const result = parseDomainsInput(twelve);
    expect(result.items).toHaveLength(MAX_DOMAINS_PER_LOOKUP);
    expect(result.items).toEqual(Array.from({ length: 10 }, (_, i) => `d${i}.com`));
    expect(result.totalCount).toBe(12);
    expect(result.wasCapped).toBe(true);
  });

  it('does not flag overflow when exactly at the cap', () => {
    const ten = Array.from({ length: 10 }, (_, i) => `d${i}.com`).join(',');
    const result = parseDomainsInput(ten);
    expect(result.items).toHaveLength(10);
    expect(result.wasCapped).toBe(false);
  });
});

describe('parseBulkDomainsInput', () => {
  it('splits, trims, and dedupes like parseDomainsInput', () => {
    const result = parseBulkDomainsInput('Example.com, example.com\nfoo.org   bar.net');
    expect(result.items).toEqual(['Example.com', 'foo.org', 'bar.net']);
    expect(result.totalCount).toBe(3);
  });

  it('does NOT cap at MAX_DOMAINS_PER_LOOKUP — bulk allows far more than 10', () => {
    const many = Array.from({ length: MAX_DOMAINS_PER_LOOKUP + 5 }, (_, i) => `d${i}.com`).join(',');
    const result = parseBulkDomainsInput(many);
    expect(result.items).toHaveLength(MAX_DOMAINS_PER_LOOKUP + 5);
    expect(result.totalCount).toBe(MAX_DOMAINS_PER_LOOKUP + 5);
  });

  it('returns empty for blank input', () => {
    expect(parseBulkDomainsInput('')).toEqual({ items: [], totalCount: 0 });
  });
});
