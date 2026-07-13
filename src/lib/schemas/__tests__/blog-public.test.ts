// Track C §6 — slugify rules + the public projection mirrors (lenient zod
// shapes the /blog SPA pages parse Track B responses with).
import { describe, it, expect } from 'vitest';

import {
  BLOG_SLUG_MAX,
  isValidBlogSlug,
  parseBlogOwnPostProjection,
  parseBlogPublicCard,
  parseBlogPublicPost,
  slugifyBlogTitle,
} from '@/lib/schemas/blog';

describe('slugifyBlogTitle', () => {
  it('lowercases and dashes words', () => {
    expect(slugifyBlogTitle('Hello World')).toBe('hello-world');
  });

  it('strips diacritics (NFKD + combining-mark removal)', () => {
    expect(slugifyBlogTitle('Café Déjà Vu — Über Größe')).toBe('cafe-deja-vu-uber-groe');
  });

  it('collapses whitespace/underscores/dash runs into single dashes', () => {
    expect(slugifyBlogTitle('a  b -- c __ d')).toBe('a-b-c-d');
  });

  it('drops punctuation and trims edge dashes', () => {
    expect(slugifyBlogTitle('  ¿What?! (2026) — a "guide"…  ')).toBe('what-2026-a-guide');
    expect(slugifyBlogTitle('---')).toBe('');
  });

  it('caps at BLOG_SLUG_MAX without a trailing dash', () => {
    const long = slugifyBlogTitle('word '.repeat(60));
    expect(long.length).toBeLessThanOrEqual(BLOG_SLUG_MAX);
    expect(long.endsWith('-')).toBe(false);
    expect(isValidBlogSlug(long)).toBe(true);
  });

  it('isValidBlogSlug enforces lowercase single-dash form', () => {
    expect(isValidBlogSlug('hello-world-2')).toBe(true);
    expect(isValidBlogSlug('Hello')).toBe(false);
    expect(isValidBlogSlug('-lead')).toBe(false);
    expect(isValidBlogSlug('trail-')).toBe(false);
    expect(isValidBlogSlug('double--dash')).toBe(false);
    expect(isValidBlogSlug('')).toBe(false);
    expect(isValidBlogSlug('a'.repeat(BLOG_SLUG_MAX + 1))).toBe(false);
  });
});

describe('public post projection (lenient mirror)', () => {
  it('parses the full contract shape', () => {
    const post = parseBlogPublicPost({
      slug: 'my-post',
      title: 'My Post',
      excerpt: 'Short summary',
      html: '<h1>My Post</h1><p>Body</p>',
      author: { username: 'zaid', avatarUrl: 'https://x/a.png' },
      publishedAt: '2026-07-13T00:00:00Z',
      images: [{ url: 'https://img/x.jpg', alt: 'x', color: '#112233', thumbUrl: 'https://img/x-t.jpg' }],
      sources: [{ title: 'Src', url: 'https://src' }],
      counts: { likes: 3, dislikes: 1, comments: 2 },
      seo: { title: 'SEO', description: 'D', canonicalUrl: 'https://x/blog/my-post' },
    });
    expect(post).not.toBeNull();
    expect(post?.counts.likes).toBe(3);
    expect(post?.author?.username).toBe('zaid');
  });

  it('defaults everything optional on a minimal payload (title + html only)', () => {
    const post = parseBlogPublicPost({ title: 'T', html: '<p>x</p>' });
    expect(post).not.toBeNull();
    expect(post?.excerpt).toBeNull();
    expect(post?.author).toBeNull();
    expect(post?.images).toEqual([]);
    expect(post?.sources).toEqual([]);
    expect(post?.counts).toEqual({ likes: 0, dislikes: 0, comments: 0 });
    expect(post?.seo).toBeNull();
  });

  it('rejects a payload without html', () => {
    expect(parseBlogPublicPost({ title: 'T' })).toBeNull();
  });
});

describe('public card + own-post projections', () => {
  it('card requires a slug; the rest defaults', () => {
    const card = parseBlogPublicCard({ slug: 's', title: 'T' });
    expect(card).not.toBeNull();
    expect(card?.counts.comments).toBe(0);
    expect(parseBlogPublicCard({ title: 'T' })).toBeNull();
  });

  it('own-post projection tolerates a light draft row and a publish response', () => {
    const light = parseBlogOwnPostProjection({ id: 'p1', title: 'Draft', updatedAt: '2026-07-13' });
    expect(light).not.toBeNull();
    expect(light?.status).toBe('draft');
    const published = parseBlogOwnPostProjection({
      id: 'p1',
      slug: 'live',
      status: 'published',
      publicUrl: 'https://x/blog/live',
    });
    expect(published?.publicUrl).toBe('https://x/blog/live');
    expect(parseBlogOwnPostProjection({ title: 'no id' })).toBeNull();
  });
});
