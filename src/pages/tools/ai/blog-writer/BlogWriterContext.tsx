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

import type { BlogAuditResult, BlogOutlineResult, BlogResearchResult } from '@/lib/schemas/blog';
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
      // A new outline invalidates any previously written sections + audit.
      return {
        ...state,
        phase: 'outline_ready',
        outline: action.outline,
        sectionsMarkdown: {},
        writingSectionIndex: 0,
        audit: null,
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
