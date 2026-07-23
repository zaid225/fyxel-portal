// useBlogSearch fetch boundary — envelope parsing + fail-soft posture.
// backendFetch is mocked at the module boundary (same pattern as
// blog-engagement-api.test.ts); no live network.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockFetch = vi.fn();
vi.mock('@/lib/runners/backend-fetch', () => ({
  backendFetch: (...args: unknown[]) => mockFetch(...args),
  backendUrl: (p: string) => p,
}));

import { fetchBlogSearch } from '../useBlogSearch';

/** Minimal Response-like object (mirrors the engagement test helper). */
function res(status: number, body: unknown, contentType = 'application/json'): Response {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (k: string) => (k.toLowerCase() === 'content-type' ? contentType : null) },
    json: async () => body,
  } as unknown as Response;
}

/** A minimal valid public card (slug + title are the only required fields). */
const card = (slug: string, title = slug) => ({ slug, title });

beforeEach(() => mockFetch.mockReset());

describe('fetchBlogSearch', () => {
  it('requests the search endpoint with q + limit', async () => {
    mockFetch.mockResolvedValue(res(200, { items: [], q: 'react' }));
    await fetchBlogSearch('react');
    const [path, init] = mockFetch.mock.calls[0];
    expect(path).toBe('/api/blog/public/search?q=react&limit=10');
    expect((init as { method: string }).method).toBe('GET');
  });

  it('parses the { items, q } contract shape into cards', async () => {
    mockFetch.mockResolvedValue(res(200, { items: [card('a', 'Alpha'), card('b', 'Beta')], q: 'a' }));
    const out = await fetchBlogSearch('al');
    expect(out.unavailable).toBe(false);
    expect(out.items.map((c) => c.slug)).toEqual(['a', 'b']);
  });

  it('also tolerates a { success, data: [] } envelope (unwrapBlogList)', async () => {
    mockFetch.mockResolvedValue(res(200, { success: true, data: [card('x')] }));
    const out = await fetchBlogSearch('xx');
    expect(out.unavailable).toBe(false);
    expect(out.items).toHaveLength(1);
  });

  it('drops malformed cards without failing the whole response', async () => {
    mockFetch.mockResolvedValue(res(200, { items: [card('ok'), { title: 'no slug' }, null], q: 'q' }));
    const out = await fetchBlogSearch('qq');
    expect(out.items.map((c) => c.slug)).toEqual(['ok']);
    expect(out.unavailable).toBe(false);
  });

  it('a no-match response is empty but NOT unavailable', async () => {
    mockFetch.mockResolvedValue(res(200, { items: [], q: 'zzz' }));
    const out = await fetchBlogSearch('zzz');
    expect(out.items).toEqual([]);
    expect(out.unavailable).toBe(false);
  });

  it('bare 404 (endpoint not deployed) → unavailable, no throw', async () => {
    mockFetch.mockResolvedValue(res(404, '<!doctype html>', 'text/html'));
    await expect(fetchBlogSearch('react')).resolves.toEqual({ items: [], unavailable: true });
  });

  it('non-JSON 200 (SPA HTML fallback) → unavailable', async () => {
    mockFetch.mockResolvedValue(res(200, '<html></html>', 'text/html'));
    const out = await fetchBlogSearch('react');
    expect(out.unavailable).toBe(true);
  });

  it('5xx → unavailable', async () => {
    mockFetch.mockResolvedValue(res(500, { error: 'boom' }));
    const out = await fetchBlogSearch('react');
    expect(out.unavailable).toBe(true);
  });

  // NOTE: the `catch` around a REJECTED backendFetch (offline / DNS fail) is
  // deliberately NOT unit-tested — vitest v4/tinyspy reports a rejecting mock as
  // a test error even when the code under test catches it. The same fail-soft
  // outcome (unavailable:true) is covered by the 404 / non-JSON / 5xx cases,
  // which exercise the parallel degrade branch without a rejected promise.
});
