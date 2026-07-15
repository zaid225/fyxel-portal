// Pillar 2 (P2-B) — targeting + tags reducer extension, snapshot round-trip,
// tag slug validation, mention parsing, and content-type registry integrity.
// Pure logic (no DOM).
import { describe, it, expect } from 'vitest';

import {
  INITIAL_BLOG_STATE,
  blogWriterReducer,
  serializeBlogSnapshot,
} from '../BlogWriterContext';
import {
  BLOG_CONTENT_TYPE_IDS,
  BLOG_EDITOR_SNAPSHOT_VERSION,
  BLOG_TAGS_MAX,
  DEFAULT_BLOG_TARGETING,
  isValidTagSlug,
  parseMentions,
  slugifyTag,
  type BlogEditorStateSnapshot,
  type BlogTag,
} from '@/lib/schemas/blog';
import { BLOG_CONTENT_TYPES, getBlogContentType, schemaTypeFor } from '@/lib/blog/content-types';
import { detectMentionToken } from '../MentionTextarea';

describe('targeting reducer (SET_TARGETING / RESET_TARGETING)', () => {
  it('initial state is auto with no content type and an empty audience', () => {
    expect(INITIAL_BLOG_STATE.targeting).toEqual(DEFAULT_BLOG_TARGETING);
    expect(DEFAULT_BLOG_TARGETING).toEqual({ contentType: null, audience: {}, auto: true });
  });

  it('setting a content type flips auto false and keeps audience', () => {
    const s = blogWriterReducer(INITIAL_BLOG_STATE, {
      type: 'SET_TARGETING',
      targeting: { contentType: 'how-to' },
    });
    expect(s.targeting.contentType).toBe('how-to');
    expect(s.targeting.auto).toBe(false);
    expect(s.targeting.audience).toEqual({});
  });

  it('audience edits merge field-by-field and flip auto false', () => {
    let s = blogWriterReducer(INITIAL_BLOG_STATE, {
      type: 'SET_TARGETING',
      targeting: { audience: { primary: 'founders' } },
    });
    s = blogWriterReducer(s, {
      type: 'SET_TARGETING',
      targeting: { audience: { intent: 'commercial' } },
    });
    expect(s.targeting.audience).toEqual({ primary: 'founders', intent: 'commercial' });
    expect(s.targeting.auto).toBe(false);
  });

  it('RESET_TARGETING restores the auto default', () => {
    const overridden = blogWriterReducer(INITIAL_BLOG_STATE, {
      type: 'SET_TARGETING',
      targeting: { contentType: 'review', audience: { region: 'India' } },
    });
    const reset = blogWriterReducer(overridden, { type: 'RESET_TARGETING' });
    expect(reset.targeting).toEqual(DEFAULT_BLOG_TARGETING);
  });

  it('targeting survives a research restart (edit of the same draft)', () => {
    const withTargeting = blogWriterReducer(INITIAL_BLOG_STATE, {
      type: 'SET_TARGETING',
      targeting: { contentType: 'guide' },
    });
    const restarted = blogWriterReducer(withTargeting, {
      type: 'RESEARCH_START',
      topic: 'x',
      options: { audience: '', tone: '', targetWords: 800 },
    });
    expect(restarted.targeting.contentType).toBe('guide');
  });
});

describe('tags reducer (SET_TAGS)', () => {
  it('sets tag chips and caps at the storage limit', () => {
    const many: BlogTag[] = Array.from({ length: BLOG_TAGS_MAX + 3 }, (_, i) => ({
      slug: `tag-${i}`,
      name: `Tag ${i}`,
    }));
    const s = blogWriterReducer(INITIAL_BLOG_STATE, { type: 'SET_TAGS', tags: many });
    expect(s.tags).toHaveLength(BLOG_TAGS_MAX);
  });
});

describe('targeting + tags snapshot round-trip', () => {
  it('serialize includes targeting + tags and hydrate restores them', () => {
    let state = blogWriterReducer(INITIAL_BLOG_STATE, {
      type: 'SET_TARGETING',
      targeting: { contentType: 'faq', audience: { intent: 'informational', primary: 'devs' } },
    });
    state = blogWriterReducer(state, {
      type: 'SET_TAGS',
      tags: [{ slug: 'seo', name: 'SEO' }],
    });
    const snapshot = serializeBlogSnapshot(state);
    expect(snapshot.targeting).toEqual({
      contentType: 'faq',
      audience: { intent: 'informational', primary: 'devs' },
      auto: false,
    });
    expect(snapshot.tags).toEqual([{ slug: 'seo', name: 'SEO' }]);

    const hydrated = blogWriterReducer(INITIAL_BLOG_STATE, {
      type: 'HYDRATE_FROM_SERVER',
      draftId: 'd1',
      snapshot,
      published: null,
    });
    expect(hydrated.targeting.contentType).toBe('faq');
    expect(hydrated.targeting.audience).toEqual({ intent: 'informational', primary: 'devs' });
    expect(hydrated.tags).toEqual([{ slug: 'seo', name: 'SEO' }]);
  });

  it('a pre-P2 snapshot (no targeting/tags) hydrates to defaults', () => {
    const legacy: BlogEditorStateSnapshot = {
      v: BLOG_EDITOR_SNAPSHOT_VERSION,
      topic: 't',
      options: { audience: '', tone: '', targetWords: 800 },
      research: null,
      outline: null,
      sectionsMarkdown: {},
      imageSlots: [],
      imageSelections: {},
      resume: 'idle',
      // targeting + tags intentionally omitted (older client)
    };
    const hydrated = blogWriterReducer(INITIAL_BLOG_STATE, {
      type: 'HYDRATE_FROM_SERVER',
      draftId: 'd1',
      snapshot: legacy,
      published: null,
    });
    expect(hydrated.targeting).toEqual(DEFAULT_BLOG_TARGETING);
    expect(hydrated.tags).toEqual([]);
  });
});

describe('tag slug validation + slugify', () => {
  it('slugifies free text into the frozen charset', () => {
    expect(slugifyTag('  Hello World!  ')).toBe('hello-world');
    expect(slugifyTag('Café OK')).toBe('cafe-ok');
    expect(slugifyTag('a__b--c')).toBe('a-b-c');
    expect(slugifyTag('###')).toBe('');
  });

  it('accepts valid slugs and rejects invalid ones (frozen regex)', () => {
    expect(isValidTagSlug('seo')).toBe(true);
    expect(isValidTagSlug('a1-b2-c3')).toBe(true);
    expect(isValidTagSlug('ab')).toBe(true); // min 2 chars
    expect(isValidTagSlug('a')).toBe(false); // single char
    expect(isValidTagSlug('-lead')).toBe(false);
    expect(isValidTagSlug('trail-')).toBe(false);
    expect(isValidTagSlug('UPPER')).toBe(false);
    expect(isValidTagSlug('has space')).toBe(false);
    expect(isValidTagSlug('a'.repeat(41))).toBe(false); // over 40 chars
    expect(isValidTagSlug('a'.repeat(40))).toBe(true);
  });
});

describe('mention parsing + token detection', () => {
  it('extracts unique @usernames, ignoring emails', () => {
    expect(parseMentions('hi @alice and @bob, thanks @alice!')).toEqual(['alice', 'bob']);
    expect(parseMentions('email me at joe@example so @carol sees it')).toEqual(['carol']);
    expect(parseMentions('@AB is too short? @abc ok')).toEqual(['abc']); // 2 chars invalid, 3 ok
    expect(parseMentions('no mentions here')).toEqual([]);
  });

  it('detects the active mention token before the caret', () => {
    const text = 'hey @ali';
    expect(detectMentionToken(text, text.length)).toEqual({ start: 4, query: 'ali' });
    // Caret not at end of the token → no token.
    expect(detectMentionToken('hey @ali there', 'hey @ali'.length + 1)).toBeNull();
    // Email local part is not a mention.
    expect(detectMentionToken('joe@ex', 'joe@ex'.length)).toBeNull();
    // A bare @ opens an (empty-query) token.
    expect(detectMentionToken('hey @', 5)).toEqual({ start: 4, query: '' });
  });
});

describe('content-type registry', () => {
  it('covers exactly the frozen 16 ids', () => {
    expect(BLOG_CONTENT_TYPES).toHaveLength(BLOG_CONTENT_TYPE_IDS.length);
    const ids = BLOG_CONTENT_TYPES.map((c) => c.id).sort();
    expect(ids).toEqual([...BLOG_CONTENT_TYPE_IDS].sort());
  });

  it('maps content types to their schema.org type (default Article)', () => {
    expect(schemaTypeFor('how-to')).toBe('HowTo');
    expect(schemaTypeFor('faq')).toBe('FAQPage');
    expect(schemaTypeFor('listicle')).toBe('ItemList');
    expect(schemaTypeFor('review')).toBe('Review');
    expect(schemaTypeFor('news')).toBe('NewsArticle');
    expect(schemaTypeFor('glossary')).toBe('DefinedTerm');
    expect(schemaTypeFor('opinion')).toBe('Article');
    expect(schemaTypeFor(null)).toBe('Article');
    expect(getBlogContentType('glossary')?.definitionFirst).toBe(true);
  });
});
