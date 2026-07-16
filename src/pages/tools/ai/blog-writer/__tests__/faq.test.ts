// FAQ end-to-end — pure logic. Covers the SET_FAQ reducer action, that FAQ
// round-trips through the {v:1} snapshot (it rides on outline.faq — no snapshot
// change), the toFaqPatchPayload wire filter, and that buildPatchBody carries
// the faq key. No network, no components.
import { describe, it, expect } from 'vitest';

import {
  blogWriterReducer,
  serializeBlogSnapshot,
  INITIAL_BLOG_STATE,
  type BlogWriterState,
} from '@/pages/tools/ai/blog-writer/BlogWriterContext';
import { buildPatchBody } from '@/pages/tools/ai/blog-writer/useBlogDraftPersistence';
import {
  BLOG_FAQ_MAX,
  assembleDraftMarkdown,
  customToIncludedImage,
  toFaqPatchPayload,
  validateBlogImageFile,
  BLOG_IMAGE_UPLOAD_MAX_BYTES,
  type BlogCustomImage,
  type BlogOutlineResult,
} from '@/lib/schemas/blog';

const OUTLINE: BlogOutlineResult = {
  title: 'Title',
  metaDescription: 'Meta',
  sections: [{ id: 's1', heading: 'One', bullets: [], targetWords: 300, sourceUrls: [] }],
  faq: [],
};

/** A draft with an outline (so SET_FAQ has somewhere to write). */
function draftWithOutline(faq: { q: string; a: string }[] = []): BlogWriterState {
  return { ...INITIAL_BLOG_STATE, phase: 'draft_ready', outline: { ...OUTLINE, faq } };
}

describe('reducer — SET_FAQ', () => {
  it('writes the FAQ pairs onto the outline', () => {
    const s = blogWriterReducer(draftWithOutline(), {
      type: 'SET_FAQ',
      faq: [{ q: 'Q1', a: 'A1' }],
    });
    expect(s.outline?.faq).toEqual([{ q: 'Q1', a: 'A1' }]);
  });

  it('no-ops when there is no outline (nowhere to store FAQ)', () => {
    const s = blogWriterReducer(INITIAL_BLOG_STATE, { type: 'SET_FAQ', faq: [{ q: 'Q', a: 'A' }] });
    expect(s).toBe(INITIAL_BLOG_STATE);
    expect(s.outline).toBeNull();
  });

  it('caps at BLOG_FAQ_MAX pairs', () => {
    const many = Array.from({ length: BLOG_FAQ_MAX + 4 }, (_, i) => ({ q: `Q${i}`, a: `A${i}` }));
    const s = blogWriterReducer(draftWithOutline(), { type: 'SET_FAQ', faq: many });
    expect(s.outline?.faq).toHaveLength(BLOG_FAQ_MAX);
  });

  it('leaves other outline fields untouched', () => {
    const s = blogWriterReducer(draftWithOutline(), { type: 'SET_FAQ', faq: [{ q: 'Q', a: 'A' }] });
    expect(s.outline?.title).toBe('Title');
    expect(s.outline?.sections).toHaveLength(1);
  });
});

describe('snapshot — FAQ round-trips on outline.faq (no version bump)', () => {
  it('serialize → hydrate preserves the FAQ pairs', () => {
    const faq = [
      { q: 'Question one?', a: 'Answer one.' },
      { q: 'Question two?', a: 'Answer two.' },
    ];
    const snap = JSON.parse(JSON.stringify(serializeBlogSnapshot(draftWithOutline(faq))));
    expect(snap.v).toBe(1); // still the current version — FAQ needs no bump
    const hydrated = blogWriterReducer(INITIAL_BLOG_STATE, {
      type: 'HYDRATE_FROM_SERVER',
      draftId: 'post-9',
      snapshot: snap,
      published: null,
    });
    expect(hydrated.outline?.faq).toEqual(faq);
  });
});

describe('toFaqPatchPayload — the exact wire filter', () => {
  it('drops incomplete pairs (either side blank) so a half-typed row never 400s', () => {
    const out = toFaqPatchPayload([
      { q: 'complete', a: 'answer' },
      { q: 'question only', a: '' },
      { q: '', a: 'answer only' },
      { q: '   ', a: '   ' },
    ]);
    expect(out).toEqual([{ q: 'complete', a: 'answer' }]);
  });

  it('trims whitespace and caps at 8 pairs', () => {
    const out = toFaqPatchPayload(
      Array.from({ length: 12 }, (_, i) => ({ q: `  Q${i}  `, a: `  A${i}  ` })),
    );
    expect(out).toHaveLength(8);
    expect(out[0]).toEqual({ q: 'Q0', a: 'A0' });
  });

  it('clamps to the PATCH wire ceilings (q≤500, a≤4000)', () => {
    const [only] = toFaqPatchPayload([{ q: 'x'.repeat(900), a: 'y'.repeat(9000) }]);
    expect(only?.q.length).toBe(500);
    expect(only?.a.length).toBe(4000);
  });
});

describe('buildPatchBody — carries faq under the exact wire key', () => {
  it('includes only complete FAQ pairs on the PATCH body', () => {
    const state = draftWithOutline([
      { q: 'Real question?', a: 'Real answer.' },
      { q: 'Half filled', a: '' },
    ]);
    const body = buildPatchBody(state);
    expect(body.faq).toEqual([{ q: 'Real question?', a: 'Real answer.' }]);
  });

  it('sends an empty array (clear FAQ) when the outline has none', () => {
    const body = buildPatchBody(draftWithOutline([]));
    expect(body.faq).toEqual([]);
  });
});

describe('FAQ include/exclude toggle (faqEnabled)', () => {
  it('SET_FAQ_ENABLED flips the flag (and no-ops on the same value)', () => {
    const off = blogWriterReducer(draftWithOutline(), { type: 'SET_FAQ_ENABLED', enabled: false });
    expect(off.faqEnabled).toBe(false);
    const same = blogWriterReducer(off, { type: 'SET_FAQ_ENABLED', enabled: false });
    expect(same).toBe(off); // identity — no spurious re-render
  });

  it('defaults to true and KEEPS the pairs in state when disabled', () => {
    const state = draftWithOutline([{ q: 'Q1', a: 'A1' }]);
    expect(state.faqEnabled).toBe(true);
    const off = blogWriterReducer(state, { type: 'SET_FAQ_ENABLED', enabled: false });
    // Pairs are preserved on the outline — only the wire payload drops them.
    expect(off.outline?.faq).toEqual([{ q: 'Q1', a: 'A1' }]);
  });

  it('buildPatchBody sends faq:[] when disabled, and the pairs when re-enabled', () => {
    const on = draftWithOutline([{ q: 'Q1', a: 'A1' }]);
    expect(buildPatchBody(on).faq).toEqual([{ q: 'Q1', a: 'A1' }]);
    const off = blogWriterReducer(on, { type: 'SET_FAQ_ENABLED', enabled: false });
    expect(buildPatchBody(off).faq).toEqual([]);
    const back = blogWriterReducer(off, { type: 'SET_FAQ_ENABLED', enabled: true });
    expect(buildPatchBody(back).faq).toEqual([{ q: 'Q1', a: 'A1' }]);
  });

  it('faqEnabled round-trips through the {v:1} snapshot; absent hydrates to true', () => {
    const off = blogWriterReducer(draftWithOutline([{ q: 'Q', a: 'A' }]), {
      type: 'SET_FAQ_ENABLED',
      enabled: false,
    });
    const snap = JSON.parse(JSON.stringify(serializeBlogSnapshot(off)));
    expect(snap.faqEnabled).toBe(false);
    const hydrated = blogWriterReducer(INITIAL_BLOG_STATE, {
      type: 'HYDRATE_FROM_SERVER',
      draftId: 'p',
      snapshot: snap,
      published: null,
    });
    expect(hydrated.faqEnabled).toBe(false);

    // A pre-toggle snapshot (no faqEnabled key) hydrates to true.
    delete snap.faqEnabled;
    const legacy = blogWriterReducer(INITIAL_BLOG_STATE, {
      type: 'HYDRATE_FROM_SERVER',
      draftId: 'p',
      snapshot: snap,
      published: null,
    });
    expect(legacy.faqEnabled).toBe(true);
  });
});

describe('custom images — provenance rides through buildPatchBody', () => {
  function custom(id: string, source: BlogCustomImage['source']): BlogCustomImage {
    return {
      id,
      sectionId: null,
      url: `https://cdn.fyxel.com/${id}.png`,
      thumbUrl: `https://cdn.fyxel.com/${id}-thumb.png`,
      alt: `${id} alt`,
      color: null,
      source,
    };
  }

  it('ADD/REMOVE/UPDATE_CUSTOM_IMAGE manage the customImages list', () => {
    let s = blogWriterReducer(draftWithOutline(), { type: 'ADD_CUSTOM_IMAGE', image: custom('a', 'ai') });
    s = blogWriterReducer(s, { type: 'ADD_CUSTOM_IMAGE', image: custom('b', 'upload') });
    expect(s.customImages.map((i) => i.id)).toEqual(['a', 'b']);
    s = blogWriterReducer(s, { type: 'UPDATE_CUSTOM_IMAGE', id: 'a', patch: { alt: 'new alt' } });
    expect(s.customImages.find((i) => i.id === 'a')?.alt).toBe('new alt');
    s = blogWriterReducer(s, { type: 'REMOVE_CUSTOM_IMAGE', id: 'a' });
    expect(s.customImages.map((i) => i.id)).toEqual(['b']);
  });

  it('buildPatchBody images carry the source union (ai/upload/external)', () => {
    let s = draftWithOutline();
    s = blogWriterReducer(s, { type: 'ADD_CUSTOM_IMAGE', image: custom('a', 'ai') });
    s = blogWriterReducer(s, { type: 'ADD_CUSTOM_IMAGE', image: custom('u', 'upload') });
    s = blogWriterReducer(s, { type: 'ADD_CUSTOM_IMAGE', image: custom('e', 'external') });
    const sources = (buildPatchBody(s).images ?? []).map((i) => i.source);
    expect(sources).toEqual(['ai', 'upload', 'external']);
  });

  it('a custom (non-Unsplash) image embeds WITHOUT the attribution caption', () => {
    const md = assembleDraftMarkdown(OUTLINE, { s1: '## One\n\nBody.' }, [
      customToIncludedImage(custom('a', 'upload')),
    ]);
    expect(md).toContain('![a alt](https://cdn.fyxel.com/a.png)');
    expect(md).not.toContain('Photo by');
    expect(md).not.toContain('Unsplash');
  });

  it('customImages round-trip through the {v:1} snapshot', () => {
    const s = blogWriterReducer(draftWithOutline(), { type: 'ADD_CUSTOM_IMAGE', image: custom('a', 'upload') });
    const snap = JSON.parse(JSON.stringify(serializeBlogSnapshot(s)));
    const hydrated = blogWriterReducer(INITIAL_BLOG_STATE, {
      type: 'HYDRATE_FROM_SERVER',
      draftId: 'p',
      snapshot: snap,
      published: null,
    });
    expect(hydrated.customImages).toEqual([custom('a', 'upload')]);
  });
});

describe('validateBlogImageFile — client-side pre-check', () => {
  it('accepts an allowlisted image under the size cap', () => {
    expect(validateBlogImageFile({ type: 'image/png', size: 1024 })).toBeNull();
    expect(validateBlogImageFile({ type: 'image/webp', size: BLOG_IMAGE_UPLOAD_MAX_BYTES })).toBeNull();
  });

  it('rejects a disallowed type with INVALID_FILE_TYPE', () => {
    expect(validateBlogImageFile({ type: 'image/svg+xml', size: 10 })?.code).toBe('INVALID_FILE_TYPE');
    expect(validateBlogImageFile({ type: 'application/pdf', size: 10 })?.code).toBe('INVALID_FILE_TYPE');
  });

  it('rejects an oversize file with PAYLOAD_TOO_LARGE', () => {
    expect(
      validateBlogImageFile({ type: 'image/jpeg', size: BLOG_IMAGE_UPLOAD_MAX_BYTES + 1 })?.code,
    ).toBe('PAYLOAD_TOO_LARGE');
  });
});
