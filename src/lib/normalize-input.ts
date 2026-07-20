// Invisible characters survive copy-paste from web pages (zero-width space/non-joiner/joiner, the
// BOM, the word joiner, the Mongolian vowel separator). They render as nothing but they OCCUPY
// string indices — so they silently shift every downstream [start,end) offset. Guided Rewrite
// computes span offsets on the input and the portal slices the SAME string by those offsets to draw
// its underlines; a stray zero-width space before a span makes every later underline land early.
//
// Strip them at the input boundary, before any span arithmetic (segmentMarkdown /
// splitSentencesWithOffsets). This is an offset-correctness fix, NOT a detector measure — it changes
// nothing a reader can see, and it is idempotent (a normalized string has no invisibles left to strip).
//
// Mirrored byte-identically in node-processor-app/apps/api/src/humanize/normalize-input.ts — the
// portal must normalize the exact same way so the string it slices matches the offsets the server
// returns. The code points are listed as plain hex and the class is built at runtime so no invisible
// byte ever lives in source.
export const INVISIBLE_CODEPOINTS = [0x200b, 0x200c, 0x200d, 0xfeff, 0x2060, 0x180e] as const;

export const INVISIBLE = new RegExp(
  '[' + INVISIBLE_CODEPOINTS.map((cp) => String.fromCharCode(cp)).join('') + ']',
  'g',
);

/** Remove zero-width / invisible formatting characters so offsets stay aligned with what a reader sees. */
export function normalizeInput(text: string): string {
  return text.replace(INVISIBLE, '');
}
