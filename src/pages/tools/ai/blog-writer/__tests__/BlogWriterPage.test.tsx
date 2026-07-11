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
