/**
 * BlogWriterContext — atomic state machine for the phased blog pipeline.
 *
 * Precedent: components/tools/detection/DetectionContext.tsx — ALL state lives
 * in ONE `useReducer` so phase transitions are atomic and traceable. The
 * pipeline is strictly forward (research → outline → write ×N → audit) with
 * explicit "back" edges; every network side effect lives in the page (the
 * reducer is pure and unit-testable).
 *
 * Phase machine:
 *   idle ─research→ researching ─ok→ research_ready ─outline→ outlining ─ok→
 *   outline_ready (EDITABLE) ─write→ writing (section i of N, abortable) ─ok→
 *   draft_ready ─audit→ auditing ─ok→ audited
 * Any failing phase → 'error' (+ { code, message }); DISMISS_ERROR resumes at
 * the furthest artifact we still hold (audit > draft > outline > research >
 * idle), so a transient 429/502 never throws work away.
 */

import { createContext, useContext, useMemo, useReducer, type Dispatch, type ReactNode } from 'react';

import type {
  BlogAuditResult,
  BlogImageSlot,
  BlogOutlineResult,
  BlogResearchResult,
  IncludedBlogImage,
} from '@/lib/schemas/blog';
import { BLOG_TARGET_WORDS_DEFAULT } from '@/lib/schemas/blog';

// ── State ──────────────────────────────────────────────────────────────────────

export type BlogPhase =
  | 'idle'
  | 'researching'
  | 'research_ready'
  | 'outlining'
  | 'outline_ready'
  | 'writing'
  | 'draft_ready'
  | 'auditing'
  | 'audited'
  | 'error';

export interface BlogOptions {
  audience: string;
  tone: string;
  targetWords: number;
}

/**
 * Images run as a NON-BLOCKING side track (fetched in parallel with writing,
 * after the outline is confirmed): 'unavailable' (backend has no Unsplash key)
 * and 'error' both just hide/annotate the panel — they never gate the draft.
 */
export type BlogImagesStatus = 'idle' | 'loading' | 'ready' | 'unavailable' | 'error';

/** Per-slot user choice: which candidate is showing + whether it ships. */
export interface BlogImageSelection {
  candidateIndex: number;
  included: boolean;
}

export interface BlogWriterState {
  phase: BlogPhase;
  topic: string;
  options: BlogOptions;
  research: BlogResearchResult | null;
  outline: BlogOutlineResult | null;
  /** Index of the section currently being written (only meaningful in 'writing'). */
  writingSectionIndex: number;
  /** Written sections keyed by outline section id (assembly order = outline order). */
  sectionsMarkdown: Record<string, string>;
  audit: BlogAuditResult | null;
  imagesStatus: BlogImagesStatus;
  imageSlots: BlogImageSlot[];
  /** Keyed by slot index (parallel to imageSlots). */
  imageSelections: Record<number, BlogImageSelection>;
  /** Fire-once guard for the /blog/images/track compliance ping (per draft). */
  imagesTracked: boolean;
  error: { code: string; message: string | null } | null;
}

export const INITIAL_BLOG_STATE: BlogWriterState = {
  phase: 'idle',
  topic: '',
  options: { audience: '', tone: '', targetWords: BLOG_TARGET_WORDS_DEFAULT },
  research: null,
  outline: null,
  writingSectionIndex: 0,
  sectionsMarkdown: {},
  audit: null,
  imagesStatus: 'idle',
  imageSlots: [],
  imageSelections: {},
  imagesTracked: false,
  error: null,
};

// ── Actions ────────────────────────────────────────────────────────────────────

export type BlogWriterAction =
  | { type: 'RESEARCH_START'; topic: string; options: BlogOptions }
  | { type: 'RESEARCH_SUCCESS'; research: BlogResearchResult }
  | { type: 'OUTLINE_START' }
  | { type: 'OUTLINE_SUCCESS'; outline: BlogOutlineResult }
  /** User edits on the EDITABLE outline (title/meta/sections add/remove/reorder). */
  | { type: 'OUTLINE_EDIT'; outline: BlogOutlineResult }
  | { type: 'WRITE_START' }
  | { type: 'WRITE_SECTION_START'; index: number }
  | { type: 'SECTION_WRITTEN'; sectionId: string; markdown: string }
  | { type: 'WRITE_DONE' }
  /** Abort: keep any already-written sections, return to the editable outline. */
  | { type: 'WRITE_CANCELLED' }
  | { type: 'AUDIT_START' }
  | { type: 'AUDIT_SUCCESS'; audit: BlogAuditResult }
  | { type: 'IMAGES_START' }
  | { type: 'IMAGES_SUCCESS'; slots: BlogImageSlot[] }
  /** Backend has no Unsplash key (501) — the panel quietly hides. */
  | { type: 'IMAGES_UNAVAILABLE' }
  /** Any other images failure — non-fatal, the draft ships imageless. */
  | { type: 'IMAGES_ERROR' }
  | { type: 'IMAGE_SWAP'; slotIndex: number; direction: 1 | -1 }
  | { type: 'IMAGE_TOGGLE'; slotIndex: number }
  | { type: 'IMAGES_TRACKED' }
  | { type: 'BACK_TO'; phase: 'idle' | 'research_ready' | 'outline_ready' | 'draft_ready' }
  | { type: 'PHASE_ERROR'; code: string; message: string | null }
  | { type: 'DISMISS_ERROR' }
  | { type: 'RESET' };

/** Where DISMISS_ERROR resumes: the furthest artifact still in hand. */
function resumePhase(state: BlogWriterState): BlogPhase {
  if (state.audit) return 'audited';
  if (state.outline && state.outline.sections.every((s) => Boolean(state.sectionsMarkdown[s.id]))) {
    return 'draft_ready';
  }
  if (state.outline) return 'outline_ready';
  if (state.research) return 'research_ready';
  return 'idle';
}

export function blogWriterReducer(state: BlogWriterState, action: BlogWriterAction): BlogWriterState {
  switch (action.type) {
    case 'RESEARCH_START':
      // A fresh research run invalidates every downstream artifact.
      return {
        ...INITIAL_BLOG_STATE,
        phase: 'researching',
        topic: action.topic,
        options: action.options,
      };
    case 'RESEARCH_SUCCESS':
      return { ...state, phase: 'research_ready', research: action.research, error: null };
    case 'OUTLINE_START':
      return { ...state, phase: 'outlining', error: null };
    case 'OUTLINE_SUCCESS':
      // A new outline invalidates any previously written sections + audit +
      // image slots (slots target the old outline's section ids).
      return {
        ...state,
        phase: 'outline_ready',
        outline: action.outline,
        sectionsMarkdown: {},
        writingSectionIndex: 0,
        audit: null,
        imagesStatus: 'idle',
        imageSlots: [],
        imageSelections: {},
        imagesTracked: false,
        error: null,
      };
    case 'OUTLINE_EDIT':
      return { ...state, outline: action.outline };
    case 'WRITE_START':
      return {
        ...state,
        phase: 'writing',
        writingSectionIndex: 0,
        sectionsMarkdown: {},
        audit: null,
        error: null,
      };
    case 'WRITE_SECTION_START':
      return { ...state, writingSectionIndex: action.index };
    case 'SECTION_WRITTEN':
      return {
        ...state,
        sectionsMarkdown: { ...state.sectionsMarkdown, [action.sectionId]: action.markdown },
      };
    case 'WRITE_DONE':
      return { ...state, phase: 'draft_ready' };
    case 'WRITE_CANCELLED':
      return { ...state, phase: 'outline_ready' };
    case 'AUDIT_START':
      return { ...state, phase: 'auditing', error: null };
    case 'AUDIT_SUCCESS':
      return { ...state, phase: 'audited', audit: action.audit, error: null };
    case 'IMAGES_START':
      return { ...state, imagesStatus: 'loading' };
    case 'IMAGES_SUCCESS': {
      const selections: Record<number, BlogImageSelection> = {};
      action.slots.forEach((_slot, i) => {
        selections[i] = { candidateIndex: 0, included: true };
      });
      return {
        ...state,
        imagesStatus: 'ready',
        imageSlots: action.slots,
        imageSelections: selections,
        imagesTracked: false,
      };
    }
    case 'IMAGES_UNAVAILABLE':
      return { ...state, imagesStatus: 'unavailable', imageSlots: [], imageSelections: {} };
    case 'IMAGES_ERROR':
      return { ...state, imagesStatus: 'error', imageSlots: [], imageSelections: {} };
    case 'IMAGE_SWAP': {
      const slot = state.imageSlots[action.slotIndex];
      const selection = state.imageSelections[action.slotIndex];
      if (!slot || !selection || slot.candidates.length < 2) return state;
      const len = slot.candidates.length;
      const candidateIndex = (selection.candidateIndex + action.direction + len) % len;
      return {
        ...state,
        imageSelections: {
          ...state.imageSelections,
          [action.slotIndex]: { ...selection, candidateIndex },
        },
      };
    }
    case 'IMAGE_TOGGLE': {
      const selection = state.imageSelections[action.slotIndex];
      if (!selection) return state;
      return {
        ...state,
        imageSelections: {
          ...state.imageSelections,
          [action.slotIndex]: { ...selection, included: !selection.included },
        },
      };
    }
    case 'IMAGES_TRACKED':
      return { ...state, imagesTracked: true };
    case 'BACK_TO':
      return { ...state, phase: action.phase, error: null };
    case 'PHASE_ERROR':
      return { ...state, phase: 'error', error: { code: action.code, message: action.message } };
    case 'DISMISS_ERROR':
      return { ...state, phase: resumePhase(state), error: null };
    case 'RESET':
      return INITIAL_BLOG_STATE;
    default:
      return state;
  }
}

/**
 * The images the user actually kept (slot included + a candidate selected) —
 * feeds assembleDraftMarkdown and the fire-once /blog/images/track ping.
 */
export function includedBlogImages(state: BlogWriterState): IncludedBlogImage[] {
  const included: IncludedBlogImage[] = [];
  state.imageSlots.forEach((slot, i) => {
    const selection = state.imageSelections[i];
    if (!selection || !selection.included) return;
    const image = slot.candidates[selection.candidateIndex];
    if (!image) return;
    included.push({ sectionId: slot.sectionId, alt: slot.alt, image });
  });
  return included;
}

// ── Context ────────────────────────────────────────────────────────────────────

export interface BlogWriterContextValue {
  state: BlogWriterState;
  dispatch: Dispatch<BlogWriterAction>;
}

const BlogWriterContext = createContext<BlogWriterContextValue | null>(null);

export function BlogWriterProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(blogWriterReducer, INITIAL_BLOG_STATE);
  const value = useMemo<BlogWriterContextValue>(() => ({ state, dispatch }), [state]);
  return <BlogWriterContext.Provider value={value}>{children}</BlogWriterContext.Provider>;
}

/** Access the blog pipeline state. Throws if used outside <BlogWriterProvider>. */
export function useBlogWriter(): BlogWriterContextValue {
  const ctx = useContext(BlogWriterContext);
  if (!ctx) throw new Error('useBlogWriter must be used within a <BlogWriterProvider>');
  return ctx;
}
