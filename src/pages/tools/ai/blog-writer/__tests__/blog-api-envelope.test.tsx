// Confirms the own-list envelope contract: the backend returns
// { success, data:[...], nextCursor, counts, monthly } (data = ARRAY, with
// counts/monthly/nextCursor as SIBLINGS). This test pins whether the FE client
// preserves those siblings — the Batch 8 credits-overflow flow depends on
// counts.monthly / monthly being surfaced.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockBackendFetch = vi.fn();
vi.mock('@/lib/runners/backend-fetch', () => ({
  backendFetch: (...args: unknown[]) => mockBackendFetch(...args),
  backendUrl: (p: string) => p,
}));

import { listOwnBlogPosts, getBlogMonthlyQuota } from '../blog-api';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

// The EXACT shape backend/src/routes/blog/posts.ts returns for GET /api/blog/posts.
const backendEnvelope = {
  success: true,
  data: [
    {
      id: 'post-1',
      title: 'Hello',
      slug: 'hello',
      status: 'published',
      publishedAt: '2026-07-10T12:00:00.000Z',
      updatedAt: '2026-07-10T12:00:00.000Z',
    },
  ],
  nextCursor: 'CURSOR_ABC',
  counts: { total: 7, published: 3, drafts: 4 },
  monthly: { used: 5, limit: 5, overflowCost: 10, creditBalance: 40 },
};

beforeEach(() => {
  mockBackendFetch.mockReset().mockResolvedValue(jsonResponse(backendEnvelope));
});

describe('own-list envelope preservation', () => {
  it('preserves nextCursor from the backend envelope', async () => {
    const page = await listOwnBlogPosts(null, 12);
    expect(page.items).toHaveLength(1);
    expect(page.nextCursor).toBe('CURSOR_ABC');
  });

  it('preserves author-wide counts', async () => {
    const page = await listOwnBlogPosts(null, 12);
    expect(page.counts.total).toBe(7);
    expect(page.counts.published).toBe(3);
    expect(page.counts.drafts).toBe(4);
  });

  it('surfaces the monthly quota (credits-overflow source)', async () => {
    const quota = await getBlogMonthlyQuota();
    expect(quota).not.toBeNull();
    expect(quota).toMatchObject({ used: 5, limit: 5, overflowCost: 10, creditBalance: 40 });
  });
});
