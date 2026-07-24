import { describe, expect, it } from 'vitest';
import { chooseLane, CLIENT_ONLY_MAX_BYTES, CLIENT_HARD_CAP_BYTES } from '@/lib/media-routing';

const MB = 1024 * 1024;

describe('chooseLane', () => {
  it('small files always go client, regardless of plan', () => {
    expect(chooseLane({ sizeBytes: 10 * MB, isPro: false, serverAvailable: true }).lane).toBe('client');
    expect(chooseLane({ sizeBytes: 10 * MB, isPro: true, serverAvailable: true }).lane).toBe('client');
  });
  it('large file + Pro + server available → server', () => {
    expect(chooseLane({ sizeBytes: 100 * MB, isPro: true, serverAvailable: true }).lane).toBe('server');
  });
  it('large file (<=cap) + non-Pro → client with slow hint', () => {
    const d = chooseLane({ sizeBytes: 100 * MB, isPro: false, serverAvailable: true });
    expect(d.lane).toBe('client');
    expect(d.hint).toBe('slow_client');
  });
  it('over hard cap + non-Pro → blocked with needs_pro hint', () => {
    const d = chooseLane({ sizeBytes: 300 * MB, isPro: false, serverAvailable: true });
    expect(d.lane).toBe('blocked');
    expect(d.hint).toBe('needs_pro');
  });
  it('Pro but server unavailable → falls back to client (<=cap) / blocked (>cap)', () => {
    expect(chooseLane({ sizeBytes: 100 * MB, isPro: true, serverAvailable: false }).lane).toBe('client');
    expect(chooseLane({ sizeBytes: 300 * MB, isPro: true, serverAvailable: false }).lane).toBe('blocked');
  });
  it('exposes the threshold constants', () => {
    expect(CLIENT_ONLY_MAX_BYTES).toBe(50 * MB);
    expect(CLIENT_HARD_CAP_BYTES).toBe(250 * MB);
  });
});
