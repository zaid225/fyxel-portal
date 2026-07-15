// Appearance (P3-B) — reducer extension + presentation snapshot round-trip +
// layout registry gating helpers. Pure logic (no DOM).
import { describe, it, expect } from 'vitest';

import {
  DEFAULT_BLOG_PRESENTATION,
  INITIAL_BLOG_STATE,
  blogWriterReducer,
  serializeBlogSnapshot,
  type BlogWriterState,
} from '../BlogWriterContext';
import { BLOG_EDITOR_SNAPSHOT_VERSION, type BlogEditorStateSnapshot } from '@/lib/schemas/blog';
import {
  BLOG_LAYOUTS,
  DEFAULT_BLOG_LAYOUT_ID,
  getBlogLayout,
  isKnownBlogLayout,
  isProLayout,
} from '@/lib/themes/blog-layout-registry';

describe('presentation reducer (SET_PRESENTATION)', () => {
  it('initial state defaults to classic / no-theme / auto', () => {
    expect(INITIAL_BLOG_STATE.presentation).toEqual(DEFAULT_BLOG_PRESENTATION);
    expect(DEFAULT_BLOG_PRESENTATION).toEqual({ themeId: null, layoutId: 'classic', mode: 'auto' });
  });

  it('merges a partial update without clobbering the other fields', () => {
    let s = blogWriterReducer(INITIAL_BLOG_STATE, {
      type: 'SET_PRESENTATION',
      presentation: { themeId: 'amber-minimal' },
    });
    expect(s.presentation).toEqual({ themeId: 'amber-minimal', layoutId: 'classic', mode: 'auto' });

    s = blogWriterReducer(s, { type: 'SET_PRESENTATION', presentation: { layoutId: 'magazine' } });
    expect(s.presentation).toEqual({ themeId: 'amber-minimal', layoutId: 'magazine', mode: 'auto' });

    s = blogWriterReducer(s, { type: 'SET_PRESENTATION', presentation: { mode: 'dark' } });
    expect(s.presentation).toEqual({ themeId: 'amber-minimal', layoutId: 'magazine', mode: 'dark' });
  });

  it('survives a research restart (edit of the same draft keeps appearance)', () => {
    const withPresentation = blogWriterReducer(INITIAL_BLOG_STATE, {
      type: 'SET_PRESENTATION',
      presentation: { themeId: 'x', layoutId: 'serif', mode: 'light' },
    });
    const restarted = blogWriterReducer(withPresentation, {
      type: 'RESEARCH_START',
      topic: 'anything',
      options: { audience: '', tone: '', targetWords: 800 },
    });
    expect(restarted.presentation).toEqual({ themeId: 'x', layoutId: 'serif', mode: 'light' });
  });
});

describe('presentation snapshot round-trip', () => {
  it('serialize includes presentation and hydrate restores it', () => {
    const state = blogWriterReducer(INITIAL_BLOG_STATE, {
      type: 'SET_PRESENTATION',
      presentation: { themeId: 'ocean', layoutId: 'gallery', mode: 'dark' },
    });
    const snapshot = serializeBlogSnapshot(state);
    expect(snapshot.presentation).toEqual({ themeId: 'ocean', layoutId: 'gallery', mode: 'dark' });

    const hydrated = blogWriterReducer(INITIAL_BLOG_STATE, {
      type: 'HYDRATE_FROM_SERVER',
      draftId: 'd1',
      snapshot,
      published: null,
    });
    expect(hydrated.presentation).toEqual({ themeId: 'ocean', layoutId: 'gallery', mode: 'dark' });
  });

  it('a pre-P3 snapshot (no presentation) hydrates to the default appearance', () => {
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
      // presentation intentionally omitted (older client)
    };
    const hydrated = blogWriterReducer(INITIAL_BLOG_STATE, {
      type: 'HYDRATE_FROM_SERVER',
      draftId: 'd1',
      snapshot: legacy,
      published: null,
    });
    expect(hydrated.presentation).toEqual(DEFAULT_BLOG_PRESENTATION);
  });
});

describe('layout registry gating helpers', () => {
  it('has exactly the frozen 12 ids (3 free, 9 pro)', () => {
    expect(BLOG_LAYOUTS).toHaveLength(12);
    const free = BLOG_LAYOUTS.filter((l) => l.tier === 'free').map((l) => l.id);
    const pro = BLOG_LAYOUTS.filter((l) => l.tier === 'pro').map((l) => l.id);
    expect(free).toEqual(['classic', 'minimal', 'editorial']);
    expect(pro).toEqual([
      'magazine',
      'split',
      'feature',
      'longform',
      'gallery',
      'brutalist',
      'terminal',
      'zine',
      'serif',
    ]);
  });

  it('isProLayout / isKnownBlogLayout gate correctly', () => {
    expect(isProLayout('classic')).toBe(false);
    expect(isProLayout('magazine')).toBe(true);
    expect(isProLayout('unknown')).toBe(false); // unknown treated as non-pro
    expect(isKnownBlogLayout('serif')).toBe(true);
    expect(isKnownBlogLayout('nope')).toBe(false);
    expect(isKnownBlogLayout(null)).toBe(false);
    expect(getBlogLayout(DEFAULT_BLOG_LAYOUT_ID)?.tier).toBe('free');
  });
});

// Compile-time guard the state type carries presentation (silences unused).
const _typecheck: BlogWriterState['presentation'] = DEFAULT_BLOG_PRESENTATION;
void _typecheck;
