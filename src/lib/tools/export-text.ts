// Multi-format export for tool text output. Client-side only.
//
// TXT / MD / HTML / JSON → Blob download.
// PDF                    → generated with pdf-lib (already a portal dep).
// Clipboard              → navigator.clipboard.

/** Trigger a browser download of `data` as `filename`. */
export function downloadBlob(filename: string, data: BlobPart, mime: string): void {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Minimal HTML wrapper so the export opens cleanly in a browser / Word. */
export function textToHtml(text: string, title: string): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const body = text
    .split(/\n{2,}/)
    .map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`)
    .join('\n');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title>` +
    `<style>body{font:16px/1.6 -apple-system,Segoe UI,Roboto,sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem;color:#111}</style>` +
    `</head><body>${body}</body></html>`;
}

/**
 * Make a string safe for pdf-lib's Standard Helvetica (WinAnsi) encoder, which
 * THROWS on any character it can't encode — not just non-Latin (> 0xFF) but also
 * control chars (tab, CR, …) and the undefined 0x80–0x9F gap, all <= 0xFF. The
 * old `[^\x00-\xFF]` filter let those through, so a tab or stray control byte in
 * the output crashed the whole PDF export. Normalize common typographic chars to
 * ASCII first (so curly quotes / dashes survive as ' " -, not '?'), then replace
 * anything outside the WinAnsi printable set (0x20–0x7E, 0xA0–0xFF) with '?'.
 */
export function sanitizeForWinAnsi(s: string): string {
  return s
    .replace(/[‘’‚′]/g, "'")
    .replace(/[“”„″]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/…/g, '...')
    .replace(/\t/g, '  ')
    .replace(/\r/g, '')
    // Keep \n so this is safe to apply to whole multi-line text (callers that
    // draw line-by-line split on \n afterwards); replace everything else outside
    // the WinAnsi printable set.
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '?');
}

/**
 * Render `text` into a simple A4 PDF (pdf-lib). Standard Helvetica only encodes
 * Latin-1, so non-Latin characters are replaced with '?' — the TXT/MD/JSON/HTML
 * exports preserve every script; PDF is best for Latin content.
 */
export async function textToPdfBlob(text: string): Promise<Blob> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);

  const size = 11;
  const lineHeight = 15;
  const margin = 56;
  const pageW = 595.28;
  const pageH = 841.89; // A4
  const maxW = pageW - margin * 2;

  // Break a single token that is wider than the text column into character-level
  // chunks, so a long URL / base64 blob wraps instead of overflowing the page.
  const breakLongWord = (w: string): string[] => {
    if (font.widthOfTextAtSize(w, size) <= maxW) return [w];
    const parts: string[] = [];
    let chunk = '';
    for (const ch of w) {
      if (chunk && font.widthOfTextAtSize(chunk + ch, size) > maxW) {
        parts.push(chunk);
        chunk = ch;
      } else {
        chunk += ch;
      }
    }
    if (chunk) parts.push(chunk);
    return parts;
  };

  const wrap = (para: string): string[] => {
    const safe = sanitizeForWinAnsi(para);
    const words = safe.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let cur = '';
    for (const word of words) {
      for (const w of breakLongWord(word)) {
        const test = cur ? `${cur} ${w}` : w;
        if (cur && font.widthOfTextAtSize(test, size) > maxW) {
          lines.push(cur);
          cur = w;
        } else {
          cur = test;
        }
      }
    }
    if (cur) lines.push(cur);
    return lines;
  };

  const lines: string[] = [];
  for (const para of text.split(/\n/)) {
    const wrapped = wrap(para);
    if (wrapped.length === 0) lines.push(''); // preserve blank lines
    else lines.push(...wrapped);
  }

  let page = doc.addPage([pageW, pageH]);
  let y = pageH - margin;
  for (const line of lines) {
    if (y < margin) {
      page = doc.addPage([pageW, pageH]);
      y = pageH - margin;
    }
    if (line) page.drawText(line, { x: margin, y, size, font, color: rgb(0.1, 0.1, 0.1) });
    y -= lineHeight;
  }

  const bytes = await doc.save();
  return new Blob([bytes as BlobPart], { type: 'application/pdf' });
}
