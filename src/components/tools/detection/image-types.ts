// AI-image detector result UI — type contract.
//
// SELF-CONTAINED BY DESIGN. The portal is FE-only and must NOT import from
// node-processor-app or fyxel-backend (repo boundary — see CLAUDE.md). This
// file mirrors the `ImageDetectorResult` shape in
// fyxel-backend/src/services/writing/processor-client.ts (which itself mirrors
// node-processor-app/packages/detection/src/types.ts). KEEP IN SYNC: if the
// processor's shape changes, update all three copies in the same change.
//
// Product invariant (firm rule): the detector is a *probabilistic proxy*,
// never a verdict. Every surface built on these types uses the ternary
// verdict + an always-visible caveat. There is no binary "This is AI" /
// "This is Real" affordance anywhere.

/** Ternary detection verdict — never a binary AI/Real call. */
export type ImageDetectionVerdict = 'likely-ai' | 'uncertain' | 'likely-real';

/** One engine tier's contribution to an image-detection run. */
export interface ImageTierBreakdownEntry {
  engine: 'provenance' | 'onnx-clip' | 'vision-llm';
  status: 'ran' | 'skipped' | 'unavailable' | 'error';
  /** Tier AI-likelihood in [0,1]; null when the tier produced no score. */
  pAi: number | null;
  confidence: number;
  /** Machine-readable notes (e.g. 'c2pa_ai_manifest', 'not_in_uncertain_band'). */
  notes: string[];
  latencyMs: number;
}

/** The full image-detector payload the UI renders (`outputs.data`). */
export interface ImageDetectorResult {
  /** Detector version string (e.g. 'image-detector-v1'). Surfaced for provenance. */
  version: string;
  /** Ternary verdict (see `ImageDetectionVerdict`). */
  verdict: ImageDetectionVerdict;
  /** Fused AI probability in [0,1]. */
  pAi: number;
  /** Fused confidence in [0,1] (agreement-weighted distance from 0.5). */
  confidence: number;
  /** Raw signal values in [0,1]. Documented keys: provenance_ai_manifest,
   *  exif_camera_prior, onnx_clip, vision_llm. Unknown keys degrade gracefully. */
  signals: Record<string, number>;
  /** Per-engine breakdown, in tier order (provenance → onnx-clip → vision-llm). */
  tierBreakdown: ImageTierBreakdownEntry[];
  /** ALWAYS rendered. The honesty disclaimer picked for this run's degradations. */
  caveat: string;
  /** Embedded provenance facts extracted from the image bytes. */
  provenance: {
    c2paManifestPresent: boolean;
    c2paGenerator: string | null;
    exifCameraMakeModel: string | null;
    exifSoftware: string | null;
  };
  /** Server-side accounting only — the Worker strips this before responding,
   *  so it is never present in portal payloads. Kept for contract parity. */
  cost_usd?: number;
}
