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
  BlogAudience,
  BlogAuditResult,
  BlogCustomImage,
  BlogEditorStateSnapshot,
  BlogFaqItem,
  BlogFonts,
  BlogImageSlot,
  BlogOutlineResult,
  BlogPresentation,
  BlogResearchResult,
  BlogSnapshotResume,
  BlogTag,
  BlogTargeting,
  IncludedBlogImage,
} from '@/lib/schemas/blog';
import {
  BLOG_EDITOR_SNAPSHOT_VERSION,
  BLOG_FAQ_MAX,
  BLOG_TAGS_MAX,
  BLOG_TARGET_WORDS_DEFAULT,
  customToIncludedImage,
  DEFAULT_BLOG_TARGETING,
} from '@/lib/schemas/blog';
import { DEFAULT_BLOG_LAYOUT_ID } from '@/lib/themes/blog-layout-registry';

/** The reader-facing appearance a draft publishes with (P3: theme + layout). */
export const DEFAULT_BLOG_PRESENTATION: BlogPresentation = {
  themeId: null,
  layoutId: DEFAULT_BLOG_LAYOUT_ID,
  mode: 'auto',
};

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
  // Tier A: bring-your-own writing. A single 'custom' outline section holds the
  // user's markdown; the AI research/outline/write phases are bypassed but the
  // downstream autosave/publish path is shared (blog-pillars "Write my own").
  | 'custom'
  | 'error';

/**
 * How the current draft was started. `null` = the entry choice hasn't been made
 * yet (idle shows the entry picker); `'ai'` runs the phased pipeline; `'custom'`
 * opens the Tier-A blank Markdown editor; `'block'` opens the Tier-C Notion-style
 * block editor (Batch 4). `'custom'` and `'block'` are the two "write my own"
 * surfaces — they share the SAME `phase: 'custom'`, storage (a single 'custom'
 * section), autosave, and publish path; only the editing surface differs.
 */
export type BlogEntryMode = 'ai' | 'custom' | 'block' | null;

/** The two blank-editor surfaces ("write my own") — share phase + storage. */
export type BlogBlankEditorMode = 'custom' | 'block';

/** True for the blank-editor modes (Tier A markdown + Tier C block). */
export function isBlankEditorMode(mode: BlogEntryMode): mode is BlogBlankEditorMode {
  return mode === 'custom' || mode === 'block';
}

/** The fixed section id for the single blank-editor (Tier A/C) writing section. */
export const BLOG_CUSTOM_SECTION_ID = 'custom';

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

/**
 * Server-draft autosave surface (Track C persistence):
 *   'off'    — backend not deployed (feature-detected 404) → persistence silently disabled
 *   'idle'   — nothing to report (no unsaved work / not yet bound)
 *   'saving' — a create/PATCH is in flight
 *   'saved'  — the last snapshot landed
 *   'error'  — the last save failed (work stays in-tab; retried on next change)
 */
export type BlogAutosaveStatus = 'off' | 'idle' | 'saving' | 'saved' | 'error';

/** Set once the draft is live: the published slug + canonical public URL. */
export interface BlogPublishedInfo {
  slug: string;
  publicUrl: string;
}

/** Set when the draft is queued to publish later: the slug + ISO go-live time. */
export interface BlogScheduledInfo {
  slug: string;
  /** ISO timestamp the post is scheduled to go live at. */
  scheduledAt: string;
}

// ── Stage log (generation timeline — blog-pillars §4 "Generation timeline
// panel"). The PAGE appends an entry on each phase call and closes it on the
// result; the reducer stays pure (timestamps ride in on the action). The log
// is cumulative within a run (re-runs append new rows) and resets with the
// pipeline (RESEARCH_START / RESET). Not persisted in the autosave snapshot.

export type BlogStagePhase = 'research' | 'outline' | 'write_section' | 'audit' | 'images';

export interface BlogStageLogEntry {
  phase: BlogStagePhase;
  /** Outline section id for 'write_section' rows; null for whole-run stages. */
  sectionId: string | null;
  status: 'running' | 'done' | 'failed';
  /** Epoch ms (supplied by the dispatcher — the reducer never reads clocks). */
  startedAt: number;
  /** Set when the entry closes (done/failed). */
  durationMs?: number;
}

export interface BlogWriterState {
  phase: BlogPhase;
  /** How this draft was started (null until the entry choice is made). */
  entryMode: BlogEntryMode;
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
  /** User-provided + AI-generated images (upload/import/generate side track). */
  customImages: BlogCustomImage[];
  /** Fire-once guard for the /blog/images/track compliance ping (per draft). */
  imagesTracked: boolean;
  /** Server draft id once persistence bound this session (null = unbound). */
  draftId: string | null;
  /** Autosave surface for the header indicator. */
  autosave: BlogAutosaveStatus;
  /** Published slug + public URL when the draft is live (null = unpublished). */
  published: BlogPublishedInfo | null;
  /** Slug + ISO go-live time when the draft is SCHEDULED (null = not scheduled). */
  scheduled: BlogScheduledInfo | null;
  /** Chosen theme + layout (P3) — autosaved + sent on PATCH; server bakes tokens. */
  presentation: BlogPresentation;
  /** Content-type + audience targeting (P2) — autosaved + sent on PATCH. */
  targeting: BlogTargeting;
  /** Editable tag chips (P2) — autosaved + sent on PATCH/publish (max 8). */
  tags: BlogTag[];
  /** Whether the FAQ section publishes (default true). When false, autosave
   *  sends `faq: []` but the pairs stay in `outline.faq` (nothing deleted). */
  faqEnabled: boolean;
  /** Generation timeline rows (appended per phase call/result by the page). */
  stageLog: BlogStageLogEntry[];
  error: { code: string; message: string | null } | null;
}

export const INITIAL_BLOG_STATE: BlogWriterState = {
  phase: 'idle',
  entryMode: null,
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
  customImages: [],
  imagesTracked: false,
  draftId: null,
  autosave: 'idle',
  published: null,
  scheduled: null,
  presentation: DEFAULT_BLOG_PRESENTATION,
  targeting: DEFAULT_BLOG_TARGETING,
  tags: [],
  faqEnabled: true,
  stageLog: [],
  error: null,
};

// ── Actions ────────────────────────────────────────────────────────────────────

export type BlogWriterAction =
  /** Pick the AI pipeline at the entry choice (idle stays, TopicForm shows). */
  | { type: 'CHOOSE_AI' }
  /**
   * Pick "Write my own": seed a single-section 'custom' outline and enter the
   * blank editor. Title edits go through OUTLINE_EDIT, body through
   * SECTION_WRITTEN (id 'custom') — the reducer needs no bespoke edit actions.
   */
  | { type: 'START_CUSTOM' }
  /**
   * Pick "Block editor (beta)" (Tier C): seed the same single-section blank
   * draft START_CUSTOM does, but mark `entryMode: 'block'` so the page mounts
   * the lazy Notion-style block editor. Storage/autosave/publish are identical
   * to the Tier-A custom path — only the editing surface changes.
   */
  | { type: 'START_BLOCK' }
  /**
   * Switch the blank-editor surface WITHOUT touching the draft (title + body +
   * server binding all preserved). Used by the block-editor lazy-load-failure
   * fallback to drop the author into the Tier-A markdown editor, and reversible.
   * Only meaningful while phase is 'custom'.
   */
  | { type: 'SWITCH_EDITOR_SURFACE'; mode: BlogBlankEditorMode }
  | { type: 'RESEARCH_START'; topic: string; options: BlogOptions }
  | { type: 'RESEARCH_SUCCESS'; research: BlogResearchResult }
  | { type: 'OUTLINE_START' }
  | { type: 'OUTLINE_SUCCESS'; outline: BlogOutlineResult }
  /** User edits on the EDITABLE outline (title/meta/sections add/remove/reorder). */
  | { type: 'OUTLINE_EDIT'; outline: BlogOutlineResult }
  | { type: 'WRITE_START' }
  /**
   * Resume writing WITHOUT clearing already-written sections (timeline
   * re-run of a failed write): phase → 'writing', error cleared, artifacts
   * untouched. Contrast WRITE_START, which restarts the whole write pass.
   */
  | { type: 'WRITE_RESUME' }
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
  /** Attach a user-provided / AI-generated image (upload/import/generate). */
  | { type: 'ADD_CUSTOM_IMAGE'; image: BlogCustomImage }
  /** Edit a stored custom image (alt text / section target). */
  | { type: 'UPDATE_CUSTOM_IMAGE'; id: string; patch: Partial<Pick<BlogCustomImage, 'alt' | 'sectionId'>> }
  /** Drop a stored custom image. */
  | { type: 'REMOVE_CUSTOM_IMAGE'; id: string }
  | { type: 'IMAGES_TRACKED' }
  | { type: 'BACK_TO'; phase: 'idle' | 'research_ready' | 'outline_ready' | 'draft_ready' }
  /** Persistence bound a server draft (create-on-first-artifact or resume). */
  | { type: 'DRAFT_BOUND'; draftId: string }
  | { type: 'AUTOSAVE_STATUS'; status: BlogAutosaveStatus }
  /** Set theme/layout/mode (P3). Partial — merges over the current selection. */
  | { type: 'SET_PRESENTATION'; presentation: Partial<BlogPresentation> }
  /**
   * Set content-type/audience (P2). Partial — merges over the current
   * targeting; ANY manual edit flips `auto` false (the author has overridden
   * the AI's domain-default picks). `audience` merges field-by-field.
   */
  | { type: 'SET_TARGETING'; targeting: { contentType?: BlogTargeting['contentType']; audience?: Partial<BlogAudience> } }
  /** Reset targeting back to the AI's auto picks (clears manual overrides). */
  | { type: 'RESET_TARGETING' }
  /** Replace the tag chips (P2). The page validates + caps at 8 before dispatch. */
  | { type: 'SET_TAGS'; tags: BlogTag[] }
  /** Toggle whether the FAQ section publishes (pairs are kept either way). */
  | { type: 'SET_FAQ_ENABLED'; enabled: boolean }
  /**
   * Replace the editable FAQ pairs. FAQ lives ON `outline.faq` (so it already
   * serializes/hydrates with the outline — no snapshot change); this is a
   * thin, named writer that the FaqEditor dispatches instead of reconstructing
   * the whole outline. No-op when there is no outline to attach FAQ to.
   */
  | { type: 'SET_FAQ'; faq: BlogFaqItem[] }
  /**
   * Rebuild the pipeline state from a server `editor_state` snapshot (resume
   * UX). Version-guarded: any snapshot whose `v` is not the current version is
   * IGNORED (state unchanged) instead of half-hydrating a future shape.
   */
  | {
      type: 'HYDRATE_FROM_SERVER';
      draftId: string;
      snapshot: BlogEditorStateSnapshot;
      published: BlogPublishedInfo | null;
      /** Optional (additive) — a resumed scheduled draft carries its go-live time. */
      scheduled?: BlogScheduledInfo | null;
    }
  | { type: 'PUBLISH_SUCCESS'; slug: string; publicUrl: string }
  | { type: 'UNPUBLISHED' }
  /** Draft queued to publish later (slug + ISO go-live time). Clears published. */
  | { type: 'SCHEDULE_SUCCESS'; slug: string; scheduledAt: string }
  /** Cancel a queued publish → back to an unpublished draft. */
  | { type: 'UNSCHEDULED' }
  /** Append a 'running' timeline row (dispatched by the page pre-call). */
  | { type: 'STAGE_LOG_START'; phase: BlogStagePhase; sectionId?: string | null; at: number }
  /** Close the newest matching 'running' row with done/failed + duration. */
  | {
      type: 'STAGE_LOG_END';
      phase: BlogStagePhase;
      sectionId?: string | null;
      status: 'done' | 'failed';
      at: number;
    }
  | { type: 'PHASE_ERROR'; code: string; message: string | null }
  | { type: 'DISMISS_ERROR' }
  | { type: 'RESET' };

/**
 * Seed a blank "write my own" draft (Tier A markdown OR Tier C block). Both
 * surfaces share the same single-`custom`-section outline + phase 'custom';
 * only `entryMode` differs. Preserves any existing server binding + appearance/
 * targeting/tags so entering a blank editor is an EDIT of the draft, not a new
 * document.
 */
function seedBlankEditor(state: BlogWriterState, mode: BlogBlankEditorMode): BlogWriterState {
  return {
    ...INITIAL_BLOG_STATE,
    phase: 'custom',
    entryMode: mode,
    outline: {
      title: '',
      metaDescription: '',
      sections: [
        { id: BLOG_CUSTOM_SECTION_ID, heading: '', bullets: [], targetWords: 0, sourceUrls: [] },
      ],
      faq: [],
    },
    sectionsMarkdown: {},
    draftId: state.draftId,
    autosave: state.autosave,
    published: state.published,
    scheduled: state.scheduled,
    presentation: state.presentation,
    targeting: state.targeting,
    tags: state.tags,
    faqEnabled: state.faqEnabled,
    // Custom images belong to the draft, not a specific pipeline run.
    customImages: state.customImages,
  };
}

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
    case 'CHOOSE_AI':
      return { ...state, entryMode: 'ai' };
    case 'START_CUSTOM':
      // Seed a one-section outline the shared autosave/publish path understands.
      // Preserve any existing server binding (custom is an edit of the draft).
      return seedBlankEditor(state, 'custom');
    case 'START_BLOCK':
      // Same seed as custom — only the surface (entryMode) differs.
      return seedBlankEditor(state, 'block');
    case 'SWITCH_EDITOR_SURFACE':
      // Flip the editing surface in place; keep every artifact + binding. No-op
      // outside the blank-editor phase (defensive — the page only fires it there).
      if (state.phase !== 'custom' || state.entryMode === action.mode) return state;
      return { ...state, entryMode: action.mode };
    case 'RESEARCH_START':
      // A fresh research run invalidates every downstream artifact — but the
      // SERVER BINDING survives: the same draft row keeps autosaving the new
      // run (re-researching is an edit of the draft, not a new document).
      return {
        ...INITIAL_BLOG_STATE,
        phase: 'researching',
        entryMode: 'ai',
        topic: action.topic,
        options: action.options,
        draftId: state.draftId,
        autosave: state.autosave,
        published: state.published,
        scheduled: state.scheduled,
        presentation: state.presentation,
        targeting: state.targeting,
        tags: state.tags,
        faqEnabled: state.faqEnabled,
        customImages: state.customImages,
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
    case 'WRITE_RESUME':
      return { ...state, phase: 'writing', error: null };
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
    case 'DRAFT_BOUND':
      return { ...state, draftId: action.draftId };
    case 'AUTOSAVE_STATUS':
      return state.autosave === action.status ? state : { ...state, autosave: action.status };
    case 'SET_PRESENTATION': {
      // Fonts merge field-by-field so a caller can set just heading OR body
      // (an explicit `undefined` in the patch clears that slot). Everything
      // else is a shallow replace.
      const { fonts: fontsPatch, ...rest } = action.presentation;
      const nextFonts: BlogFonts | undefined =
        fontsPatch !== undefined ? { ...state.presentation.fonts, ...fontsPatch } : state.presentation.fonts;
      // Drop empty-string / undefined slots so an all-clear becomes `undefined`
      // (the PATCH omits fonts entirely → server keeps the theme default).
      const cleanedFonts =
        nextFonts && (nextFonts.heading || nextFonts.body)
          ? {
              ...(nextFonts.heading ? { heading: nextFonts.heading } : {}),
              ...(nextFonts.body ? { body: nextFonts.body } : {}),
            }
          : undefined;
      return {
        ...state,
        presentation: { ...state.presentation, ...rest, fonts: cleanedFonts },
      };
    }
    case 'SET_TARGETING': {
      const nextAudience = action.targeting.audience
        ? { ...state.targeting.audience, ...action.targeting.audience }
        : state.targeting.audience;
      const nextContentType =
        action.targeting.contentType !== undefined
          ? action.targeting.contentType
          : state.targeting.contentType;
      return {
        ...state,
        // Any explicit edit means the author has overridden the AI's picks.
        targeting: { contentType: nextContentType, audience: nextAudience, auto: false },
      };
    }
    case 'RESET_TARGETING':
      return { ...state, targeting: DEFAULT_BLOG_TARGETING };
    case 'SET_TAGS':
      // Defensive cap — the page dedupes/validates, but never let the reducer
      // hold more than the storage limit.
      return { ...state, tags: action.tags.slice(0, BLOG_TAGS_MAX) };
    case 'SET_FAQ_ENABLED':
      return state.faqEnabled === action.enabled ? state : { ...state, faqEnabled: action.enabled };
    case 'ADD_CUSTOM_IMAGE':
      return { ...state, customImages: [...state.customImages, action.image] };
    case 'UPDATE_CUSTOM_IMAGE':
      return {
        ...state,
        customImages: state.customImages.map((img) =>
          img.id === action.id ? { ...img, ...action.patch } : img,
        ),
      };
    case 'REMOVE_CUSTOM_IMAGE':
      return { ...state, customImages: state.customImages.filter((img) => img.id !== action.id) };
    case 'SET_FAQ':
      // FAQ rides on the outline; without one there is nowhere to store it.
      if (!state.outline) return state;
      return {
        ...state,
        outline: { ...state.outline, faq: action.faq.slice(0, BLOG_FAQ_MAX) },
      };
    case 'HYDRATE_FROM_SERVER': {
      const snap = action.snapshot;
      // Version guard — an unknown snapshot version is ignored wholesale.
      if (snap.v !== BLOG_EDITOR_SNAPSHOT_VERSION) return state;
      const imageSelections: Record<number, BlogImageSelection> = {};
      for (const [key, sel] of Object.entries(snap.imageSelections)) {
        const idx = Number(key);
        if (Number.isInteger(idx) && idx >= 0) imageSelections[idx] = sel;
      }
      const hydrated: BlogWriterState = {
        ...INITIAL_BLOG_STATE,
        topic: snap.topic,
        options: snap.options,
        research: snap.research,
        outline: snap.outline,
        sectionsMarkdown: snap.sectionsMarkdown,
        imageSlots: snap.imageSlots,
        imageSelections,
        imagesStatus: snap.imageSlots.length > 0 ? 'ready' : 'idle',
        draftId: action.draftId,
        autosave: state.autosave,
        published: action.published,
        scheduled: action.scheduled ?? null,
        // Pre-P3 snapshots carry no `presentation` → default appearance.
        presentation: snap.presentation ?? DEFAULT_BLOG_PRESENTATION,
        // Pre-P2 snapshots carry no targeting/tags → auto targeting + no tags.
        targeting: snap.targeting ?? DEFAULT_BLOG_TARGETING,
        tags: snap.tags ?? [],
        // Additive fields — pre-feature snapshots hydrate to their defaults.
        customImages: snap.customImages ?? [],
        faqEnabled: snap.faqEnabled ?? true,
      };
      // A resumed BYO draft is recognisable by its single 'custom' section +
      // absent research — send it back to the blank editor; everything else
      // resumes into the AI pipeline at the furthest renderable phase.
      const isCustom =
        snap.research === null &&
        snap.outline !== null &&
        snap.outline.sections.length === 1 &&
        snap.outline.sections[0]?.id === BLOG_CUSTOM_SECTION_ID;
      if (isCustom) {
        // Which blank surface? The snapshot's explicit `entryMode` decides
        // (Batch 4). Pre-B4 snapshots have none → default to the Tier-A markdown
        // editor, exactly as before.
        const mode: BlogBlankEditorMode = snap.entryMode === 'block' ? 'block' : 'custom';
        return { ...hydrated, entryMode: mode, phase: 'custom' };
      }
      // `snap.resume` is a hint; re-derive the phase from the artifacts we
      // actually rebuilt so a marker/artifact mismatch can never strand the
      // UI on a phase whose panel has nothing to render.
      return { ...hydrated, entryMode: 'ai', phase: resumePhase(hydrated) };
    }
    case 'PUBLISH_SUCCESS':
      // Publishing now supersedes any pending schedule.
      return {
        ...state,
        published: { slug: action.slug, publicUrl: action.publicUrl },
        scheduled: null,
      };
    case 'UNPUBLISHED':
      return { ...state, published: null };
    case 'SCHEDULE_SUCCESS':
      return {
        ...state,
        scheduled: { slug: action.slug, scheduledAt: action.scheduledAt },
        published: null,
      };
    case 'UNSCHEDULED':
      return { ...state, scheduled: null };
    case 'STAGE_LOG_START':
      return {
        ...state,
        stageLog: [
          ...state.stageLog,
          {
            phase: action.phase,
            sectionId: action.sectionId ?? null,
            status: 'running',
            startedAt: action.at,
          },
        ],
      };
    case 'STAGE_LOG_END': {
      const sectionId = action.sectionId ?? null;
      // Close the NEWEST still-running row for this phase(+section) — re-runs
      // append fresh rows, so the newest is always the one in flight.
      let idx = -1;
      for (let i = state.stageLog.length - 1; i >= 0; i -= 1) {
        const e = state.stageLog[i];
        if (e && e.status === 'running' && e.phase === action.phase && e.sectionId === sectionId) {
          idx = i;
          break;
        }
      }
      if (idx === -1) return state;
      const entry = state.stageLog[idx];
      if (!entry) return state;
      const stageLog = [...state.stageLog];
      stageLog[idx] = {
        ...entry,
        status: action.status,
        durationMs: Math.max(0, action.at - entry.startedAt),
      };
      return { ...state, stageLog };
    }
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
    included.push({ sectionId: slot.sectionId, alt: slot.alt, image, source: 'unsplash' });
  });
  // User-provided + AI-generated images ride the SAME assembly/publish flow;
  // they carry their own provenance ('ai' | 'upload' | 'external').
  for (const custom of state.customImages) {
    included.push(customToIncludedImage(custom));
  }
  return included;
}

// ── Snapshot serialization (autosave payload) ──────────────────────────────────

/**
 * The furthest RESUMABLE step the snapshot can hydrate to. Audit results are
 * deliberately NOT persisted (cheap to re-run, heavy to store), so 'audited'
 * clamps to 'draft_ready'. A mid-write refresh keeps the partial sections and
 * resumes at the editable outline (same contract as WRITE_CANCELLED).
 */
function snapshotResumeMarker(state: BlogWriterState): BlogSnapshotResume {
  if (
    state.outline &&
    state.outline.sections.every((s) => Boolean(state.sectionsMarkdown[s.id]))
  ) {
    return 'draft_ready';
  }
  if (state.outline) return 'outline_ready';
  if (state.research) return 'research_ready';
  return 'idle';
}

/**
 * Serialize the reducer state into the version-guarded `editor_state`
 * snapshot persisted on the server draft ({v: 1}). Round-trips through
 * HYDRATE_FROM_SERVER: hydrate(serialize(state)) rebuilds every artifact and
 * resumes at the furthest renderable phase.
 */
export function serializeBlogSnapshot(state: BlogWriterState): BlogEditorStateSnapshot {
  const imageSelections: Record<string, BlogImageSelection> = {};
  for (const [key, sel] of Object.entries(state.imageSelections)) {
    imageSelections[String(key)] = { candidateIndex: sel.candidateIndex, included: sel.included };
  }
  return {
    v: BLOG_EDITOR_SNAPSHOT_VERSION,
    topic: state.topic,
    options: { ...state.options },
    research: state.research,
    outline: state.outline,
    sectionsMarkdown: { ...state.sectionsMarkdown },
    imageSlots: state.imageSlots,
    imageSelections,
    customImages: state.customImages.map((img) => ({ ...img })),
    faqEnabled: state.faqEnabled,
    presentation: { ...state.presentation },
    targeting: {
      contentType: state.targeting.contentType,
      audience: { ...state.targeting.audience },
      auto: state.targeting.auto,
    },
    tags: state.tags.map((tg) => ({ slug: tg.slug, name: tg.name })),
    // Persist the blank-editor surface so a resume re-opens the right editor
    // (Batch 4). Only the blank modes are recorded; AI drafts derive their phase
    // from artifacts and carry no entryMode (keeps pre-B4 snapshots byte-stable).
    ...(isBlankEditorMode(state.entryMode) ? { entryMode: state.entryMode } : {}),
    resume: snapshotResumeMarker(state),
  };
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
