// AI Video Detector result UI — type contract.
//
// SELF-CONTAINED BY DESIGN (mirrors ./types.ts for detector-v2). The portal is
// FE-only and must NOT import from node-processor-app (repo boundary — see
// CLAUDE.md). These shapes are a byte-for-byte mirror of
// node-processor-app/packages/detection/src/types.ts (FrameScore,
// FlaggedSegment, TierBreakdownEntry, VideoDetectorResult). KEEP IN SYNC: if
// the processor's shape changes, update this file in the same PR.
//
// Product invariant (firm rule): the detector is a *probabilistic proxy*,
// never a verdict. Every surface built on these types uses the ternary
// verdict + an always-visible caveat. There is no binary "This is AI" /
// "This is real" affordance anywhere.

/** Ternary clip-level read. Never binary. */
export type VideoVerdict = 'likely-ai' | 'uncertain' | 'likely-real';

/** One engine tier's contribution to the clip-level rollup. */
export interface VideoTierBreakdownEntry {
  engine: 'provenance' | 'onnx-clip' | 'vision-llm';
  status: 'ran' | 'skipped' | 'unavailable' | 'error';
  pAi: number | null;
  confidence: number;
  notes: string[];
  latencyMs: number;
}

/** One sampled frame's score, placed on the clip timeline. */
export interface VideoFrameScore {
  /** Timestamp (seconds) the frame is attributed to. */
  t: number;
  /** AI-likelihood for this frame in [0,1]. */
  pAi: number;
  /** True when the vision-LLM tier adjudicated (and blended into) this frame. */
  llm: boolean;
  /** 'fps' = uniform sampling grid; 'scene' = scene-change keyframe. */
  source: 'fps' | 'scene';
}

/** A run of consecutive high-scoring frames — the most machine-like span. */
export interface VideoFlaggedSegment {
  startS: number;
  endS: number;
  meanPAi: number;
  frameCount: number;
}

/** The full video_detect payload surfaced on JobView.result. */
export interface VideoDetectorResult {
  /** Detector version string ('video-detector-v1'). Surfaced for provenance. */
  version: string;
  verdict: VideoVerdict;
  /** Clip-level AI probability in [0,1]. */
  pAi: number;
  /** Clip-level confidence in [0,1] (agreement + distance from the midpoint). */
  confidence: number;
  frames: VideoFrameScore[];
  flaggedSegments: VideoFlaggedSegment[];
  aggregation: {
    trimmedMean: number;
    p80: number;
    framesAnalyzed: number;
    llmFramesUsed: number;
  };
  /** Numeric diagnostics (frames_analyzed, llm_frames_used, container_provenance …). */
  signals: Record<string, number>;
  tierBreakdown: VideoTierBreakdownEntry[];
  /** ALWAYS present. The honest "signal, not proof" disclaimer. */
  caveat: string;
  /** Real vision-LLM spend for this job, when the LLM tier ran. */
  cost_usd?: number;
}

/** Runtime guard for the untyped `JobView.result` passthrough. */
export function isVideoDetectorResult(v: unknown): v is VideoDetectorResult {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return (
    typeof o.version === 'string' &&
    (o.verdict === 'likely-ai' || o.verdict === 'uncertain' || o.verdict === 'likely-real') &&
    typeof o.pAi === 'number' &&
    Array.isArray(o.frames) &&
    Array.isArray(o.flaggedSegments) &&
    typeof o.caveat === 'string'
  );
}
