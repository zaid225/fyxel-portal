// Track C §5 — public blog SPA route registration + blog namespace locale
// parity (existing convention: the blog-writer test pins registry + en keys;
// public pages pin the App.tsx route table + all-3-locale key parity).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import blogEn from '../../../../public/locales/en-US/blog.json';
import blogEs from '../../../../public/locales/es-ES/blog.json';
import blogHi from '../../../../public/locales/hi-IN/blog.json';

const APP_TSX = readFileSync(resolve(__dirname, '../../../App.tsx'), 'utf8');

/** Flatten leaf string paths, skipping the translator `_meta` block. */
function leafKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    if (k === '_meta') continue;
    const path = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') out.push(path);
    else if (v && typeof v === 'object') out.push(...leafKeys(v as Record<string, unknown>, path));
  }
  return out.sort();
}

describe('public blog routes (App.tsx registration)', () => {
  it('registers /blog and /blog/:slug as lazy routes', () => {
    expect(APP_TSX).toContain(`path="/blog"`);
    expect(APP_TSX).toContain(`path="/blog/:slug"`);
    expect(APP_TSX).toContain(`import('@/pages/blog/BlogIndexPage')`);
    expect(APP_TSX).toContain(`import('@/pages/blog/BlogPublicPage')`);
  });

  it('mounts them chrome-free (no Layout wrapper — the /accept-invitation pattern)', () => {
    const indexRoute = APP_TSX.match(/<Route element=\{(.+?)\} path="\/blog" \/>/);
    const postRoute = APP_TSX.match(/<Route element=\{(.+?)\} path="\/blog\/:slug" \/>/);
    expect(indexRoute?.[1]).toBeDefined();
    expect(postRoute?.[1]).toBeDefined();
    expect(indexRoute?.[1]).not.toContain('<Layout>');
    expect(postRoute?.[1]).not.toContain('<Layout>');
    // Inside the shared Suspense wrapper convention.
    expect(indexRoute?.[1]).toContain('<S>');
    expect(postRoute?.[1]).toContain('<S>');
  });
});

describe('blog namespace locale parity', () => {
  it('en-US carries the public page keys', () => {
    const keys = leafKeys(blogEn as Record<string, unknown>);
    for (const required of [
      'index_title',
      'index_subtitle',
      'index_empty',
      'load_more',
      'anonymous',
      'read_time',
      'sources_heading',
      'powered_by',
      'cta',
      'progress_aria',
      'post_error',
      'retry',
    ]) {
      expect(keys, `missing en-US blog.${required}`).toContain(required);
    }
  });

  it('es-ES and hi-IN mirror the exact en-US key set', () => {
    const en = leafKeys(blogEn as Record<string, unknown>);
    expect(leafKeys(blogEs as Record<string, unknown>)).toEqual(en);
    expect(leafKeys(blogHi as Record<string, unknown>)).toEqual(en);
  });
});
