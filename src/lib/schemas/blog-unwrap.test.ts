// src/lib/schemas/blog-unwrap.test.ts
//
// Pins unwrapBlogList against EVERY envelope the public blog endpoints
// actually return. Two separate live incidents (2026-07-18) came from this
// one function guessing wrong and silently rendering an empty hub while the
// API was returning posts:
//
//   /api/blog/public           → { success, data: Card[], nextCursor }
//   /api/blog/public/tag/:slug → { success, data: { tag, posts: Card[] }, nextCursor }
//
// A wrong guess here is invisible — no error, no empty-state distinction,
// just a blog that looks like it has no posts. Hence the exhaustive coverage.

import { describe, it, expect } from 'vitest';

import { unwrapBlogList } from './blog';

const CARD = { slug: 'a-post', title: 'A Post' };

describe('unwrapBlogList', () => {
  it('reads the hub shape: data is the array, cursor is its SIBLING', () => {
    const out = unwrapBlogList({ success: true, data: [CARD], nextCursor: 'cur-1' });
    expect(out.items).toEqual([CARD]);
    expect(out.nextCursor).toBe('cur-1');
  });

  it('reads the tag-hub shape: data.posts + data.tag', () => {
    const out = unwrapBlogList({
      success: true,
      data: { tag: { slug: 'ai', name: 'AI' }, posts: [CARD] },
      nextCursor: null,
    });
    expect(out.items).toEqual([CARD]);
    expect(out.tagName).toBe('AI');
    expect(out.nextCursor).toBeNull();
  });

  it('reads the nested shape: data.items + data.nextCursor', () => {
    const out = unwrapBlogList({ data: { items: [CARD], nextCursor: 'cur-2' } });
    expect(out.items).toEqual([CARD]);
    expect(out.nextCursor).toBe('cur-2');
  });

  it('reads a bare top-level array', () => {
    expect(unwrapBlogList([CARD]).items).toEqual([CARD]);
  });

  it('never confuses an empty result with a shape it cannot read', () => {
    expect(unwrapBlogList({ success: true, data: [], nextCursor: null }).items).toEqual([]);
    expect(unwrapBlogList({ success: true, data: { tag: null, posts: [] } }).items).toEqual([]);
  });

  it('treats an empty-string cursor as "no more pages" (not a valid cursor)', () => {
    expect(unwrapBlogList({ data: [CARD], nextCursor: '' }).nextCursor).toBeNull();
  });

  it('survives malformed bodies without throwing', () => {
    for (const bad of [null, undefined, 0, 'nope', { data: 42 }, {}]) {
      const out = unwrapBlogList(bad);
      expect(out.items).toEqual([]);
      expect(out.nextCursor).toBeNull();
    }
  });

  it('regression: does NOT read .items off an array (the original hub bug)', () => {
    // The old reader did `(body.data ?? body).items` — on an array that is
    // undefined, so it returned [] for a perfectly good 4-post response.
    const out = unwrapBlogList({ success: true, data: [CARD, CARD, CARD, CARD], nextCursor: null });
    expect(out.items).toHaveLength(4);
  });
});
