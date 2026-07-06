/**
 * DetectionContext — state + memoised derivations for the detector-v2 UI.
 *
 * ============================================================================
 * EDGE-CASE & PERFORMANCE STRATEGY (read this before touching the reducer)
 * ============================================================================
 * All state lives in ONE `useReducer` so transitions are atomic and traceable:
 *   { inputText, result, status, activeCategories }.
 * Everything expensive is derived once via `useMemo` and never recomputed on
 * interaction. The concrete guarantees:
 *
 * (a) EMPTY INPUT — `result === null` (or `inputText` blank). The provider seeds
 *     `status = 'idle'`, `derived.sentenceCount = 0`, and NO segmentation runs
 *     (the memo early-returns an empty derivation). Consumers render an empty
 *     state instead of a broken donut. No crash, no wasted work.
 *
 * (b) INCONCLUSIVE RESULT — `result.band === 'inconclusive'`. `derived.isInconclusive`
 *     is true and `aggregate.dominant === null`, so the UI shows the neutral
 *     "Inconclusive" band and withholds any confident read. This is the product
 *     rule ("never a binary verdict") expressed in state, not in each component.
 *
 * (c) TOO-SHORT TEXT — a lightweight client guard (`wordCount < MIN_RELIABLE_WORDS`)
 *     exposed as `derived.isTooShort`. It is O(1) amortised and lets the surface
 *     warn the user that a short sample is unreliable EVEN when the processor
 *     still returned a band. It never blocks rendering — it annotates it.
 *
 * (d) VERY LARGE TEXT — the two hot structures (per-sentence buckets +
 *     prefix-sum offsets) are built ONCE in a memo keyed on `result` only. A
 *     document with thousands of sentences is segmented a single time. Hovering,
 *     selecting, or toggling categories NEVER re-segments — those interactions
 *     read the already-computed arrays. The offset→sentence lookup is an
 *     O(log n) binary search (see bucketing.ts), not an O(n) scan.
 *
 * (e) CATEGORY TOGGLE ISOLATION — `activeCategories` is deliberately NOT a
 *     dependency of the segmentation/aggregate memo. Toggling a bucket changes
 *     only `activeCategories`; `derived` keeps a STABLE identity. The single
 *     context consumer (`DetectionResult`) fans out primitive/stable props to
 *     `React.memo` children, so:
 *       - <ScoreDonut> receives no `activeCategories` → its props are unchanged
 *         → it SKIPS re-render on toggle.
 *       - <SentenceHeatmap> receives `activeCategories` → it re-renders, but the
 *         buckets it reads are the same memoised array, so it only flips CSS
 *         visibility. No recomputation.
 *
 * This is why the whole thing stays cheap: derive-once, read-many.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  type ReactNode,
} from 'react';

import type { DetectionStatus, DetectorV2Result, SentenceBucket } from './types';
import {
  buildSentenceOffsets,
  computeAggregate,
  computeBuckets,
  countBuckets,
  wordCount,
  type BucketCounts,
  type DetectionAggregate,
} from './bucketing';

/** Below this word count the sample is flagged as too short to be reliable. */
export const MIN_RELIABLE_WORDS = 40;

/** All buckets visible by default. */
const ALL_CATEGORIES: readonly SentenceBucket[] = ['ai', 'mixed', 'human'];

// ── Reducer ───────────────────────────────────────────────────────────────────

interface DetectionState {
  inputText: string;
  result: DetectorV2Result | null;
  status: DetectionStatus;
  activeCategories: Set<SentenceBucket>;
}

type DetectionAction =
  | { type: 'SET_INPUT'; text: string }
  | { type: 'SET_RESULT'; result: DetectorV2Result | null }
  | { type: 'SET_STATUS'; status: DetectionStatus }
  | { type: 'TOGGLE_CATEGORY'; category: SentenceBucket }
  | { type: 'SET_CATEGORIES'; categories: Set<SentenceBucket> }
  | { type: 'RESET' };

function makeInitialState(result: DetectorV2Result | null, inputText: string): DetectionState {
  return {
    inputText,
    result,
    status: result ? 'done' : 'idle',
    activeCategories: new Set(ALL_CATEGORIES),
  };
}

function reducer(state: DetectionState, action: DetectionAction): DetectionState {
  switch (action.type) {
    case 'SET_INPUT':
      return { ...state, inputText: action.text };
    case 'SET_RESULT':
      return { ...state, result: action.result, status: action.result ? 'done' : 'idle' };
    case 'SET_STATUS':
      return { ...state, status: action.status };
    case 'TOGGLE_CATEGORY': {
      // New Set identity → memoised heatmap re-renders; donut does not.
      const next = new Set(state.activeCategories);
      if (next.has(action.category)) next.delete(action.category);
      else next.add(action.category);
      return { ...state, activeCategories: next };
    }
    case 'SET_CATEGORIES':
      return { ...state, activeCategories: new Set(action.categories) };
    case 'RESET':
      return makeInitialState(null, '');
    default:
      return state;
  }
}

// ── Derived shape ──────────────────────────────────────────────────────────────

export interface DetectionDerived {
  buckets: SentenceBucket[];
  /** Prefix-sum offsets (length = sentenceCount + 1) for the O(log n) lookup. */
  offsets: number[];
  bucketCounts: BucketCounts;
  aggregate: DetectionAggregate;
  sentenceCount: number;
  wordCount: number;
  isEmpty: boolean;
  isInconclusive: boolean;
  isTooShort: boolean;
}

const EMPTY_DERIVED: DetectionDerived = {
  buckets: [],
  offsets: [0],
  bucketCounts: { ai: 0, human: 0, mixed: 0 },
  aggregate: { aiPercent: 0, humanPercent: 100, dominant: null },
  sentenceCount: 0,
  wordCount: 0,
  isEmpty: true,
  isInconclusive: false,
  isTooShort: false,
};

// ── Context value ───────────────────────────────────────────────────────────────

export interface DetectionContextValue {
  inputText: string;
  result: DetectorV2Result | null;
  status: DetectionStatus;
  activeCategories: Set<SentenceBucket>;
  derived: DetectionDerived;
  setInputText: (text: string) => void;
  setResult: (result: DetectorV2Result | null) => void;
  setStatus: (status: DetectionStatus) => void;
  toggleCategory: (category: SentenceBucket) => void;
  setActiveCategories: (categories: Set<SentenceBucket>) => void;
  reset: () => void;
}

const DetectionContext = createContext<DetectionContextValue | null>(null);

export interface DetectionProviderProps {
  /** The detector-v2 payload to render, or null for the empty state. */
  result: DetectorV2Result | null;
  /** The analysed source text (used for the too-short guard + provenance). */
  inputText?: string;
  children: ReactNode;
}

export function DetectionProvider({ result, inputText = '', children }: DetectionProviderProps) {
  const [state, dispatch] = useReducer(reducer, undefined, () =>
    makeInitialState(result, inputText),
  );

  // Sync when the caller swaps in a different payload/text (controlled-ish).
  // Keyed on prop identity so re-renders that don't change the inputs are no-ops.
  useEffect(() => {
    dispatch({ type: 'SET_RESULT', result });
  }, [result]);
  useEffect(() => {
    dispatch({ type: 'SET_INPUT', text: inputText });
  }, [inputText]);

  // Stable setters (useCallback) so memoised children never re-render on identity churn.
  const setInputText = useCallback((text: string) => dispatch({ type: 'SET_INPUT', text }), []);
  const setResult = useCallback(
    (next: DetectorV2Result | null) => dispatch({ type: 'SET_RESULT', result: next }),
    [],
  );
  const setStatus = useCallback((status: DetectionStatus) => dispatch({ type: 'SET_STATUS', status }), []);
  const toggleCategory = useCallback(
    (category: SentenceBucket) => dispatch({ type: 'TOGGLE_CATEGORY', category }),
    [],
  );
  const setActiveCategories = useCallback(
    (categories: Set<SentenceBucket>) => dispatch({ type: 'SET_CATEGORIES', categories }),
    [],
  );
  const reset = useCallback(() => dispatch({ type: 'RESET' }), []);

  // DERIVE-ONCE: segmentation + aggregate keyed on `result` + `inputText` ONLY.
  // Toggling categories does not touch these deps, so identity is stable and no
  // recomputation happens on interaction (see edge case (d)/(e) above).
  const derived = useMemo<DetectionDerived>(() => {
    const wc = wordCount(state.inputText);
    if (!state.result) {
      return { ...EMPTY_DERIVED, wordCount: wc, isEmpty: state.inputText.trim().length === 0 };
    }
    const { sentences } = state.result;
    const buckets = computeBuckets(sentences);
    const offsets = buildSentenceOffsets(sentences);
    const bucketCounts = countBuckets(buckets);
    const aggregate = computeAggregate(state.result);
    return {
      buckets,
      offsets,
      bucketCounts,
      aggregate,
      sentenceCount: sentences.length,
      wordCount: wc,
      isEmpty: sentences.length === 0,
      isInconclusive:
        state.result.band === 'inconclusive' || state.result.classification === 'inconclusive',
      isTooShort: wc > 0 && wc < MIN_RELIABLE_WORDS,
    };
  }, [state.result, state.inputText]);

  const value = useMemo<DetectionContextValue>(
    () => ({
      inputText: state.inputText,
      result: state.result,
      status: state.status,
      activeCategories: state.activeCategories,
      derived,
      setInputText,
      setResult,
      setStatus,
      toggleCategory,
      setActiveCategories,
      reset,
    }),
    [
      state.inputText,
      state.result,
      state.status,
      state.activeCategories,
      derived,
      setInputText,
      setResult,
      setStatus,
      toggleCategory,
      setActiveCategories,
      reset,
    ],
  );

  return <DetectionContext.Provider value={value}>{children}</DetectionContext.Provider>;
}

/** Access the detection state. Throws if used outside a <DetectionProvider>. */
export function useDetection(): DetectionContextValue {
  const ctx = useContext(DetectionContext);
  if (!ctx) throw new Error('useDetection must be used within a <DetectionProvider>');
  return ctx;
}
