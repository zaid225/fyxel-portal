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
  toFaqPatchPayload,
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
