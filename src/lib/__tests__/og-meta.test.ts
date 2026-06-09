// Tests for the og-meta helper (SHARE-LINK social-preview slice).
//
// Pins:
//   1. resolveOgValues — fallbacks + omitting og:url when no URL.
//   2. applyOgMeta — creates the full managed tag set in document.head.
//   3. cleanup — removes created tags and restores pre-existing ones.
//   4. SSR-safety is covered by the no-op return contract (document always
//      exists under jsdom, so we assert the cleanup is idempotent instead).

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  applyOgMeta,
  resolveOgValues,
  OG_FALLBACK_TITLE,
  OG_FALLBACK_DESCRIPTION,
} from '../og-meta';

function getContent(attr: 'property' | 'name', key: string): string | null {
  const el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  return el ? el.getAttribute('content') : null;
}

function countManaged(): number {
  return document.head.querySelectorAll('meta[data-og-managed="true"]').length;
}

beforeEach(() => {
  document.head.innerHTML = '';
});

afterEach(() => {
  document.head.innerHTML = '';
});

describe('resolveOgValues', () => {
  it('uses provided title + description', () => {
    const v = resolveOgValues({ title: 'My Share', description: 'A summary', url: 'https://x/s/abc' });
    expect(v['og:title']).toBe('My Share');
    expect(v['twitter:title']).toBe('My Share');
    expect(v['og:description']).toBe('A summary');
    expect(v['twitter:description']).toBe('A summary');
    expect(v['og:url']).toBe('https://x/s/abc');
    expect(v['twitter:card']).toBe('summary');
    expect(v['og:type']).toBe('website');
  });

  it('falls back when title/description are empty or null', () => {
    const v = resolveOgValues({ title: '   ', description: null });
    expect(v['og:title']).toBe(OG_FALLBACK_TITLE);
    expect(v['og:description']).toBe(OG_FALLBACK_DESCRIPTION);
  });

  it('omits og:url (null) when no URL is supplied', () => {
    const v = resolveOgValues({ title: 'x' });
    expect(v['og:url']).toBeNull();
  });

  it('honours an explicit og:type', () => {
    const v = resolveOgValues({ title: 'x', type: 'article' });
    expect(v['og:type']).toBe('article');
  });
});

describe('applyOgMeta — tag creation', () => {
  it('creates the managed OG + Twitter tags in document.head', () => {
    applyOgMeta({ title: 'Hello', description: 'World', url: 'https://nexvert.app/s/abc12345' });
    expect(getContent('property', 'og:title')).toBe('Hello');
    expect(getContent('property', 'og:description')).toBe('World');
    expect(getContent('property', 'og:url')).toBe('https://nexvert.app/s/abc12345');
    expect(getContent('property', 'og:type')).toBe('website');
    expect(getContent('name', 'twitter:card')).toBe('summary');
    expect(getContent('name', 'twitter:title')).toBe('Hello');
    expect(getContent('name', 'twitter:description')).toBe('World');
    // og:url present + 6 others = 7 managed tags.
    expect(countManaged()).toBe(7);
  });

  it('does not create an og:url tag when url is absent', () => {
    applyOgMeta({ title: 'Hello' });
    expect(getContent('property', 'og:url')).toBeNull();
    // 6 managed tags (no og:url).
    expect(countManaged()).toBe(6);
  });

  it('falls back to generic copy when title/summary missing', () => {
    applyOgMeta({ title: null, description: null });
    expect(getContent('property', 'og:title')).toBe(OG_FALLBACK_TITLE);
    expect(getContent('property', 'og:description')).toBe(OG_FALLBACK_DESCRIPTION);
  });
});

describe('applyOgMeta — cleanup', () => {
  it('removes every tag it created', () => {
    const cleanup = applyOgMeta({ title: 'Hello', description: 'World', url: 'https://x/s/abc' });
    expect(countManaged()).toBe(7);
    cleanup();
    expect(countManaged()).toBe(0);
    expect(getContent('property', 'og:title')).toBeNull();
  });

  it('is idempotent — calling cleanup twice is safe', () => {
    const cleanup = applyOgMeta({ title: 'Hello' });
    cleanup();
    expect(() => cleanup()).not.toThrow();
    expect(countManaged()).toBe(0);
  });

  it('restores a pre-existing (static) tag rather than deleting it', () => {
    // Simulate a static index.html og:title that did NOT come from this helper.
    const staticTag = document.createElement('meta');
    staticTag.setAttribute('property', 'og:title');
    staticTag.setAttribute('content', 'Static Nexvert title');
    document.head.appendChild(staticTag);

    const cleanup = applyOgMeta({ title: 'Runtime title', url: 'https://x/s/abc' });
    // The static tag was reused + mutated.
    expect(getContent('property', 'og:title')).toBe('Runtime title');

    cleanup();
    // After cleanup the static tag is restored, NOT removed.
    expect(getContent('property', 'og:title')).toBe('Static Nexvert title');
    expect(document.head.querySelectorAll('meta[property="og:title"]').length).toBe(1);
  });

  it('updates content in place when applied twice without cleanup between', () => {
    applyOgMeta({ title: 'First', url: 'https://x/s/a' });
    applyOgMeta({ title: 'Second', url: 'https://x/s/b' });
    expect(getContent('property', 'og:title')).toBe('Second');
    expect(getContent('property', 'og:url')).toBe('https://x/s/b');
    // No duplicate og:title tags.
    expect(document.head.querySelectorAll('meta[property="og:title"]').length).toBe(1);
  });
});
