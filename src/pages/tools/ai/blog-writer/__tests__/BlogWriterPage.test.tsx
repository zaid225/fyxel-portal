// Smoke + unit tests for ai.blog_writer.
// Render-heavy flows depend on the Worker backend (mocked elsewhere); here we
// pin the registry/i18n surface plus the PURE pipeline logic: the reducer's
// phase machine, artifact invalidation, error-resume, and draft assembly.
import { describe, it, expect } from 'vitest';

import { SHIPPED_TOOL_PAGES } from '@/pages/tools/_shipped';
import {
  blogWriterReducer,
  INITIAL_BLOG_STATE,
  type BlogWriterState,
} from '@/pages/tools/ai/blog-writer/BlogWriterContext';
import {
  assembleDraftMarkdown,
  blogTopicFormSchema,
  isBlogAuditResult,
  isBlogOutlineResult,
  isBlogResearchResult,
  type BlogOutlineResult,
  type BlogResearchResult,
} from '@/lib/schemas/blog';
import toolsEn from '../../../../../../public/locales/en-US/tools.json';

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

const OPTIONS = { audience: '', tone: '', targetWords: 1500 };

describe('BlogWriterPage registration + locale parity', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['ai.blog_writer']).toBeDefined();
  });

  it('locale parity: en-US carries the blog_writer block incl. pipeline keys', () => {
    const block = (toolsEn as Record<string, unknown>).blog_writer as Record<string, unknown>;
    expect(block).toBeDefined();
    expect(block).toHaveProperty('title');
    expect(block).toHaveProperty('step_research');
    expect(block).toHaveProperty('writing_progress');
    expect(block).toHaveProperty('audit_caveat');
    // Autopilot (one-click create) keys.
    expect(block).toHaveProperty('auto_create');
    expect(block).toHaveProperty('guided_instead');
    expect(block).toHaveProperty('autopilot_outlining');
    expect(block).toHaveProperty('autopilot_writing');
    expect(block).toHaveProperty('autopilot_hint');
  });
});

describe('blogWriterReducer — phase machine', () => {
  it('walks the happy path research → outline → write → audit', () => {
    let s: BlogWriterState = INITIAL_BLOG_STATE;
    s = blogWriterReducer(s, { type: 'RESEARCH_START', topic: 'T', options: OPTIONS });
    expect(s.phase).toBe('researching');
    s = blogWriterReducer(s, { type: 'RESEARCH_SUCCESS', research: RESEARCH });
    expect(s.phase).toBe('research_ready');
    s = blogWriterReducer(s, { type: 'OUTLINE_START' });
    s = blogWriterReducer(s, { type: 'OUTLINE_SUCCESS', outline: OUTLINE });
    expect(s.phase).toBe('outline_ready');
    s = blogWriterReducer(s, { type: 'WRITE_START' });
    expect(s.phase).toBe('writing');
    s = blogWriterReducer(s, { type: 'SECTION_WRITTEN', sectionId: 's1', markdown: '## One\n\nBody.' });
    s = blogWriterReducer(s, { type: 'SECTION_WRITTEN', sectionId: 's2', markdown: '## Two\n\nBody.' });
    s = blogWriterReducer(s, { type: 'WRITE_DONE' });
    expect(s.phase).toBe('draft_ready');
    s = blogWriterReducer(s, { type: 'AUDIT_START' });
    s = blogWriterReducer(s, {
      type: 'AUDIT_SUCCESS',
      audit: {
        detector: null,
        stylometrics: null,
        citationCoverage: { claimsChecked: 0, claimsWithSource: 0, uncited: [] },
        suggestions: [],
        caveat: 'c',
      },
    });
    expect(s.phase).toBe('audited');
  });

  it('a NEW outline invalidates previously written sections + audit', () => {
    let s: BlogWriterState = {
      ...INITIAL_BLOG_STATE,
      phase: 'draft_ready',
      research: RESEARCH,
      outline: OUTLINE,
      sectionsMarkdown: { s1: 'x', s2: 'y' },
    };
    s = blogWriterReducer(s, { type: 'OUTLINE_SUCCESS', outline: OUTLINE });
    expect(s.sectionsMarkdown).toEqual({});
    expect(s.audit).toBeNull();
  });

  it('a fresh RESEARCH_START clears every downstream artifact', () => {
    const dirty: BlogWriterState = {
      ...INITIAL_BLOG_STATE,
      phase: 'audited',
      research: RESEARCH,
      outline: OUTLINE,
      sectionsMarkdown: { s1: 'x' },
    };
    const s = blogWriterReducer(dirty, { type: 'RESEARCH_START', topic: 'T2', options: OPTIONS });
    expect(s.research).toBeNull();
    expect(s.outline).toBeNull();
    expect(s.sectionsMarkdown).toEqual({});
    expect(s.topic).toBe('T2');
  });

  it('DISMISS_ERROR resumes at the furthest artifact still in hand', () => {
    const base: BlogWriterState = {
      ...INITIAL_BLOG_STATE,
      phase: 'error',
      error: { code: 'MODEL_UNAVAILABLE', message: null },
    };
    expect(blogWriterReducer(base, { type: 'DISMISS_ERROR' }).phase).toBe('idle');
    expect(blogWriterReducer({ ...base, research: RESEARCH }, { type: 'DISMISS_ERROR' }).phase).toBe('research_ready');
    expect(
      blogWriterReducer({ ...base, research: RESEARCH, outline: OUTLINE }, { type: 'DISMISS_ERROR' }).phase,
    ).toBe('outline_ready');
    expect(
      blogWriterReducer(
        { ...base, research: RESEARCH, outline: OUTLINE, sectionsMarkdown: { s1: 'x', s2: 'y' } },
        { type: 'DISMISS_ERROR' },
      ).phase,
    ).toBe('draft_ready');
  });

  it('WRITE_CANCELLED keeps written sections and returns to the editable outline', () => {
    let s: BlogWriterState = {
      ...INITIAL_BLOG_STATE,
      phase: 'writing',
      research: RESEARCH,
      outline: OUTLINE,
      sectionsMarkdown: { s1: 'x' },
    };
    s = blogWriterReducer(s, { type: 'WRITE_CANCELLED' });
    expect(s.phase).toBe('outline_ready');
    expect(s.sectionsMarkdown).toEqual({ s1: 'x' });
  });
});

describe('blog schemas (contract mirrors)', () => {
  it('guards accept the contract shapes', () => {
    expect(isBlogResearchResult(RESEARCH)).toBe(true);
    expect(isBlogOutlineResult(OUTLINE)).toBe(true);
    expect(
      isBlogAuditResult({
        detector: null,
        stylometrics: { burstiness: 0.5 },
        citationCoverage: { claimsChecked: 1, claimsWithSource: 0, uncited: ['x'] },
        suggestions: [{ severity: 'warn', message: 'm' }],
        caveat: 'c',
      }),
    ).toBe(true);
  });

  it('guards reject drifted shapes', () => {
    expect(isBlogResearchResult({ ...RESEARCH, sources: [{ title: 'no url' }] })).toBe(false);
    expect(isBlogOutlineResult({ ...OUTLINE, sections: [] })).toBe(false);
  });

  it('topic form bounds targetWords to 800-3000 and requires a topic', () => {
    expect(blogTopicFormSchema.safeParse({ topic: 'T', audience: '', tone: '', targetWords: 1500 }).success).toBe(true);
    expect(blogTopicFormSchema.safeParse({ topic: '', audience: '', tone: '', targetWords: 1500 }).success).toBe(false);
    expect(blogTopicFormSchema.safeParse({ topic: 'T', audience: '', tone: '', targetWords: 500 }).success).toBe(false);
  });

  it('assembleDraftMarkdown joins title + sections in OUTLINE order, skipping unwritten', () => {
    const md = assembleDraftMarkdown(OUTLINE, { s2: '## Two\n\nB.', s1: '## One\n\nA.' });
    expect(md).toBe('# Title\n\n## One\n\nA.\n\n## Two\n\nB.');
    expect(assembleDraftMarkdown(OUTLINE, { s2: '## Two\n\nB.' })).toBe('# Title\n\n## Two\n\nB.');
  });
});

// ── Images (Unsplash side-track): reducer + selector + assembly ────────────────

import { includedBlogImages } from '@/pages/tools/ai/blog-writer/BlogWriterContext';
import type { BlogImage, BlogImageSlot } from '@/lib/schemas/blog';

function img(id: string, authorName = 'Jane Doe'): BlogImage {
  return {
    id,
    url: `https://images.unsplash.com/${id}?w=1080`,
    thumbUrl: `https://images.unsplash.com/${id}?w=400`,
    width: 4000,
    height: 3000,
    color: '#123456',
    alt: `${id} alt`,
    authorName,
    authorUrl: `https://unsplash.com/@jane?utm_source=fyxel&utm_medium=referral`,
    photoUrl: `https://unsplash.com/photos/${id}?utm_source=fyxel&utm_medium=referral`,
    downloadLocation: `https://api.unsplash.com/photos/${id}/download`,
  };
}

const SLOTS: BlogImageSlot[] = [
  { sectionId: null, query: 'hero q', alt: 'Hero alt text', candidates: [img('h1'), img('h2')] },
  { sectionId: 's1', query: 's1 q', alt: 'Section one alt', candidates: [img('a1')] },
];

function stateWithImages(): BlogWriterState {
  let s = blogWriterReducer(
    { ...INITIAL_BLOG_STATE, phase: 'outline_ready', outline: OUTLINE },
    { type: 'IMAGES_START' },
  );
  s = blogWriterReducer(s, { type: 'IMAGES_SUCCESS', slots: SLOTS });
  return s;
}

describe('blogWriterReducer — images side-track', () => {
  it('IMAGES_SUCCESS defaults every slot to candidate 0, included', () => {
    const s = stateWithImages();
    expect(s.imagesStatus).toBe('ready');
    expect(s.imageSelections[0]).toEqual({ candidateIndex: 0, included: true });
    expect(s.imageSelections[1]).toEqual({ candidateIndex: 0, included: true });
    expect(s.imagesTracked).toBe(false);
  });

  it('IMAGE_SWAP wraps around; single-candidate slots ignore swaps', () => {
    let s = stateWithImages();
    s = blogWriterReducer(s, { type: 'IMAGE_SWAP', slotIndex: 0, direction: 1 });
    expect(s.imageSelections[0]!.candidateIndex).toBe(1);
    s = blogWriterReducer(s, { type: 'IMAGE_SWAP', slotIndex: 0, direction: 1 });
    expect(s.imageSelections[0]!.candidateIndex).toBe(0); // wrapped
    const before = s.imageSelections[1]!.candidateIndex;
    s = blogWriterReducer(s, { type: 'IMAGE_SWAP', slotIndex: 1, direction: 1 });
    expect(s.imageSelections[1]!.candidateIndex).toBe(before); // 1 candidate → no-op
  });

  it('IMAGE_TOGGLE flips inclusion and includedBlogImages honours it', () => {
    let s = stateWithImages();
    expect(includedBlogImages(s)).toHaveLength(2);
    s = blogWriterReducer(s, { type: 'IMAGE_TOGGLE', slotIndex: 1 });
    const included = includedBlogImages(s);
    expect(included).toHaveLength(1);
    expect(included[0]!.sectionId).toBeNull();
    expect(included[0]!.image.id).toBe('h1');
  });

  it('a NEW outline invalidates slots, selections, and the tracked flag', () => {
    let s = stateWithImages();
    s = blogWriterReducer(s, { type: 'IMAGES_TRACKED' });
    expect(s.imagesTracked).toBe(true);
    s = blogWriterReducer(s, { type: 'OUTLINE_SUCCESS', outline: OUTLINE });
    expect(s.imagesStatus).toBe('idle');
    expect(s.imageSlots).toEqual([]);
    expect(s.imageSelections).toEqual({});
    expect(s.imagesTracked).toBe(false);
  });

  it('IMAGES_UNAVAILABLE / IMAGES_ERROR clear the slots without touching the phase', () => {
    let s = stateWithImages();
    const phase = s.phase;
    s = blogWriterReducer(s, { type: 'IMAGES_ERROR' });
    expect(s.imagesStatus).toBe('error');
    expect(s.imageSlots).toEqual([]);
    expect(s.phase).toBe(phase);
  });
});

describe('assembleDraftMarkdown — image embedding + attribution', () => {
  const WRITTEN = { s1: '## One\n\nBody one.', s2: '## Two\n\nBody two.' };

  it('embeds the hero under the title and section images under their headings, with credits', () => {
    const md = assembleDraftMarkdown(OUTLINE, WRITTEN, [
      { sectionId: null, alt: 'Hero alt text', image: img('h1') },
      { sectionId: 's1', alt: 'Section one alt', image: img('a1') },
    ]);
    const lines = md.split('\n');
    expect(lines[0]).toBe('# Title');
    // Hero: image + attribution caption right under the title.
    expect(md).toContain('![Hero alt text](https://images.unsplash.com/h1?w=1080)');
    expect(md).toContain(
      '*Hero alt text — Photo by [Jane Doe](https://unsplash.com/@jane?utm_source=fyxel&utm_medium=referral) on [Unsplash](https://unsplash.com/photos/h1?utm_source=fyxel&utm_medium=referral)*',
    );
    // Section image sits between the section heading and its body.
    const headingIdx = md.indexOf('## One');
    const imgIdx = md.indexOf('![Section one alt]');
    const bodyIdx = md.indexOf('Body one.');
    expect(headingIdx).toBeGreaterThan(-1);
    expect(imgIdx).toBeGreaterThan(headingIdx);
    expect(bodyIdx).toBeGreaterThan(imgIdx);
    // Untargeted section is untouched.
    expect(md).toContain('## Two\n\nBody two.');
  });

  it('assembles image-free when nothing is included (backwards compatible)', () => {
    expect(assembleDraftMarkdown(OUTLINE, WRITTEN)).toBe(assembleDraftMarkdown(OUTLINE, WRITTEN, []));
  });

  it('falls back to image-after-block when a section does not start with a heading', () => {
    const md = assembleDraftMarkdown(
      OUTLINE,
      { s1: 'Plain paragraph without heading.' },
      [{ sectionId: 's1', alt: 'Section one alt', image: img('a1') }],
    );
    expect(md.indexOf('Plain paragraph')).toBeLessThan(md.indexOf('![Section one alt]'));
  });
});
