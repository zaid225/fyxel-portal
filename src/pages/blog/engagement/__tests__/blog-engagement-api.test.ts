// blog-engagement-api — feature-detection + envelope parsing. backendFetch is
// mocked at the module boundary; no live network.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockFetch = vi.fn();
vi.mock('@/lib/runners/backend-fetch', () => ({
  backendFetch: (...args: unknown[]) => mockFetch(...args),
  backendUrl: (p: string) => p,
}));

import {
  postReaction,
  fetchComments,
  postComment,
  subscribeNewsletter,
  checkUsername,
  claimUsername,
  BlogEngagementError,
  BlogEngagementUnavailableError,
} from '../blog-engagement-api';

/** Build a minimal Response-like object. */
function res(status: number, body: unknown, contentType = 'application/json'): Response {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (k: string) => (k.toLowerCase() === 'content-type' ? contentType : null) },
    json: async () => body,
  } as unknown as Response;
}

beforeEach(() => mockFetch.mockReset());

describe('reactions', () => {
  it('parses {likes,dislikes,mine} from the data envelope', async () => {
    mockFetch.mockResolvedValue(res(200, { success: true, data: { likes: 3, dislikes: 1, mine: 'like' } }));
    const state = await postReaction('slug', 'like');
    expect(state).toEqual({ likes: 3, dislikes: 1, mine: 'like' });
    const [path, init] = mockFetch.mock.calls[0];
    expect(path).toBe('/api/blog/public/slug/reactions');
    expect((init as { jsonBody: unknown }).jsonBody).toEqual({ kind: 'like' });
  });

  it('sends kind:null to clear a reaction', async () => {
    mockFetch.mockResolvedValue(res(200, { success: true, data: { likes: 0, dislikes: 0, mine: null } }));
    await postReaction('slug', null);
    expect((mockFetch.mock.calls[0][1] as { jsonBody: unknown }).jsonBody).toEqual({ kind: null });
  });
});

describe('comments', () => {
  it('parses the keyset page (items + nextCursor)', async () => {
    mockFetch.mockResolvedValue(
      res(200, {
        success: true,
        data: {
          items: [
            { id: 'c1', author: { kind: 'user', username: 'alex', avatarUrl: null }, bodyHtml: '<p>hi</p>', createdAt: '2026-07-14T00:00:00Z' },
            { id: 'c2', author: { kind: 'guest', name: 'Sam' }, bodyHtml: '<p>yo</p>', createdAt: '2026-07-14T00:01:00Z' },
          ],
          nextCursor: 'cur2',
        },
      }),
    );
    const page = await fetchComments('slug', null);
    expect(page.items).toHaveLength(2);
    expect(page.items[0]?.author).toMatchObject({ kind: 'user', username: 'alex' });
    expect(page.items[1]?.author).toMatchObject({ kind: 'guest', name: 'Sam' });
    expect(page.nextCursor).toBe('cur2');
  });

  it('guest post sends the honeypot + turnstile token', async () => {
    mockFetch.mockResolvedValue(res(201, { success: true, data: { id: 'c9', author: { kind: 'guest', name: 'Sam' }, bodyHtml: '<p>x</p>', createdAt: '2026-07-14T00:00:00Z' } }));
    await postComment('slug', { body: 'hello there', guestName: 'Sam', guestEmail: 's@example.com', turnstileToken: 'tok' });
    const body = (mockFetch.mock.calls[0][1] as { jsonBody: Record<string, unknown> }).jsonBody;
    expect(body).toMatchObject({ body: 'hello there', guestName: 'Sam', guestEmail: 's@example.com', website: '', turnstileToken: 'tok' });
  });

  it('authed post sends only the body', async () => {
    mockFetch.mockResolvedValue(res(201, { success: true, data: { id: 'c9', author: { kind: 'user', username: 'a' }, bodyHtml: '<p>x</p>', createdAt: '2026-07-14T00:00:00Z' } }));
    await postComment('slug', { body: 'hello there' });
    expect((mockFetch.mock.calls[0][1] as { jsonBody: unknown }).jsonBody).toEqual({ body: 'hello there' });
  });
});

describe('feature detection + error mapping', () => {
  it('bare 404 → Unavailable (hide the surface)', async () => {
    mockFetch.mockResolvedValue(res(404, '<!doctype html>', 'text/html'));
    await expect(fetchComments('slug', null)).rejects.toBeInstanceOf(BlogEngagementUnavailableError);
  });

  it('NOT_IMPLEMENTED code → Unavailable', async () => {
    mockFetch.mockResolvedValue(res(200, { success: false, error: { code: 'NOT_IMPLEMENTED' } }));
    await expect(subscribeNewsletter('x@example.com')).rejects.toBeInstanceOf(BlogEngagementUnavailableError);
  });

  it('a deployed rejection surfaces the backend code', async () => {
    mockFetch.mockResolvedValue(res(409, { success: false, error: { code: 'USERNAME_TAKEN', message: 'taken' } }));
    await expect(claimUsername('alex')).rejects.toMatchObject({ code: 'USERNAME_TAKEN' });
    await expect(claimUsername('alex')).rejects.toBeInstanceOf(BlogEngagementError);
  });

  it('username check parses {available}', async () => {
    mockFetch.mockResolvedValue(res(200, { success: true, data: { available: true } }));
    expect(await checkUsername('alex')).toEqual({ available: true });
    expect(mockFetch.mock.calls[0][0]).toBe('/api/me/username/check?u=alex');
  });
});
