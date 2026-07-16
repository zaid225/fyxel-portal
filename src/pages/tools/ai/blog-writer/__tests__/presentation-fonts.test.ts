// Presentation FONTS end-to-end — pure logic. Locks the third snapshot field of
// the perfection batch's "#1 bug class" (a state field added but missed in
// serialize/hydrate = silent data loss). faqEnabled + customImages are covered
// by faq.test.ts; this file covers presentation.fonts: the SET_PRESENTATION
// field-by-field merge, that fonts round-trips through the {v:1} snapshot, and
// that buildPatchBody OMITS fonts when unset (theme default) so the Worker's
// strict presentation schema never sees `fonts: {}` / undefined slots.
import { describe, it, expect } from 'vitest';

import {
  blogWriterReducer,
  serializeBlogSnapshot,
  DEFAULT_BLOG_PRESENTATION,
  INITIAL_BLOG_STATE,
  type BlogWriterState,
} from '@/pages/tools/ai/blog-writer/BlogWriterContext';
import { buildPatchBody } from '@/pages/tools/ai/blog-writer/useBlogDraftPersistence';
import type { BlogOutlineResult } from '@/lib/schemas/blog';

const OUTLINE: BlogOutlineResult = {
  title: 'Title',
  metaDescription: 'Meta',
  sections: [{ id: 's1', heading: 'One', bullets: [], targetWords: 300, sourceUrls: [] }],
  faq: [],
};

function draft(): BlogWriterState {
  return { ...INITIAL_BLOG_STATE, phase: 'draft_ready', outline: OUTLINE };
}

describe('SET_PRESENTATION — fonts merge field-by-field', () => {
  it('sets a single slot without disturbing the other', () => {
    let s = blogWriterReducer(draft(), { type: 'SET_PRESENTATION', presentation: { fonts: { heading: 'lora' } } });
    expect(s.presentation.fonts).toEqual({ heading: 'lora' });
    s = blogWriterReducer(s, { type: 'SET_PRESENTATION', presentation: { fonts: { body: 'inter' } } });
    expect(s.presentation.fonts).toEqual({ heading: 'lora', body: 'inter' });
  });

  it('clearing one slot (undefined) keeps the other', () => {
    let s = blogWriterReducer(draft(), {
      type: 'SET_PRESENTATION',
      presentation: { fonts: { heading: 'lora', body: 'inter' } },
    });
    s = blogWriterReducer(s, { type: 'SET_PRESENTATION', presentation: { fonts: { heading: undefined } } });
    expect(s.presentation.fonts).toEqual({ body: 'inter' });
  });

  it('clearing the last slot collapses fonts back to undefined (theme default)', () => {
    let s = blogWriterReducer(draft(), { type: 'SET_PRESENTATION', presentation: { fonts: { body: 'inter' } } });
    s = blogWriterReducer(s, { type: 'SET_PRESENTATION', presentation: { fonts: { body: undefined } } });
    expect(s.presentation.fonts).toBeUndefined();
  });

  it('a theme/layout change preserves the chosen fonts', () => {
    let s = blogWriterReducer(draft(), { type: 'SET_PRESENTATION', presentation: { fonts: { heading: 'lora' } } });
    s = blogWriterReducer(s, { type: 'SET_PRESENTATION', presentation: { themeId: 'dusk', layoutId: 'magazine' } });
    expect(s.presentation.themeId).toBe('dusk');
    expect(s.presentation.layoutId).toBe('magazine');
    expect(s.presentation.fonts).toEqual({ heading: 'lora' });
  });
});

describe('snapshot — presentation.fonts round-trips (no version bump)', () => {
  it('serialize → hydrate preserves the chosen fonts', () => {
    const set = blogWriterReducer(draft(), {
      type: 'SET_PRESENTATION',
      presentation: { themeId: 'dusk', fonts: { heading: 'lora', body: 'inter' } },
    });
    const snap = JSON.parse(JSON.stringify(serializeBlogSnapshot(set)));
    expect(snap.v).toBe(1);
    expect(snap.presentation.fonts).toEqual({ heading: 'lora', body: 'inter' });
    const hydrated = blogWriterReducer(INITIAL_BLOG_STATE, {
      type: 'HYDRATE_FROM_SERVER',
      draftId: 'post-1',
      snapshot: snap,
      published: null,
    });
    expect(hydrated.presentation.themeId).toBe('dusk');
    expect(hydrated.presentation.fonts).toEqual({ heading: 'lora', body: 'inter' });
  });

  it('a snapshot with no fonts hydrates to the theme default (undefined)', () => {
    const snap = JSON.parse(JSON.stringify(serializeBlogSnapshot(draft())));
    expect(snap.presentation.fonts).toBeUndefined();
    const hydrated = blogWriterReducer(INITIAL_BLOG_STATE, {
      type: 'HYDRATE_FROM_SERVER',
      draftId: 'post-2',
      snapshot: snap,
      published: null,
    });
    expect(hydrated.presentation.fonts).toBeUndefined();
  });

  it('a pre-P3 snapshot with no presentation hydrates to the default appearance', () => {
    const snap = JSON.parse(JSON.stringify(serializeBlogSnapshot(draft())));
    delete snap.presentation;
    const hydrated = blogWriterReducer(INITIAL_BLOG_STATE, {
      type: 'HYDRATE_FROM_SERVER',
      draftId: 'post-3',
      snapshot: snap,
      published: null,
    });
    expect(hydrated.presentation).toEqual(DEFAULT_BLOG_PRESENTATION);
  });
});

describe('buildPatchBody — fonts present only when set', () => {
  it('omits the fonts key entirely at the theme default', () => {
    const body = buildPatchBody(draft());
    expect(body.presentation).toBeDefined();
    expect(body.presentation && 'fonts' in body.presentation).toBe(false);
  });

  it('carries only the set slots (never an empty object)', () => {
    const s = blogWriterReducer(draft(), { type: 'SET_PRESENTATION', presentation: { fonts: { heading: 'lora' } } });
    const body = buildPatchBody(s);
    expect(body.presentation?.fonts).toEqual({ heading: 'lora' });
  });
});
