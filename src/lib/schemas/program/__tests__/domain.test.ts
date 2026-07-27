// Unit tests for normalizeDomain (Phase 0 Task 5). This is the exact test
// matrix specified in the task brief — the backend twin
// (`fyxel-backend/src/services/valuation/normalize.ts`) carries the same
// matrix so both implementations are pinned to identical behavior.

import { describe, it, expect } from 'vitest';
import { normalizeDomain } from '@/lib/schemas/program/domain';

describe('normalizeDomain', () => {
  it('strips scheme, path, query, and lowercases', () => {
    const r = normalizeDomain('HTTPS://ExAmple.COM/path?q=1');
    expect(r).toEqual({ ascii: 'example.com', unicode: 'example.com' });
  });

  it('punycode-encodes a Unicode domain and preserves the Unicode form', () => {
    const r = normalizeDomain('münchen.de');
    expect(r).toEqual({ ascii: 'xn--mnchen-3ya.de', unicode: 'münchen.de' });
  });

  it('rejects email-shaped input', () => {
    expect(normalizeDomain('a@b.com')).toEqual({ error: 'not_a_domain' });
  });

  it('rejects a single-label host with no TLD', () => {
    expect(normalizeDomain('localhost')).toEqual({ error: 'no_tld' });
  });

  it('rejects a domain over 253 chars total', () => {
    // 4 labels of 63 'a's + a 3-char TLD = 63*4 + 3 dots + 4 ('.com') = 259 chars.
    const longLabel = 'a'.repeat(63);
    const raw = `${longLabel}.${longLabel}.${longLabel}.${longLabel}.com`;
    expect(raw.length).toBeGreaterThan(253);
    expect(normalizeDomain(raw)).toEqual({ error: 'too_long' });
  });

  it('accepts exactly 253 chars and rejects exactly 254 (RFC boundary)', () => {
    const label63 = 'a'.repeat(63);
    // 63+63+63+61 label chars + 3 dots = 253 — the RFC 1035 maximum.
    const max = `${label63}.${label63}.${label63}.${'a'.repeat(61)}`;
    expect(max.length).toBe(253);
    expect(normalizeDomain(max)).toEqual({ ascii: max, unicode: max });
    // One char more (62-char final label) = 254 → too_long.
    const over = `${label63}.${label63}.${label63}.${'a'.repeat(62)}`;
    expect(over.length).toBe(254);
    expect(normalizeDomain(over)).toEqual({ error: 'too_long' });
  });

  it('accepts a multi-level subdomain with a valid ccTLD', () => {
    const r = normalizeDomain('sub.domain.co.in');
    expect(r).toEqual({ ascii: 'sub.domain.co.in', unicode: 'sub.domain.co.in' });
  });

  it('trims whitespace and lowercases a bare domain', () => {
    const r = normalizeDomain(' startup.NET ');
    expect(r).toEqual({ ascii: 'startup.net', unicode: 'startup.net' });
  });

  it('rejects empty input', () => {
    expect(normalizeDomain('')).toEqual({ error: 'empty' });
    expect(normalizeDomain('   ')).toEqual({ error: 'empty' });
  });

  it('strips an explicit port', () => {
    const r = normalizeDomain('example.com:8080');
    expect(r).toEqual({ ascii: 'example.com', unicode: 'example.com' });
  });
});
