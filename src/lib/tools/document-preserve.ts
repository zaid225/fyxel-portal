// Client-side helpers for the "Preserve document formatting" mode of the AI
// Text Humanizer Studio (P4). Upload a .docx / .pptx / .pdf → base64 → the
// Worker's /api/ai/documents → coverage % + a formatting-preserved round-trip
// file to download. Pure / browser-only; the panel owns the network call.

/** Document kinds the pipeline accepts (contract fixed on the node side). */
export type DocKind = 'docx' | 'pptx' | 'pdf';

/** MIME type per kind — used to rebuild the downloaded Blob with the right type. */
export const DOC_KIND_MIME: Record<DocKind, string> = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  pdf: 'application/pdf',
};

/** File-picker accept attribute for the three supported document kinds. */
export const DOC_UPLOAD_ACCEPT = [
  '.docx',
  '.pptx',
  '.pdf',
  DOC_KIND_MIME.docx,
  DOC_KIND_MIME.pptx,
  DOC_KIND_MIME.pdf,
].join(',');

/** Upload cap — mirrors the text-extraction path (25 MB). */
export const DOC_MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

/**
 * Resolve a file to one of the supported document kinds by extension (primary)
 * or MIME (fallback). Returns null for anything unsupported.
 */
export function detectDocKind(file: { name: string; type: string }): DocKind | null {
  const name = file.name.toLowerCase();
  if (name.endsWith('.docx') || file.type.includes('wordprocessingml')) return 'docx';
  if (name.endsWith('.pptx') || file.type.includes('presentationml')) return 'pptx';
  if (name.endsWith('.pdf') || file.type === 'application/pdf') return 'pdf';
  return null;
}

/** Read a file to a bare base64 string (no `data:...;base64,` prefix). */
export function fileToBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = reader.result;
      if (typeof res !== 'string') {
        reject(new Error('Could not read the file.'));
        return;
      }
      const comma = res.indexOf(',');
      resolve(comma >= 0 ? res.slice(comma + 1) : res);
    };
    reader.onerror = () => reject(new Error('Could not read the file.'));
    reader.readAsDataURL(file);
  });
}

/** Decode a bare base64 string into a typed Blob (for download). */
export function base64ToBlob(base64: string, mime: string): Blob {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

/** Derive the download filename for the rebuilt file (`<base>-preserved.<kind>`). */
export function docFilename(originalName: string, kind: DocKind): string {
  const dot = originalName.lastIndexOf('.');
  const base = dot > 0 ? originalName.slice(0, dot) : originalName;
  const safe = base.trim() || 'document';
  return `${safe}-preserved.${kind}`;
}

/**
 * Normalize the node's `coverage` number to an integer percent in [0,100].
 * The contract says "coverage: number" without fixing a convention, so accept
 * both a 0–1 fraction and an already-0–100 percent.
 */
export function coveragePercent(coverage: number): number {
  if (!Number.isFinite(coverage)) return 0;
  const pct = coverage <= 1 ? coverage * 100 : coverage;
  return Math.max(0, Math.min(100, Math.round(pct)));
}
