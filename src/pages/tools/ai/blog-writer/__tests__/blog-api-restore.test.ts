// Pins the trash-view API wiring added for the "Deleted" tab:
//   • restoreBlogPost      → POST /api/blog/posts/:id/restore
//   • listOwnBlogPosts(…, 'archived') → appends ?status=archived
// Success-path assertions only: a rejecting/throwing mock is reported as a test
// failure by vitest/tinyspy even when the code catches it (see the project note
// project_test_rejecting_mock_quirk), so the fail-soft branches are exercised by
// the sibling blog-api-envelope test's Response mocks, not by rejecting here.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockBackendFetch = vi.fn();
vi.mock('@/lib/runners/backend-fetch', () => ({
  backendFetch: (...args: unknown[]) => mockBackendFetch(...args),
  backendUrl: (p: string) => p,
}));

import { restoreBlogPost, listOwnBlogPosts } from '../blog-api';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

beforeEach(() => {
  mockBackendFetch.mockReset();
});

describe('restoreBlogPost', () => {
  it('POSTs to /api/blog/posts/:id/restore and resolves void', async () => {
    mockBackendFetch.mockResolvedValue(
      jsonResponse({ success: true, data: { id: 'post-9', status: 'draft' } }),
    );
    await expect(restoreBlogPost('post-9')).resolves.toBeUndefined();
    expect(mockBackendFetch).toHaveBeenCalledWith(
      '/api/blog/posts/post-9/restore',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('URL-encodes the id in the restore path', async () => {
    mockBackendFetch.mockResolvedValue(jsonResponse({ success: true, data: {} }));
    await restoreBlogPost('a b/c');
    expect(mockBackendFetch).toHaveBeenCalledWith('/api/blog/posts/a%20b%2Fc/restore', expect.anything());
  });
});

describe('listOwnBlogPosts status selector', () => {
  const emptyPage = {
    success: true,
    data: [],
    nextCursor: null,
    counts: { total: 0, published: 0, drafts: 0 },
  };

  it('appends status=archived for the trash collection', async () => {
    mockBackendFetch.mockResolvedValue(jsonResponse(emptyPage));
    await listOwnBlogPosts(null, 12, 'archived');
    expect(mockBackendFetch).toHaveBeenCalledWith(
      expect.stringContaining('status=archived'),
      expect.anything(),
    );
  });

  it('omits the status param for the default active list', async () => {
    mockBackendFetch.mockResolvedValue(jsonResponse(emptyPage));
    await listOwnBlogPosts(null, 12);
    expect(mockBackendFetch).toHaveBeenCalledWith(
      expect.not.stringContaining('status='),
      expect.anything(),
    );
  });
});
