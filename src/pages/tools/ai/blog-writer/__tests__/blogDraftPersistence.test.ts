// Track C §1 — persistence reducer additions + the {v:1} editor-state
// snapshot round-trip (serialize → schema-validate → HYDRATE_FROM_SERVER).
// Pure reducer/serializer logic only — no network, no components.
import { describe, it, expect } from 'vitest';

import {
  blogWriterReducer,
  serializeBlogSnapshot,
  INITIAL_BLOG_STATE,
  type BlogWriterState,
} from '@/pages/tools/ai/blog-writer/BlogWriterContext';
import {
  blogEditorStateSnapshotSchema,
  isBlogEditorStateSnapshot,
  type BlogEditorStateSnapshot,
  type BlogImage,
  type BlogImageSlot,
  type BlogOutlineResult,
  type BlogResearchResult,
} from '@/lib/schemas/blog';

const RESEARCH: BlogResearchResult = {
  queries: ['q1'],
  sources: [{ title: 'A', url: 'https://example.com/a', snippet: 's' }],
  keyFindings: [{ claim: 'c', sourceUrls: ['https://example.com/a'] }],
  stats: [{ value: '42%', context: 'ctx', sourceUrl: 'https://example.com/a' }],
  model_used: 'perplexity/sonar',
};

const OUTLINE: BlogOutlineResult = {
  title: 'Title',
  metaDescription: 'Meta',
  sections: [
    { id: 's1', heading: 'One', bullets: ['a'], targetWords: 300, sourceUrls: [] },
    { id: 's2', heading: 'Two', bullets: [], targetWords: 400, sourceUrls: [] },
  ],
  faq: [],
};

function img(id: string): BlogImage {
  return {
    id,
    url: `https://images.unsplash.com/${id}?w=1080`,
    thumbUrl: `https://images.unsplash.com/${id}?w=400`,
    width: 4000,
    height: 3000,
    color: '#123456',
    alt: `${id} alt`,
    authorName: 'Jane Doe',
    authorUrl: 'https://unsplash.com/@jane?utm_source=fyxel&utm_medium=referral',
    photoUrl: `https://unsplash.com/photos/${id}?utm_source=fyxel&utm_medium=referral`,
    downloadLocation: `https://api.unsplash.com/photos/${id}/download`,
  };
}

const SLOTS: BlogImageSlot[] = [
  { sectionId: null, query: 'hero q', alt: 'Hero alt', candidates: [img('h1'), img('h2')] },
  { sectionId: 's1', query: 's1 q', alt: 'S1 alt', candidates: [img('a1')] },
];

/** A fully-written pipeline state with images, ready to snapshot. */
function fullState(): BlogWriterState {
  return {
    ...INITIAL_BLOG_STATE,
    phase: 'draft_ready',
    topic: 'T',
    options: { audience: 'devs', tone: 'direct', targetWords: 1500 },
    research: RESEARCH,
    outline: OUTLINE,
    sectionsMarkdown: { s1: '## One\n\nA.', s2: '## Two\n\nB.' },
    imagesStatus: 'ready',
    imageSlots: SLOTS,
    imageSelections: {
      0: { candidateIndex: 1, included: true },
      1: { candidateIndex: 0, included: false },
    },
  };
}

describe('reducer — persistence + publish actions', () => {
  it('DRAFT_BOUND binds the server draft id', () => {
    const s = blogWriterReducer(INITIAL_BLOG_STATE, { type: 'DRAFT_BOUND', draftId: 'post-1' });
    expect(s.draftId).toBe('post-1');
  });

  it('AUTOSAVE_STATUS transitions (and no-ops on the same status)', () => {
    let s = blogWriterReducer(INITIAL_BLOG_STATE, { type: 'AUTOSAVE_STATUS', status: 'saving' });
    expect(s.autosave).toBe('saving');
    const same = blogWriterReducer(s, { type: 'AUTOSAVE_STATUS', status: 'saving' });
    expect(same).toBe(s); // identity — no spurious re-render
    s = blogWriterReducer(s, { type: 'AUTOSAVE_STATUS', status: 'off' });
    expect(s.autosave).toBe('off');
  });

  it('PUBLISH_SUCCESS / UNPUBLISHED toggle the published info', () => {
    let s = blogWriterReducer(INITIAL_BLOG_STATE, {
      type: 'PUBLISH_SUCCESS',
      slug: 'my-post',
      publicUrl: 'https://app.fyxel.com/blog/my-post',
    });
    expect(s.published).toEqual({ slug: 'my-post', publicUrl: 'https://app.fyxel.com/blog/my-post' });
    s = blogWriterReducer(s, { type: 'UNPUBLISHED' });
    expect(s.published).toBeNull();
  });

  it('SCHEDULE_SUCCESS / UNSCHEDULED toggle the scheduled info (and clear published)', () => {
    const live: BlogWriterState = {
      ...INITIAL_BLOG_STATE,
      published: { slug: 'my-post', publicUrl: 'https://app.fyxel.com/blog/my-post' },
    };
    let s = blogWriterReducer(live, {
      type: 'SCHEDULE_SUCCESS',
      slug: 'my-post',
      scheduledAt: '2099-01-01T00:00:00.000Z',
    });
    expect(s.scheduled).toEqual({ slug: 'my-post', scheduledAt: '2099-01-01T00:00:00.000Z' });
    expect(s.published).toBeNull(); // scheduling supersedes a live post
    s = blogWriterReducer(s, { type: 'UNSCHEDULED' });
    expect(s.scheduled).toBeNull();
  });

  it('PUBLISH_SUCCESS clears a pending schedule (publishing now wins)', () => {
    const queued: BlogWriterState = {
      ...INITIAL_BLOG_STATE,
      scheduled: { slug: 'my-post', scheduledAt: '2099-01-01T00:00:00.000Z' },
    };
    const s = blogWriterReducer(queued, {
      type: 'PUBLISH_SUCCESS',
      slug: 'my-post',
      publicUrl: 'https://app.fyxel.com/blog/my-post',
    });
    expect(s.scheduled).toBeNull();
    expect(s.published).toEqual({ slug: 'my-post', publicUrl: 'https://app.fyxel.com/blog/my-post' });
  });

  it('RESEARCH_START keeps the server binding (same draft, new run) but clears artifacts', () => {
    const bound: BlogWriterState = {
      ...fullState(),
      draftId: 'post-1',
      autosave: 'saved',
      published: { slug: 'live', publicUrl: 'https://x/blog/live' },
    };
    const s = blogWriterReducer(bound, {
      type: 'RESEARCH_START',
      topic: 'T2',
      options: { audience: '', tone: '', targetWords: 1500 },
    });
    expect(s.draftId).toBe('post-1');
    expect(s.autosave).toBe('saved');
    expect(s.published).toEqual({ slug: 'live', publicUrl: 'https://x/blog/live' });
    expect(s.research).toBeNull();
    expect(s.outline).toBeNull();
    expect(s.sectionsMarkdown).toEqual({});
  });

  it('RESET clears the binding entirely', () => {
    const bound: BlogWriterState = { ...fullState(), draftId: 'post-1', autosave: 'saved' };
    const s = blogWriterReducer(bound, { type: 'RESET' });
    expect(s.draftId).toBeNull();
    expect(s.autosave).toBe('idle');
    expect(s.published).toBeNull();
  });
});

describe('snapshot — serialize → validate → hydrate round-trip', () => {
  it('serializes a complete draft to a schema-valid {v:1} snapshot', () => {
    const snap = serializeBlogSnapshot(fullState());
    expect(snap.v).toBe(1);
    expect(snap.resume).toBe('draft_ready');
    expect(isBlogEditorStateSnapshot(snap)).toBe(true);
    // JSON round-trip stays valid (this is exactly what PATCH sends).
    const parsed = blogEditorStateSnapshotSchema.safeParse(JSON.parse(JSON.stringify(snap)));
    expect(parsed.success).toBe(true);
  });

  it('HYDRATE_FROM_SERVER rebuilds every artifact and resumes at draft_ready', () => {
    const source = fullState();
    const snap = JSON.parse(JSON.stringify(serializeBlogSnapshot(source))) as BlogEditorStateSnapshot;
    const s = blogWriterReducer(INITIAL_BLOG_STATE, {
      type: 'HYDRATE_FROM_SERVER',
      draftId: 'post-9',
      snapshot: snap,
      published: null,
    });
    expect(s.phase).toBe('draft_ready');
    expect(s.draftId).toBe('post-9');
    expect(s.topic).toBe('T');
    expect(s.options).toEqual(source.options);
    expect(s.research).toEqual(RESEARCH);
    expect(s.outline).toEqual(OUTLINE);
    expect(s.sectionsMarkdown).toEqual(source.sectionsMarkdown);
    expect(s.imageSlots).toEqual(SLOTS);
    // String JSON keys land back as NUMERIC selection keys.
    expect(s.imageSelections[0]).toEqual({ candidateIndex: 1, included: true });
    expect(s.imageSelections[1]).toEqual({ candidateIndex: 0, included: false });
    expect(s.imagesStatus).toBe('ready');
  });

  it('a mid-write snapshot resumes at the editable outline (partial sections kept)', () => {
    const partial: BlogWriterState = {
      ...fullState(),
      phase: 'writing',
      sectionsMarkdown: { s1: '## One\n\nA.' },
    };
    const snap = serializeBlogSnapshot(partial);
    expect(snap.resume).toBe('outline_ready');
    const s = blogWriterReducer(INITIAL_BLOG_STATE, {
      type: 'HYDRATE_FROM_SERVER',
      draftId: 'post-9',
      snapshot: snap,
      published: null,
    });
    expect(s.phase).toBe('outline_ready');
    expect(s.sectionsMarkdown).toEqual({ s1: '## One\n\nA.' });
  });

  it('research-only and empty snapshots resume at research_ready / idle', () => {
    const researchOnly = serializeBlogSnapshot({ ...INITIAL_BLOG_STATE, topic: 'T', research: RESEARCH });
    expect(researchOnly.resume).toBe('research_ready');
    expect(
      blogWriterReducer(INITIAL_BLOG_STATE, {
        type: 'HYDRATE_FROM_SERVER',
        draftId: 'd',
        snapshot: researchOnly,
        published: null,
      }).phase,
    ).toBe('research_ready');
    const empty = serializeBlogSnapshot(INITIAL_BLOG_STATE);
    expect(empty.resume).toBe('idle');
  });

  it('version guard: a future snapshot version is IGNORED (state unchanged)', () => {
    const snap = { ...serializeBlogSnapshot(fullState()), v: 2 } as unknown as BlogEditorStateSnapshot;
    const s = blogWriterReducer(INITIAL_BLOG_STATE, {
      type: 'HYDRATE_FROM_SERVER',
      draftId: 'post-9',
      snapshot: snap,
      published: null,
    });
    expect(s).toBe(INITIAL_BLOG_STATE);
    // …and the schema guard rejects it before dispatch anyway.
    expect(isBlogEditorStateSnapshot(snap)).toBe(false);
  });

  it('hydrate carries the published info through', () => {
    const snap = serializeBlogSnapshot(fullState());
    const s = blogWriterReducer(INITIAL_BLOG_STATE, {
      type: 'HYDRATE_FROM_SERVER',
      draftId: 'post-9',
      snapshot: snap,
      published: { slug: 'live', publicUrl: 'https://x/blog/live' },
    });
    expect(s.published).toEqual({ slug: 'live', publicUrl: 'https://x/blog/live' });
  });

  it('hydrate carries the scheduled info through (and defaults to null when omitted)', () => {
    const snap = serializeBlogSnapshot(fullState());
    const scheduled = blogWriterReducer(INITIAL_BLOG_STATE, {
      type: 'HYDRATE_FROM_SERVER',
      draftId: 'post-9',
      snapshot: snap,
      published: null,
      scheduled: { slug: 'soon', scheduledAt: '2099-01-01T00:00:00.000Z' },
    });
    expect(scheduled.scheduled).toEqual({ slug: 'soon', scheduledAt: '2099-01-01T00:00:00.000Z' });
    const noSchedule = blogWriterReducer(INITIAL_BLOG_STATE, {
      type: 'HYDRATE_FROM_SERVER',
      draftId: 'post-9',
      snapshot: snap,
      published: null,
    });
    expect(noSchedule.scheduled).toBeNull();
  });
});
