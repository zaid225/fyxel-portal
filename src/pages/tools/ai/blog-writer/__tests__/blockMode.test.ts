// Tier C (Batch 4) — block-editor reducer + snapshot coverage.
//
// The block editor is a THIRD entry mode that shares the Tier-A "custom" phase,
// storage (single 'custom' section), autosave, and publish path — only the
// editing surface and the persisted `entryMode` differ. This suite pins:
//   • START_BLOCK seeds the same blank draft as START_CUSTOM but marks 'block'
//   • SWITCH_EDITOR_SURFACE flips the surface without losing the draft
//   • a block snapshot round-trips (serialize → hydrate) back into 'block'
//   • a pre-B4 snapshot (no entryMode) still hydrates into the Tier-A editor
import { describe, it, expect } from 'vitest';

import {
  BLOG_CUSTOM_SECTION_ID,
  INITIAL_BLOG_STATE,
  blogWriterReducer,
  isBlankEditorMode,
  serializeBlogSnapshot,
  type BlogWriterState,
} from '../BlogWriterContext';
import { assembleDraftMarkdown } from '@/lib/schemas/blog';

describe('block-mode reducer', () => {
  it('START_BLOCK seeds a single "custom" section and enters the block editor', () => {
    const next = blogWriterReducer(INITIAL_BLOG_STATE, { type: 'START_BLOCK' });
    expect(next.entryMode).toBe('block');
    expect(next.phase).toBe('custom'); // shares the blank-editor phase
    expect(next.outline?.sections).toHaveLength(1);
    expect(next.outline?.sections[0]?.id).toBe(BLOG_CUSTOM_SECTION_ID);
    expect(next.research).toBeNull();
    expect(next.sectionsMarkdown).toEqual({});
    expect(isBlankEditorMode(next.entryMode)).toBe(true);
  });

  it('START_BLOCK preserves an existing server binding (edit-of-draft)', () => {
    const bound: BlogWriterState = { ...INITIAL_BLOG_STATE, draftId: 'post-7', autosave: 'saved' };
    const next = blogWriterReducer(bound, { type: 'START_BLOCK' });
    expect(next.draftId).toBe('post-7');
    expect(next.autosave).toBe('saved');
  });

  it('SWITCH_EDITOR_SURFACE flips block→custom without dropping the draft', () => {
    let s = blogWriterReducer(INITIAL_BLOG_STATE, { type: 'START_BLOCK' });
    s = blogWriterReducer(s, { type: 'OUTLINE_EDIT', outline: { ...s.outline!, title: 'Kept' } });
    s = blogWriterReducer(s, {
      type: 'SECTION_WRITTEN',
      sectionId: BLOG_CUSTOM_SECTION_ID,
      markdown: 'Body **survives**.',
    });
    const switched = blogWriterReducer(s, { type: 'SWITCH_EDITOR_SURFACE', mode: 'custom' });
    expect(switched.entryMode).toBe('custom');
    expect(switched.phase).toBe('custom');
    expect(switched.outline?.title).toBe('Kept');
    expect(switched.sectionsMarkdown[BLOG_CUSTOM_SECTION_ID]).toBe('Body **survives**.');
  });

  it('SWITCH_EDITOR_SURFACE is a no-op outside the blank-editor phase', () => {
    const aiState: BlogWriterState = { ...INITIAL_BLOG_STATE, phase: 'outline_ready', entryMode: 'ai' };
    const next = blogWriterReducer(aiState, { type: 'SWITCH_EDITOR_SURFACE', mode: 'block' });
    expect(next).toBe(aiState); // same reference — untouched
  });

  it('a block draft assembles the same canonical markdown as any blank draft', () => {
    let s = blogWriterReducer(INITIAL_BLOG_STATE, { type: 'START_BLOCK' });
    s = blogWriterReducer(s, { type: 'OUTLINE_EDIT', outline: { ...s.outline!, title: 'My Post' } });
    s = blogWriterReducer(s, {
      type: 'SECTION_WRITTEN',
      sectionId: BLOG_CUSTOM_SECTION_ID,
      markdown: 'Hello world.',
    });
    expect(assembleDraftMarkdown(s.outline!, s.sectionsMarkdown, [])).toBe('# My Post\n\nHello world.');
  });
});

describe('block-mode snapshot round-trip (version-guarded)', () => {
  it('serializes entryMode:block and hydrates back into the block editor', () => {
    let s = blogWriterReducer(INITIAL_BLOG_STATE, { type: 'START_BLOCK' });
    s = blogWriterReducer(s, { type: 'OUTLINE_EDIT', outline: { ...s.outline!, title: 'Resumed' } });
    s = blogWriterReducer(s, {
      type: 'SECTION_WRITTEN',
      sectionId: BLOG_CUSTOM_SECTION_ID,
      markdown: 'Resumed body.',
    });
    const snapshot = serializeBlogSnapshot(s);
    expect(snapshot.entryMode).toBe('block');

    const hydrated = blogWriterReducer(INITIAL_BLOG_STATE, {
      type: 'HYDRATE_FROM_SERVER',
      draftId: 'post-42',
      snapshot,
      published: null,
    });
    expect(hydrated.entryMode).toBe('block');
    expect(hydrated.phase).toBe('custom');
    expect(hydrated.draftId).toBe('post-42');
    expect(hydrated.outline?.title).toBe('Resumed');
    expect(hydrated.sectionsMarkdown[BLOG_CUSTOM_SECTION_ID]).toBe('Resumed body.');
  });

  it('a Tier-A custom snapshot carries entryMode:custom and resumes into markdown', () => {
    let s = blogWriterReducer(INITIAL_BLOG_STATE, { type: 'START_CUSTOM' });
    s = blogWriterReducer(s, { type: 'OUTLINE_EDIT', outline: { ...s.outline!, title: 'A' } });
    s = blogWriterReducer(s, {
      type: 'SECTION_WRITTEN',
      sectionId: BLOG_CUSTOM_SECTION_ID,
      markdown: 'x',
    });
    const snapshot = serializeBlogSnapshot(s);
    expect(snapshot.entryMode).toBe('custom');
    const hydrated = blogWriterReducer(INITIAL_BLOG_STATE, {
      type: 'HYDRATE_FROM_SERVER',
      draftId: 'p',
      snapshot,
      published: null,
    });
    expect(hydrated.entryMode).toBe('custom');
  });

  it('a PRE-B4 snapshot (no entryMode) still resumes into the Tier-A markdown editor', () => {
    let s = blogWriterReducer(INITIAL_BLOG_STATE, { type: 'START_CUSTOM' });
    s = blogWriterReducer(s, { type: 'OUTLINE_EDIT', outline: { ...s.outline!, title: 'Legacy' } });
    s = blogWriterReducer(s, {
      type: 'SECTION_WRITTEN',
      sectionId: BLOG_CUSTOM_SECTION_ID,
      markdown: 'legacy body',
    });
    const snapshot = serializeBlogSnapshot(s);
    // Simulate a snapshot written before Batch 4 by stripping the new field.
    const legacy = { ...snapshot };
    delete (legacy as { entryMode?: unknown }).entryMode;

    const hydrated = blogWriterReducer(INITIAL_BLOG_STATE, {
      type: 'HYDRATE_FROM_SERVER',
      draftId: 'legacy-1',
      snapshot: legacy,
      published: null,
    });
    // No entryMode → the existing single-'custom'-section derivation wins.
    expect(hydrated.entryMode).toBe('custom');
    expect(hydrated.phase).toBe('custom');
    expect(hydrated.outline?.title).toBe('Legacy');
  });
});
