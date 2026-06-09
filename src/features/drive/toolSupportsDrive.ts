// toolSupportsDrive — does a tool accept a file input that can be imported
// from Google Drive? (Google Drive Phase 2 — Import.)
//
// Drive import only makes sense for tools whose primary input is an uploaded
// file (the backend streams Drive→R2 and runs the same conversion pipeline).
// Text/JSON/color/etc. tools take pasted text or generate output and have no
// file dropzone, so the import button is hidden for them.
//
// How we know a tool's category: every inventory tool id follows the
// `${category}.${tool}` convention (e.g. `media.video_compress`,
// `pdf.to_docx`, `file_conversion.epub_to_pdf`). The leading dot-segment is
// the category id — see pages/tools/_shipped/fallback-manifest.ts for the
// canonical slug↔id mapping. We derive the category from that prefix.

/** Categories whose tools take an uploaded file as their primary input. */
export const DRIVE_FILE_BEARING_CATEGORIES = Object.freeze([
  'file_conversion',
  'image',
  'media',
  'pdf',
  'svg',
] as const);

const FILE_BEARING_SET = new Set<string>(DRIVE_FILE_BEARING_CATEGORIES);

/**
 * Extract the category id from an inventory tool id. Accepts both the
 * underscore form (`file_conversion.epub_to_pdf`) and a defensive hyphen form
 * (`file-conversion.epub-to-pdf`) since route params use hyphens.
 */
function categoryOf(toolId: string): string {
  const head = toolId.split('.')[0] ?? '';
  return head.replace(/-/g, '_');
}

/**
 * True when a tool can import its input file from Google Drive.
 * Returns false for unknown / category-less ids.
 */
export function toolSupportsDrive(toolId: string | null | undefined): boolean {
  if (!toolId) return false;
  return FILE_BEARING_SET.has(categoryOf(toolId));
}
