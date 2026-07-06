// Detector-v2 result UI — type contract.
//
// SELF-CONTAINED BY DESIGN. The portal is FE-only and must NOT import from
// node-processor-app (repo boundary — see CLAUDE.md). This file mirrors the
// shape the detector emits so the UI has a strict, local contract to render
// against. If the processor's shape changes, update this file in the same PR.
//
// Product invariant (firm rule): the detector is a *probabilistic proxy*, never
// a verdict. Every surface built on these types uses neutral BANDS + a ternary
// CLASSIFICATION + an always-visible caveat. There is no "This is AI" / "This is
// Human" affordance anywhere.

/** Document-level confidence band. Derived from `docAiProb`:
 *  `< 0.35` → low, `< 0.65` → medium, else high; too-short text → inconclusive. */
export type DetectorBand = 'low' | 'medium' | 'high' | 'inconclusive';

/** Ternary authorship read. Never binary. */
export type DetectorClass = 'full_human' | 'mix' | 'full_ai' | 'inconclusive';

/** One analysed sentence. `aiProb` is the model's per-sentence AI-likelihood in [0,1]. */
export interface DetectorV2Sentence {
  text: string;
  /** AI-likelihood for this sentence, clamped to [0,1]. */
  aiProb: number;
}

/** The full detector-v2 payload the UI renders. */
export interface DetectorV2Result {
  /** Detector version string (e.g. "detector-v2"). Surfaced for provenance. */
  version: string;
  /** Document-level AI probability in [0,1]. */
  docAiProb: number;
  /** Neutral confidence band (see `DetectorBand`). */
  band: DetectorBand;
  /** Ternary classification (see `DetectorClass`). */
  classification: DetectorClass;
  /** Per-sentence breakdown, in document order. */
  sentences: DetectorV2Sentence[];
  /** Stylometric feature values. Known keys are labelled + normalised by the UI;
   *  unknown keys degrade gracefully to a raw [0,1] bar. Documented keys:
   *  meanSentenceLen, sentLenSD, sentLenCV, ttr, hapaxRatio, lexicalDensity,
   *  avgWordLen, longWordRatio, stopwordRatio, fleschReadingEase,
   *  fleschKincaidGrade, gunningFog, bigramRepetition, trigramRepetition,
   *  punctuationDensity. */
  signals: Record<string, number>;
  /** ALWAYS rendered. The honesty disclaimer ("…proxy… not GPTZero…"). */
  caveat: string;
}

/** Which highlight bucket a sentence falls into. Ternary — mirrors the product rule. */
export type SentenceBucket = 'ai' | 'human' | 'mixed';

/** Lifecycle status for the detection surface. */
export type DetectionStatus = 'idle' | 'analyzing' | 'done' | 'error';
