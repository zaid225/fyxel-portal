// Grapheme-cluster length (PRD-10 §6.2 bio field; Q-PROF-AUG-05).
//
// The profile `bio` is capped by *user-perceived characters*, not UTF-16
// code units. Counting JS `string.length` would let a 500-codepoint CJK /
// Devanagari / emoji bio be wrongly rejected (a single 👨‍👩‍👧 emoji is
// 7+ code units but one grapheme). `Intl.Segmenter('grapheme')` produces
// the count a human would.
//
// This MUST stay byte-equivalent to the backend's `bioGraphemeLength`
// (nexvert-backend/src/services/users/profile.ts) so the FE never accepts a
// bio the PATCH endpoint rejects, nor blocks one it would accept. The cap
// constant is duplicated here on purpose (FE/BE share no package; see
// CLAUDE.md "Repo boundaries").

/** Max user-perceived characters allowed in a profile bio. Mirrors backend `BIO_MAX_GRAPHEMES`. */
export const BIO_MAX_GRAPHEMES = 500;

/**
 * Count user-perceived characters (grapheme clusters) in a string.
 *
 * Falls back to code-point length (`[...str].length`) when `Intl.Segmenter`
 * is unavailable — conservative, since code points ≤ graphemes is false in
 * general, but the fallback only matters on engines old enough to lack
 * Segmenter (not our supported targets). Matches the backend fallback.
 */
export function graphemeLength(str: string): number {
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    let n = 0;
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    for (const _ of seg.segment(str)) n++;
    return n;
  }
  return [...str].length;
}
