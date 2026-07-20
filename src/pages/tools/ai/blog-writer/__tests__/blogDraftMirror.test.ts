// Crash-mirror unit tests (session-expired data-loss report 2026-07-20): the
// localStorage copy written on every state change must round-trip the raw
// serialized snapshot VALIDLY (it is spliced into the wrapper as a raw string,
// not re-stringified) and resume must prefer it ONLY in the exact
// tab-closed-mid-write shape — same draft, strictly more written sections.
import { describe, it, expect, beforeEach } from 'vitest';

import {
  clearDraftMirror,
  loadDraftMirror,
  pickRicherSnapshot,
  saveDraftMirror,
  writtenSectionCount,
} from '@/pages/tools/ai/blog-writer/blog-draft-mirror';
import {
  blogWriterReducer,
  serializeBlogSnapshot,
  INITIAL_BLOG_STATE,
  type BlogWriterState,
} from '@/pages/tools/ai/blog-writer/BlogWriterContext';
import type { BlogEditorStateSnapshot, BlogOutlineResult, BlogResearchResult } from '@/lib/schemas/blog';

const RESEARCH: BlogResearchResult = {
  queries: ['q1'],
  sources: [{ title: 'A', url: 'https://example.com/a', snippet: 's' }],
  keyFindings: [{ claim: 'c', sourceUrls: ['https://example.com/a'] }],
  stats: [{ value: '42%', context: 'ctx', sourceUrl: 'https://example.com/a' }],
  model_used: 'perplexity/sonar',
};

const OUTLINE: BlogOutlineResult = {
  title: "Leader's Title — with \"quotes\" & unicode ✓",
  metaDescription: 'Meta',
  sections: [
    { id: 's1', heading: 'One', bullets: ['a'], targetWords: 300, sourceUrls: [] },
    { id: 's2', heading: 'Two', bullets: [], targetWords: 400, sourceUrls: [] },
    { id: 's3', heading: 'Three', bullets: [], targetWords: 400, sourceUrls: [] },
  ],
  faq: [],
};

/** A mid-write state: research + outline + `written` sections landed. */
function midWriteSnapshot(written: Record<string, string>): BlogEditorStateSnapshot {
  const state: BlogWriterState = {
    ...INITIAL_BLOG_STATE,
    phase: 'writing',
    entryMode: 'ai',
    topic: 'T',
    research: RESEARCH,
    outline: OUTLINE,
    sectionsMarkdown: written,
  };
  return serializeBlogSnapshot(state);
}

beforeEach(() => {
  clearDraftMirror();
});

describe('saveDraftMirror / loadDraftMirror', () => {
  it('round-trips the raw serialized snapshot (splice stays valid JSON)', () => {
    const snap = midWriteSnapshot({ s1: '## One\n\nBody with "quotes" & ✓.' });
    saveDraftMirror('draft-1', JSON.stringify(snap));
    const mirror = loadDraftMirror();
    expect(mirror).not.toBeNull();
    expect(mirror!.draftId).toBe('draft-1');
    expect(mirror!.snapshot).toEqual(snap);
    expect(mirror!.savedAt).toBeGreaterThan(0);
  });

  it('rejects malformed or foreign content instead of throwing', () => {
    window.localStorage.setItem('fyxel:blog-draft-mirror:v1', 'not json {');
    expect(loadDraftMirror()).toBeNull();
    window.localStorage.setItem('fyxel:blog-draft-mirror:v1', JSON.stringify({ draftId: 'x', savedAt: 1, snapshot: { v: 999 } }));
    expect(loadDraftMirror()).toBeNull();
  });

  it('clearDraftMirror empties the slot', () => {
    saveDraftMirror('draft-1', JSON.stringify(midWriteSnapshot({})));
    clearDraftMirror();
    expect(loadDraftMirror()).toBeNull();
  });
});

describe('writtenSectionCount', () => {
  it('counts only non-empty sections', () => {
    expect(writtenSectionCount(midWriteSnapshot({}))).toBe(0);
    expect(writtenSectionCount(midWriteSnapshot({ s1: 'x', s2: '   ', s3: '' }))).toBe(1);
    expect(writtenSectionCount(midWriteSnapshot({ s1: 'x', s2: 'y' }))).toBe(2);
  });
});

describe('pickRicherSnapshot (resume preference)', () => {
  const server = midWriteSnapshot({ s1: 'one' });

  it('prefers the mirror when SAME draft has strictly more written sections', () => {
    const local = midWriteSnapshot({ s1: 'one', s2: 'two', s3: 'three' });
    saveDraftMirror('draft-1', JSON.stringify(local));
    const picked = pickRicherSnapshot('draft-1', server, loadDraftMirror());
    expect(picked.fromMirror).toBe(true);
    expect(picked.snapshot.sectionsMarkdown).toEqual(local.sectionsMarkdown);
  });

  it('defers to the server for a DIFFERENT draft id', () => {
    saveDraftMirror('other-draft', JSON.stringify(midWriteSnapshot({ s1: 'a', s2: 'b' })));
    const picked = pickRicherSnapshot('draft-1', server, loadDraftMirror());
    expect(picked.fromMirror).toBe(false);
    expect(picked.snapshot).toBe(server);
  });

  it('defers to the server on equal or fewer sections (edits elsewhere win)', () => {
    saveDraftMirror('draft-1', JSON.stringify(midWriteSnapshot({ s1: 'stale local copy' })));
    expect(pickRicherSnapshot('draft-1', server, loadDraftMirror()).fromMirror).toBe(false);
    saveDraftMirror('draft-1', JSON.stringify(midWriteSnapshot({})));
    expect(pickRicherSnapshot('draft-1', server, loadDraftMirror()).fromMirror).toBe(false);
  });

  it('defers to the server when no mirror exists', () => {
    expect(pickRicherSnapshot('draft-1', server, null).fromMirror).toBe(false);
  });
});
