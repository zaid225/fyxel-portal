// Generation timeline stageLog — PURE reducer tests (blog-pillars §4).
// The page dispatches STAGE_LOG_START on each phase call and STAGE_LOG_END on
// the result; these pin append/close semantics, per-section matching,
// re-run rows, WRITE_RESUME, and the reset boundaries.
import { describe, it, expect } from 'vitest';

import {
  blogWriterReducer,
  INITIAL_BLOG_STATE,
  type BlogWriterState,
} from '@/pages/tools/ai/blog-writer/BlogWriterContext';

const OPTIONS = { audience: '', tone: '', targetWords: 1500 };

describe('blogWriterReducer — stageLog', () => {
  it('STAGE_LOG_START appends a running entry with the supplied timestamp', () => {
    const s = blogWriterReducer(INITIAL_BLOG_STATE, {
      type: 'STAGE_LOG_START',
      phase: 'research',
      at: 1_000,
    });
    expect(s.stageLog).toEqual([
      { phase: 'research', sectionId: null, status: 'running', startedAt: 1_000 },
    ]);
  });

  it('STAGE_LOG_END closes the running entry with status + durationMs', () => {
    let s = blogWriterReducer(INITIAL_BLOG_STATE, { type: 'STAGE_LOG_START', phase: 'research', at: 1_000 });
    s = blogWriterReducer(s, { type: 'STAGE_LOG_END', phase: 'research', status: 'done', at: 3_500 });
    expect(s.stageLog).toEqual([
      { phase: 'research', sectionId: null, status: 'done', startedAt: 1_000, durationMs: 2_500 },
    ]);
  });

  it('STAGE_LOG_END is a no-op when no matching running entry exists', () => {
    const s = blogWriterReducer(INITIAL_BLOG_STATE, {
      type: 'STAGE_LOG_END',
      phase: 'audit',
      status: 'done',
      at: 100,
    });
    expect(s).toBe(INITIAL_BLOG_STATE);
  });

  it('write_section entries match by sectionId — closing s2 leaves s1 running', () => {
    let s = blogWriterReducer(INITIAL_BLOG_STATE, {
      type: 'STAGE_LOG_START', phase: 'write_section', sectionId: 's1', at: 10,
    });
    s = blogWriterReducer(s, { type: 'STAGE_LOG_START', phase: 'write_section', sectionId: 's2', at: 20 });
    s = blogWriterReducer(s, {
      type: 'STAGE_LOG_END', phase: 'write_section', sectionId: 's2', status: 'failed', at: 50,
    });
    expect(s.stageLog[0]).toMatchObject({ sectionId: 's1', status: 'running' });
    expect(s.stageLog[1]).toMatchObject({ sectionId: 's2', status: 'failed', durationMs: 30 });
  });

  it('a re-run appends a FRESH row and END closes the newest running one', () => {
    let s = blogWriterReducer(INITIAL_BLOG_STATE, { type: 'STAGE_LOG_START', phase: 'audit', at: 0 });
    s = blogWriterReducer(s, { type: 'STAGE_LOG_END', phase: 'audit', status: 'failed', at: 100 });
    // Re-run: a second audit row.
    s = blogWriterReducer(s, { type: 'STAGE_LOG_START', phase: 'audit', at: 200 });
    s = blogWriterReducer(s, { type: 'STAGE_LOG_END', phase: 'audit', status: 'done', at: 260 });
    expect(s.stageLog).toHaveLength(2);
    expect(s.stageLog[0]).toMatchObject({ status: 'failed', durationMs: 100 });
    expect(s.stageLog[1]).toMatchObject({ status: 'done', durationMs: 60 });
  });

  it('durationMs never goes negative on clock skew', () => {
    let s = blogWriterReducer(INITIAL_BLOG_STATE, { type: 'STAGE_LOG_START', phase: 'images', at: 500 });
    s = blogWriterReducer(s, { type: 'STAGE_LOG_END', phase: 'images', status: 'done', at: 400 });
    expect(s.stageLog[0]?.durationMs).toBe(0);
  });

  it('RESEARCH_START resets the log (fresh pipeline run)', () => {
    let s = blogWriterReducer(INITIAL_BLOG_STATE, { type: 'STAGE_LOG_START', phase: 'research', at: 0 });
    s = blogWriterReducer(s, { type: 'STAGE_LOG_END', phase: 'research', status: 'done', at: 10 });
    s = blogWriterReducer(s, { type: 'RESEARCH_START', topic: 'T', options: OPTIONS });
    expect(s.stageLog).toEqual([]);
  });

  it('RESET clears the log', () => {
    let s = blogWriterReducer(INITIAL_BLOG_STATE, { type: 'STAGE_LOG_START', phase: 'outline', at: 0 });
    s = blogWriterReducer(s, { type: 'RESET' });
    expect(s.stageLog).toEqual([]);
  });

  it('the log survives WRITE_START / phase transitions (cumulative within a run)', () => {
    let s = blogWriterReducer(INITIAL_BLOG_STATE, { type: 'STAGE_LOG_START', phase: 'research', at: 0 });
    s = blogWriterReducer(s, { type: 'STAGE_LOG_END', phase: 'research', status: 'done', at: 5 });
    s = blogWriterReducer(s, { type: 'WRITE_START' });
    expect(s.stageLog).toHaveLength(1);
  });
});

describe('blogWriterReducer — WRITE_RESUME', () => {
  it('sets phase writing + clears error WITHOUT clearing written sections', () => {
    const base: BlogWriterState = {
      ...INITIAL_BLOG_STATE,
      phase: 'error',
      error: { code: 'BACKEND_ERROR', message: 'boom' },
      sectionsMarkdown: { s1: '## One\n\nBody.' },
    };
    const s = blogWriterReducer(base, { type: 'WRITE_RESUME' });
    expect(s.phase).toBe('writing');
    expect(s.error).toBeNull();
    expect(s.sectionsMarkdown).toEqual({ s1: '## One\n\nBody.' });
  });

  it('contrast: WRITE_START clears sectionsMarkdown', () => {
    const base: BlogWriterState = {
      ...INITIAL_BLOG_STATE,
      phase: 'outline_ready',
      sectionsMarkdown: { s1: 'kept?' },
    };
    const s = blogWriterReducer(base, { type: 'WRITE_START' });
    expect(s.sectionsMarkdown).toEqual({});
  });
});
