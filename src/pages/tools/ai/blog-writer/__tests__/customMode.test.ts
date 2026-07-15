// Tier A "Write my own" — reducer coverage. The custom path reuses the shared
// autosave/publish machinery, so the reducer contract is: START_CUSTOM seeds a
// single 'custom' section; title/body edits go through existing OUTLINE_EDIT /
// SECTION_WRITTEN; the snapshot round-trips back into the blank editor.
import { describe, it, expect } from 'vitest';

import {
  BLOG_CUSTOM_SECTION_ID,
  INITIAL_BLOG_STATE,
  blogWriterReducer,
  serializeBlogSnapshot,
  type BlogWriterState,
} from '../BlogWriterContext';
import { assembleDraftMarkdown } from '@/lib/schemas/blog';

describe('Tier A custom-writing reducer', () => {
  it('CHOOSE_AI sets the entry mode without leaving idle', () => {
    const next = blogWriterReducer(INITIAL_BLOG_STATE, { type: 'CHOOSE_AI' });
    expect(next.entryMode).toBe('ai');
    expect(next.phase).toBe('idle');
  });

  it('START_CUSTOM seeds a single "custom" section and enters the blank editor', () => {
    const next = blogWriterReducer(INITIAL_BLOG_STATE, { type: 'START_CUSTOM' });
    expect(next.entryMode).toBe('custom');
    expect(next.phase).toBe('custom');
    expect(next.outline?.sections).toHaveLength(1);
    expect(next.outline?.sections[0]?.id).toBe(BLOG_CUSTOM_SECTION_ID);
    expect(next.research).toBeNull();
    expect(next.sectionsMarkdown).toEqual({});
  });

  it('START_CUSTOM preserves an existing server binding (edit-of-draft)', () => {
    const bound: BlogWriterState = { ...INITIAL_BLOG_STATE, draftId: 'post-1', autosave: 'saved' };
    const next = blogWriterReducer(bound, { type: 'START_CUSTOM' });
    expect(next.draftId).toBe('post-1');
    expect(next.autosave).toBe('saved');
  });

  it('title (OUTLINE_EDIT) + body (SECTION_WRITTEN) assemble the published markdown', () => {
    let state = blogWriterReducer(INITIAL_BLOG_STATE, { type: 'START_CUSTOM' });
    state = blogWriterReducer(state, {
      type: 'OUTLINE_EDIT',
      outline: { ...state.outline!, title: 'My Post' },
    });
    state = blogWriterReducer(state, {
      type: 'SECTION_WRITTEN',
      sectionId: BLOG_CUSTOM_SECTION_ID,
      markdown: 'Hello **world**.',
    });
    expect(state.outline?.title).toBe('My Post');
    expect(state.sectionsMarkdown[BLOG_CUSTOM_SECTION_ID]).toBe('Hello **world**.');
    const md = assembleDraftMarkdown(state.outline!, state.sectionsMarkdown, []);
    expect(md).toBe('# My Post\n\nHello **world**.');
  });

  it('a custom snapshot round-trips through HYDRATE back into the blank editor', () => {
    let state = blogWriterReducer(INITIAL_BLOG_STATE, { type: 'START_CUSTOM' });
    state = blogWriterReducer(state, {
      type: 'OUTLINE_EDIT',
      outline: { ...state.outline!, title: 'Resumed' },
    });
    state = blogWriterReducer(state, {
      type: 'SECTION_WRITTEN',
      sectionId: BLOG_CUSTOM_SECTION_ID,
      markdown: 'Body text here.',
    });
    const snapshot = serializeBlogSnapshot(state);

    const hydrated = blogWriterReducer(INITIAL_BLOG_STATE, {
      type: 'HYDRATE_FROM_SERVER',
      draftId: 'post-9',
      snapshot,
      published: null,
    });
    expect(hydrated.entryMode).toBe('custom');
    expect(hydrated.phase).toBe('custom');
    expect(hydrated.draftId).toBe('post-9');
    expect(hydrated.outline?.title).toBe('Resumed');
    expect(hydrated.sectionsMarkdown[BLOG_CUSTOM_SECTION_ID]).toBe('Body text here.');
  });

  it('RESEARCH_START marks the draft as AI-originated', () => {
    const next = blogWriterReducer(INITIAL_BLOG_STATE, {
      type: 'RESEARCH_START',
      topic: 'x',
      options: { audience: '', tone: '', targetWords: 1500 },
    });
    expect(next.entryMode).toBe('ai');
  });
});
