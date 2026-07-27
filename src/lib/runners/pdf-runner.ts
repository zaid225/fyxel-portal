// PDF runner (RUNNER-pdf-runner — phase-5).
//
// Client-side PDF manipulation via pdf-lib (1.17.1). All operations
// run in the browser — no upload, no server. Inputs are PDF data URLs
// or raw base64; outputs are PDF data URLs ready to download.
//
// Tools shipped:
//   1. pdf.merger             — concat PDFs
//   2. pdf.splitter           — extract page ranges
//   3. pdf.rotate             — rotate pages
//   4. pdf.page_extract       — extract specific pages
//   5. pdf.password_add       — encrypt with user/owner password (skipped — pdf-lib doesn't support)
//   6. pdf.password_remove    — decrypt (skipped — pdf-lib doesn't support)
//   7. pdf.watermark          — add text watermark to every page
//   8. image.image_to_pdf     — pack images into a single PDF
//   9. svg.svg_to_pdf         — convert SVG to PDF (via canvas → png → embed)

import { PDFDocument, StandardFonts, degrees as pdfDegrees, rgb } from 'pdf-lib';
import { sanitizeForWinAnsi } from '@/lib/tools/export-text';
import { telemetry } from '@/lib/telemetry';
import type {
  RunFailure, RunOptions, RunResult, RunSuccess, RunnerModule, RunInputs, RunOutputs,
} from './types';

class ValidationError extends Error { constructor(m: string) { super(m); this.name = 'ValidationError'; } }
class NotImplementedError extends Error { constructor(m: string) { super(m); this.name = 'NotImplementedError'; } }

function asString(v: unknown, dflt: string): string { return typeof v === 'string' ? v : dflt; }
function requireString(inputs: RunInputs, key: string): string {
  const v = inputs[key];
  if (typeof v !== 'string' || v.length === 0) throw new ValidationError(`Input '${key}' must be a non-empty string`);
  return v;
}
function asNumber(v: unknown, dflt: number): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return dflt;
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const comma = dataUrl.indexOf(',');
  const base64 = comma === -1 ? dataUrl : dataUrl.slice(comma + 1);
  let bin: string;
  try {
    bin = atob(base64);
  } catch {
    throw new ValidationError('File is not valid base64 — the upload may be corrupt or truncated.');
  }
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}
function bytesToDataUrl(bytes: Uint8Array, mime: string): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
  return `data:${mime};base64,${btoa(bin)}`;
}

// Parse a comma-separated page-range string ("1-3,5,7-9") into 1-based ints.
function parsePageRanges(ranges: string, totalPages: number): number[] {
  const result = new Set<number>();
  for (const part of ranges.split(',').map((s) => s.trim()).filter(Boolean)) {
    if (/^\d+$/.test(part)) {
      const n = Number(part);
      if (n >= 1 && n <= totalPages) result.add(n);
    } else {
      const m = part.match(/^(\d+)\s*-\s*(\d+)$/);
      if (!m) throw new ValidationError(`Invalid page range fragment '${part}' — use single numbers or ranges like '3-7'`);
      const [, a, b] = [m[0], Number(m[1]), Number(m[2])];
      const start = Math.min(a as number, b as number);
      const end = Math.max(a as number, b as number);
      for (let i = start; i <= end; i++) if (i >= 1 && i <= totalPages) result.add(i);
    }
  }
  if (result.size === 0) throw new ValidationError(`No valid pages selected — total pages = ${totalPages}`);
  return [...result].sort((a, b) => a - b);
}

// ──────────────────────────────────────────────────────────────────────
// 1. pdf.merger — concat PDFs.
// ──────────────────────────────────────────────────────────────────────
async function pdfMerger(inputs: RunInputs): Promise<RunOutputs> {
  const pdfs = inputs.pdfs;
  if (!Array.isArray(pdfs) || pdfs.length < 2) throw new ValidationError(`Input 'pdfs' must be an array of at least 2 PDF data URLs`);
  const merged = await PDFDocument.create();
  let totalPages = 0;
  for (const p of pdfs) {
    if (typeof p !== 'string') throw new ValidationError(`Each PDF must be a data URL string`);
    let src: PDFDocument;
    try { src = await PDFDocument.load(dataUrlToBytes(p), { ignoreEncryption: true }); }
    catch (e) { throw new ValidationError(`Failed to load one of the PDFs: ${e instanceof Error ? e.message : String(e)}`); }
    const pages = await merged.copyPages(src, src.getPageIndices());
    for (const page of pages) merged.addPage(page);
    totalPages += src.getPageCount();
  }
  const bytes = await merged.save();
  return {
    data_url: bytesToDataUrl(bytes, 'application/pdf'),
    page_count: totalPages,
    byte_size: bytes.length,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 2. pdf.splitter — extract page ranges into a new PDF.
// ──────────────────────────────────────────────────────────────────────
async function pdfSplitter(inputs: RunInputs): Promise<RunOutputs> {
  const pdf = requireString(inputs, 'pdf');
  const ranges = requireString(inputs, 'ranges');
  let src: PDFDocument;
  try { src = await PDFDocument.load(dataUrlToBytes(pdf), { ignoreEncryption: true }); }
  catch (e) { throw new ValidationError(`Failed to load PDF: ${e instanceof Error ? e.message : String(e)}`); }
  const pages = parsePageRanges(ranges, src.getPageCount());
  const out = await PDFDocument.create();
  const copied = await out.copyPages(src, pages.map((p) => p - 1));
  for (const page of copied) out.addPage(page);
  const bytes = await out.save();
  return {
    data_url: bytesToDataUrl(bytes, 'application/pdf'),
    page_count: pages.length,
    byte_size: bytes.length,
    pages,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 3. pdf.rotate — rotate every (or specific) page by 90/180/270.
// ──────────────────────────────────────────────────────────────────────
async function pdfRotate(inputs: RunInputs): Promise<RunOutputs> {
  const pdf = requireString(inputs, 'pdf');
  const deg = Math.round(asNumber(inputs.degrees, 90));
  if (deg % 90 !== 0) throw new ValidationError(`degrees must be a multiple of 90 (got ${deg})`);
  let src: PDFDocument;
  try { src = await PDFDocument.load(dataUrlToBytes(pdf), { ignoreEncryption: true }); }
  catch (e) { throw new ValidationError(`Failed to load PDF: ${e instanceof Error ? e.message : String(e)}`); }
  const total = src.getPageCount();
  const pageSelection = typeof inputs.ranges === 'string' && inputs.ranges.length > 0
    ? parsePageRanges(inputs.ranges, total)
    : Array.from({ length: total }, (_, i) => i + 1);
  for (const pageNum of pageSelection) {
    const page = src.getPage(pageNum - 1);
    const current = page.getRotation().angle;
    // Normalize to a non-negative 0/90/180/270 — a negative `deg` (e.g. -90) or
    // negative current angle could otherwise yield a negative /Rotate value.
    page.setRotation(pdfDegrees(((current + deg) % 360 + 360) % 360));
  }
  const bytes = await src.save();
  return {
    data_url: bytesToDataUrl(bytes, 'application/pdf'),
    page_count: total,
    rotated_pages: pageSelection,
    byte_size: bytes.length,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 4. pdf.page_extract — alias of splitter (clearer name for single pages).
// ──────────────────────────────────────────────────────────────────────
async function pdfPageExtract(inputs: RunInputs): Promise<RunOutputs> {
  return pdfSplitter(inputs);
}

// ──────────────────────────────────────────────────────────────────────
// 5. pdf.password_add / 6. pdf.password_remove — NOT supported by pdf-lib.
// ──────────────────────────────────────────────────────────────────────
function pdfPasswordAdd(_inputs: RunInputs): RunOutputs {
  throw new NotImplementedError(
    `pdf.password_add requires AES-encrypted PDF support. pdf-lib does not encrypt; needs hummus-js (Node-only) or qpdf bindings. Defer to server runner.`,
  );
}
function pdfPasswordRemove(_inputs: RunInputs): RunOutputs {
  throw new NotImplementedError(
    `pdf.password_remove requires AES-decrypted PDF support. pdf-lib only decodes unencrypted PDFs. Defer to server runner.`,
  );
}

// ──────────────────────────────────────────────────────────────────────
// 7. pdf.watermark — text watermark on every page.
// ──────────────────────────────────────────────────────────────────────
async function pdfWatermark(inputs: RunInputs): Promise<RunOutputs> {
  const pdf = requireString(inputs, 'pdf');
  // WinAnsi-safe: StandardFonts (Helvetica) throws on tabs/control chars/non-Latin.
  const text = sanitizeForWinAnsi(requireString(inputs, 'text'));
  const opacity = Math.max(0, Math.min(1, asNumber(inputs.opacity, 0.3)));
  const fontSize = Math.max(8, asNumber(inputs.font_size, 48));
  const rotation = asNumber(inputs.rotation, 45);
  let src: PDFDocument;
  try { src = await PDFDocument.load(dataUrlToBytes(pdf), { ignoreEncryption: true }); }
  catch (e) { throw new ValidationError(`Failed to load PDF: ${e instanceof Error ? e.message : String(e)}`); }
  const font = await src.embedFont(StandardFonts.HelveticaBold);
  const total = src.getPageCount();
  for (let i = 0; i < total; i++) {
    const page = src.getPage(i);
    const { width, height } = page.getSize();
    const textWidth = font.widthOfTextAtSize(text, fontSize);
    const textHeight = font.heightAtSize(fontSize);
    // pdf-lib rotates the text around its (x,y) anchor, NOT its visual center —
    // anchoring at the unrotated-centered position swung a rotated watermark
    // (default 45°) visibly off-center. Place the anchor so the text's CENTER
    // (offset (w/2, h/2) from the anchor, rotated by θ) lands at page center.
    // Reduces to the plain centering formula when rotation = 0.
    const theta = (rotation * Math.PI) / 180;
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    page.drawText(text, {
      x: width / 2 - (textWidth / 2) * cos + (textHeight / 2) * sin,
      y: height / 2 - (textWidth / 2) * sin - (textHeight / 2) * cos,
      size: fontSize,
      font,
      color: rgb(0.5, 0.5, 0.5),
      opacity,
      rotate: pdfDegrees(rotation),
    });
  }
  const bytes = await src.save();
  return {
    data_url: bytesToDataUrl(bytes, 'application/pdf'),
    page_count: total,
    byte_size: bytes.length,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 8. image.image_to_pdf — pack 1+ images into a single PDF.
// ──────────────────────────────────────────────────────────────────────
async function imageToPdf(inputs: RunInputs): Promise<RunOutputs> {
  const images = inputs.images;
  if (!Array.isArray(images) || images.length === 0) throw new ValidationError(`Input 'images' must be an array of at least 1 image data URL`);
  const pageSize = asString(inputs.page_size, 'auto'); // 'auto' = use image dimensions, else 'a4'/'letter'
  const doc = await PDFDocument.create();
  for (const img of images) {
    if (typeof img !== 'string') throw new ValidationError(`Each image must be a data URL string`);
    const bytes = dataUrlToBytes(img);
    let embedded;
    if (img.includes('image/png') || img.includes('image/x-png')) embedded = await doc.embedPng(bytes);
    else if (img.includes('image/jpeg') || img.includes('image/jpg')) embedded = await doc.embedJpg(bytes);
    else {
      // Try JPG first then PNG.
      try { embedded = await doc.embedJpg(bytes); }
      catch { try { embedded = await doc.embedPng(bytes); }
        catch { throw new ValidationError(`Unsupported image format — only PNG and JPEG are embeddable in PDF`); } }
    }
    let pageW = embedded.width;
    let pageH = embedded.height;
    if (pageSize === 'a4') { pageW = 595; pageH = 842; }
    else if (pageSize === 'letter') { pageW = 612; pageH = 792; }
    const page = doc.addPage([pageW, pageH]);
    // Fit image to page preserving aspect ratio.
    const scale = Math.min(pageW / embedded.width, pageH / embedded.height);
    const w = embedded.width * scale;
    const h = embedded.height * scale;
    page.drawImage(embedded, {
      x: (pageW - w) / 2,
      y: (pageH - h) / 2,
      width: w,
      height: h,
    });
  }
  const out = await doc.save();
  return {
    data_url: bytesToDataUrl(out, 'application/pdf'),
    page_count: images.length,
    byte_size: out.length,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 9. svg.svg_to_pdf — render SVG via canvas → embed PNG → PDF.
// ──────────────────────────────────────────────────────────────────────
async function svgToPdf(inputs: RunInputs): Promise<RunOutputs> {
  const svg = requireString(inputs, 'svg');
  if (typeof document === 'undefined') throw new NotImplementedError(`svg_to_pdf needs a browser (canvas + Image)`);
  // Rasterise SVG to PNG via canvas.
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  let png: string;
  let width = 0;
  let height = 0;
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('Failed to render SVG as image'));
      i.src = url;
    });
    // Use natural width or fall back to 800.
    width = img.naturalWidth || 800;
    height = img.naturalHeight || 600;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    ctx.drawImage(img, 0, 0, width, height);
    png = canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
  const doc = await PDFDocument.create();
  const embedded = await doc.embedPng(dataUrlToBytes(png));
  const page = doc.addPage([width, height]);
  page.drawImage(embedded, { x: 0, y: 0, width, height });
  const bytes = await doc.save();
  return {
    data_url: bytesToDataUrl(bytes, 'application/pdf'),
    width, height,
    byte_size: bytes.length,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 10. file_conversion.txt_to_pdf — wrap text into letter-sized pages.
// ──────────────────────────────────────────────────────────────────────
async function txtToPdf(inputs: RunInputs): Promise<RunOutputs> {
  // WinAnsi-safe (Helvetica throws on tabs/control chars/non-Latin).
  const text = sanitizeForWinAnsi(requireString(inputs, 'text'));
  const fontSize = Math.max(8, Math.min(24, asNumber(inputs.font_size, 11)));
  const pageSize = asString(inputs.page_size, 'a4'); // 'a4' or 'letter'
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const PAGE_W = pageSize === 'letter' ? 612 : 595;
  const PAGE_H = pageSize === 'letter' ? 792 : 842;
  const MARGIN = 48;
  const lineHeight = fontSize * 1.4;
  const maxLineWidth = PAGE_W - MARGIN * 2;
  // A single token wider than the column (a long URL / base64 run) previously
  // stayed on one line and rendered past the right margin — split it into
  // column-width character chunks so it wraps instead of overflowing the page.
  function breakLongToken(w: string): string[] {
    if (font.widthOfTextAtSize(w, fontSize) <= maxLineWidth) return [w];
    const parts: string[] = [];
    let chunk = '';
    for (const ch of w) {
      if (chunk && font.widthOfTextAtSize(chunk + ch, fontSize) > maxLineWidth) {
        parts.push(chunk);
        chunk = ch;
      } else {
        chunk += ch;
      }
    }
    if (chunk) parts.push(chunk);
    return parts;
  }
  // Manually word-wrap each input line at pdf-lib font metrics.
  function wrapLine(line: string): string[] {
    if (line === '') return [''];
    const words = line.split(/\s+/).flatMap(breakLongToken);
    const out: string[] = [];
    let cur = '';
    for (const w of words) {
      const candidate = cur ? `${cur} ${w}` : w;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxLineWidth) {
        cur = candidate;
      } else {
        if (cur) out.push(cur);
        cur = w;
      }
    }
    if (cur) out.push(cur);
    return out;
  }
  const allLines: string[] = [];
  for (const ln of text.split(/\r?\n/)) {
    for (const wrapped of wrapLine(ln)) allLines.push(wrapped);
  }
  const linesPerPage = Math.floor((PAGE_H - MARGIN * 2) / lineHeight);
  let pageCount = 0;
  for (let i = 0; i < allLines.length || pageCount === 0; i += linesPerPage) {
    const page = doc.addPage([PAGE_W, PAGE_H]);
    pageCount += 1;
    let y = PAGE_H - MARGIN;
    for (let j = 0; j < linesPerPage && i + j < allLines.length; j++) {
      page.drawText(allLines[i + j]!, { x: MARGIN, y, size: fontSize, font, color: rgb(0, 0, 0) });
      y -= lineHeight;
    }
  }
  const bytes = await doc.save();
  return {
    data_url: bytesToDataUrl(bytes, 'application/pdf'),
    page_count: pageCount,
    line_count: allLines.length,
    byte_size: bytes.length,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 11. file_conversion.markdown_to_pdf
//
// Light markdown rendering — headings, paragraphs, bullets, monospace
// blocks. Full HTML/CSS markdown would need html2pdf + headless render;
// this version handles the common cases without requiring a server.
// ──────────────────────────────────────────────────────────────────────
async function markdownToPdf(inputs: RunInputs): Promise<RunOutputs> {
  // WinAnsi-safe (Helvetica/Courier throw on tabs/control chars/non-Latin) — this
  // covers the body text AND the fenced code-block branch downstream.
  const md = sanitizeForWinAnsi(requireString(inputs, 'markdown'));
  const pageSize = asString(inputs.page_size, 'a4');
  const doc = await PDFDocument.create();
  const body = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const mono = await doc.embedFont(StandardFonts.Courier);
  const PAGE_W = pageSize === 'letter' ? 612 : 595;
  const PAGE_H = pageSize === 'letter' ? 792 : 842;
  const MARGIN = 56;
  const maxWidth = PAGE_W - MARGIN * 2;
  let page = doc.addPage([PAGE_W, PAGE_H]);
  let pageCount = 1;
  let y = PAGE_H - MARGIN;
  function ensureSpace(needed: number) {
    if (y - needed < MARGIN) {
      page = doc.addPage([PAGE_W, PAGE_H]);
      pageCount += 1;
      y = PAGE_H - MARGIN;
    }
  }
  // Char-split a token wider than the column so long URLs/base64 wrap instead
  // of rendering past the right margin (same fix as txt_to_pdf's wrapLine).
  function breakLong(w: string, font: typeof body, size: number): string[] {
    if (font.widthOfTextAtSize(w, size) <= maxWidth) return [w];
    const parts: string[] = [];
    let chunk = '';
    for (const ch of w) {
      if (chunk && font.widthOfTextAtSize(chunk + ch, size) > maxWidth) { parts.push(chunk); chunk = ch; }
      else chunk += ch;
    }
    if (chunk) parts.push(chunk);
    return parts;
  }
  function wrap(text: string, font: typeof body, size: number): string[] {
    const words = text.split(/\s+/).flatMap((w) => breakLong(w, font, size));
    const out: string[] = [];
    let cur = '';
    for (const w of words) {
      const candidate = cur ? `${cur} ${w}` : w;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) cur = candidate;
      else { if (cur) out.push(cur); cur = w; }
    }
    if (cur) out.push(cur);
    return out;
  }
  function drawWrapped(text: string, font: typeof body, size: number, indent = 0) {
    for (const ln of wrap(text, font, size)) {
      ensureSpace(size * 1.4);
      page.drawText(ln, { x: MARGIN + indent, y, size, font, color: rgb(0, 0, 0) });
      y -= size * 1.4;
    }
  }
  // Pre-tokenise lines.
  const lines = md.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]!;
    const trimmed = raw.trimStart();
    if (trimmed.startsWith('```')) {
      // Fenced code block until next ```
      i++;
      while (i < lines.length && !lines[i]!.trimStart().startsWith('```')) {
        ensureSpace(14);
        page.drawText(lines[i]!, { x: MARGIN, y, size: 10, font: mono, color: rgb(0.2, 0.2, 0.2) });
        y -= 13;
        i++;
      }
      y -= 6;
      continue;
    }
    if (trimmed.startsWith('# ')) { ensureSpace(28); drawWrapped(trimmed.slice(2), bold, 22); y -= 4; continue; }
    if (trimmed.startsWith('## ')) { ensureSpace(24); drawWrapped(trimmed.slice(3), bold, 18); y -= 3; continue; }
    if (trimmed.startsWith('### ')) { ensureSpace(20); drawWrapped(trimmed.slice(4), bold, 15); y -= 2; continue; }
    if (/^[-*]\s+/.test(trimmed)) { drawWrapped(`•  ${trimmed.replace(/^[-*]\s+/, '')}`, body, 11, 8); continue; }
    if (/^\d+\.\s+/.test(trimmed)) { drawWrapped(trimmed, body, 11, 8); continue; }
    if (trimmed === '') { y -= 8; continue; }
    drawWrapped(trimmed, body, 11);
  }
  const bytes = await doc.save();
  return {
    data_url: bytesToDataUrl(bytes, 'application/pdf'),
    page_count: pageCount,
    byte_size: bytes.length,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 12. pdf.to_text — extract per-page text via pdfjs-dist (lazy-loaded).
// ──────────────────────────────────────────────────────────────────────

interface PdfJsLib {
  GlobalWorkerOptions: { workerSrc: string };
  getDocument: (opts: { data: Uint8Array }) => { promise: Promise<PdfJsDoc> };
}
interface PdfJsDoc { numPages: number; getPage: (n: number) => Promise<PdfJsPage>; }
interface PdfJsPage {
  getTextContent: () => Promise<{ items: Array<{ str?: string; transform?: number[] }> }>;
  getViewport: (opts: { scale: number }) => { width: number; height: number };
  render: (ctx: { canvasContext: CanvasRenderingContext2D; viewport: { width: number; height: number } }) => { promise: Promise<void> };
}

let pdfjsCache: PdfJsLib | null = null;
async function loadPdfJs(): Promise<PdfJsLib> {
  if (pdfjsCache) return pdfjsCache;
  if (typeof document === 'undefined') throw new NotImplementedError(`pdf.js requires a browser environment.`);
  // Dynamic import keeps the ~500KB worker out of the initial bundle.
  const mod = await import('pdfjs-dist');
  const workerUrl = (await import('pdfjs-dist/build/pdf.worker.mjs?url')).default;
  (mod as unknown as PdfJsLib).GlobalWorkerOptions.workerSrc = workerUrl;
  pdfjsCache = mod as unknown as PdfJsLib;
  return pdfjsCache;
}

async function pdfToText(inputs: RunInputs): Promise<RunOutputs> {
  const pdf = requireString(inputs, 'pdf');
  const bytes = dataUrlToBytes(pdf);
  const pdfjs = await loadPdfJs();
  let doc: PdfJsDoc;
  try { doc = await pdfjs.getDocument({ data: bytes }).promise; }
  catch (e) { throw new ValidationError(`Failed to load PDF: ${e instanceof Error ? e.message : String(e)}`); }
  const pageTexts: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const content = await page.getTextContent();
    // Group items by y-coordinate to approximate line breaks.
    const lines: { y: number; str: string }[] = [];
    for (const it of content.items) {
      if (typeof it.str !== 'string' || !it.transform) continue;
      const y = Math.round(it.transform[5] ?? 0);
      const existing = lines.find((l) => Math.abs(l.y - y) < 2);
      if (existing) existing.str += it.str;
      else lines.push({ y, str: it.str });
    }
    lines.sort((a, b) => b.y - a.y); // top-down
    pageTexts.push(lines.map((l) => l.str).join('\n'));
  }
  const full = pageTexts.join('\n\n--- Page Break ---\n\n');
  return {
    text: full,
    page_count: doc.numPages,
    char_count: full.length,
    word_count: full.split(/\s+/).filter(Boolean).length,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 13. pdf.to_images — render each page to a PNG data URL via pdf.js + canvas.
// ──────────────────────────────────────────────────────────────────────

async function pdfToImages(inputs: RunInputs): Promise<RunOutputs> {
  const pdf = requireString(inputs, 'pdf');
  const scale = Math.max(0.5, Math.min(4, asNumber(inputs.scale, 2)));
  const bytes = dataUrlToBytes(pdf);
  const pdfjs = await loadPdfJs();
  let doc: PdfJsDoc;
  try { doc = await pdfjs.getDocument({ data: bytes }).promise; }
  catch (e) { throw new ValidationError(`Failed to load PDF: ${e instanceof Error ? e.message : String(e)}`); }
  const images: Array<{ page: number; data_url: string; width: number; height: number }> = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    await page.render({ canvasContext: ctx, viewport }).promise;
    images.push({
      page: n,
      data_url: canvas.toDataURL('image/png'),
      width: viewport.width,
      height: viewport.height,
    });
  }
  return { images, page_count: doc.numPages, scale };
}

// ──────────────────────────────────────────────────────────────────────
// 14. pdf.compress — re-save PDF with object stream + use-object-streams
//                    + ignore-encryption. Limited effectiveness (no image
//                    re-compression) but legitimately shrinks bloated PDFs.
// ──────────────────────────────────────────────────────────────────────
async function pdfCompress(inputs: RunInputs): Promise<RunOutputs> {
  const pdf = requireString(inputs, 'pdf');
  const sourceBytes = dataUrlToBytes(pdf);
  let src: PDFDocument;
  try { src = await PDFDocument.load(sourceBytes, { ignoreEncryption: true }); }
  catch (e) { throw new ValidationError(`Failed to load PDF: ${e instanceof Error ? e.message : String(e)}`); }
  const out = await PDFDocument.create();
  const pages = await out.copyPages(src, src.getPageIndices());
  for (const p of pages) out.addPage(p);
  // useObjectStreams=true packs xref entries → usually smaller output.
  const resaved = await out.save({ useObjectStreams: true, addDefaultPage: false });
  // Object-stream re-save can GROW an already-optimized PDF. Never serve a
  // larger "compressed" file — keep whichever is smaller and tell the user when
  // it couldn't shrink, instead of clamping the reduction to a misleading 0%.
  const alreadyOptimized = resaved.length >= sourceBytes.length;
  const bytes = alreadyOptimized ? sourceBytes : resaved;
  const reductionPct = sourceBytes.length > 0
    ? Math.max(0, Math.round(((sourceBytes.length - bytes.length) / sourceBytes.length) * 1000) / 10)
    : 0;
  return {
    data_url: bytesToDataUrl(bytes, 'application/pdf'),
    original_byte_size: sourceBytes.length,
    compressed_byte_size: bytes.length,
    reduction_pct: reductionPct,
    already_optimized: alreadyOptimized,
    page_count: src.getPageCount(),
  };
}

// ──────────────────────────────────────────────────────────────────────
// 15. file_conversion.html_to_pdf — render HTML to PDF via html2canvas → pdf-lib.
//
// Strategy: write the HTML into a sandboxed iframe (off-screen but in the
// document so styles compute), let the browser lay it out, snapshot via
// html2canvas, then embed the PNG into a pdf-lib PDF at the chosen page
// size. This handles inline CSS, fonts already loaded in the page, and
// most layout. External CSS / fonts and remote images obey CORS — we set
// useCORS=true so cross-origin assets only render when the host serves
// the proper headers. No backend, no upload.
// ──────────────────────────────────────────────────────────────────────
async function htmlToPdf(inputs: RunInputs): Promise<RunOutputs> {
  const html = requireString(inputs, 'html');
  const pageSize = asString(inputs.page_size, 'a4'); // 'a4' or 'letter'
  return renderHtmlToPdf(html, pageSize, { sanitize: true });
}

// Internal helper shared by html_to_pdf and docx_to_pdf. Sanitization is
// opt-out so callers that already control the HTML (e.g. mammoth.js output
// from docx_to_pdf) can skip the DOMPurify step.
async function renderHtmlToPdf(
  html: string,
  pageSize: string,
  opts: { sanitize: boolean },
): Promise<RunOutputs> {
  if (typeof document === 'undefined') {
    throw new NotImplementedError(`renderHtmlToPdf requires a browser environment.`);
  }
  const html2canvasMod = await import('html2canvas-pro');
  const html2canvas = html2canvasMod.default;

  let safeHtml = html;
  if (opts.sanitize) {
    const DOMPurifyMod = await import('dompurify');
    const DOMPurify = DOMPurifyMod.default;
  // Sanitize the user's HTML before injecting into the live DOM.
  // The off-screen host is still in our origin — an unsanitized
  // `<img onerror>` or `<script>` would execute with our auth context.
  // DOMPurify with default config strips scripts, event handlers, and
  // dangerous URI schemes (javascript:, data: in unsafe contexts), while
  // preserving styling tags, classes, and inline `style` attributes so
  // the rendered PDF still looks like the user's input.
  safeHtml = DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form'],
    FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover', 'onfocus'],
    });
  }

  // Off-screen render host. Position absolute → out of layout flow but
  // still in the DOM so styles compute.
  const host = document.createElement('div');
  host.style.cssText = 'position:absolute;left:-99999px;top:0;width:794px;background:white;color:black;font-family:sans-serif;padding:0;';
  host.innerHTML = safeHtml;
  document.body.appendChild(host);

  let canvas: HTMLCanvasElement;
  try {
    canvas = await html2canvas(host, {
      backgroundColor: '#ffffff',
      useCORS: true,
      logging: false,
      // 2x scale for crisper text in the PDF.
      scale: 2,
    });
  } catch (e) {
    document.body.removeChild(host);
    throw new ValidationError(`html2canvas failed: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    if (host.parentNode) document.body.removeChild(host);
  }

  // Convert canvas → PNG bytes → pdf-lib.
  const pngDataUrl = canvas.toDataURL('image/png');
  const pngBytes = dataUrlToBytes(pngDataUrl);

  const doc = await PDFDocument.create();
  const png = await doc.embedPng(pngBytes);
  const PAGE_W = pageSize === 'letter' ? 612 : 595;
  const PAGE_H = pageSize === 'letter' ? 792 : 842;
  const MARGIN = 24;
  const contentW = PAGE_W - MARGIN * 2;
  const aspect = png.width / png.height;
  const imgW = contentW;
  const imgH = imgW / aspect;
  // Slice the tall image across as many pages as needed.
  const contentH = PAGE_H - MARGIN * 2;
  const pageImgH = contentH;
  const totalPages = Math.max(1, Math.ceil(imgH / pageImgH));
  // We can't easily slice an embedded PNG in pdf-lib — instead crop the
  // canvas per page before embedding.
  const totalDoc = await PDFDocument.create();
  const sliceCanvas = document.createElement('canvas');
  const sliceCtx = sliceCanvas.getContext('2d');
  if (!sliceCtx) throw new Error('Canvas 2D context unavailable');
  // px-per-page = PDF-units-per-page (pageImgH) × px-per-PDF-unit (canvas.width/imgW).
  // The old `canvas.width / aspect` collapses to canvas.height, over-sizing the
  // slice so a multi-page document was crammed into page 1 (rest truncated).
  const sliceHeightPx = Math.floor(canvas.width * (pageImgH / imgW));
  let renderedPages = 0;
  for (let i = 0; i < totalPages; i++) {
    const srcY = i * sliceHeightPx;
    const srcH = Math.min(sliceHeightPx, canvas.height - srcY);
    if (srcH <= 0) break;
    sliceCanvas.width = canvas.width;
    sliceCanvas.height = srcH;
    sliceCtx.fillStyle = '#ffffff';
    sliceCtx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
    sliceCtx.drawImage(canvas, 0, srcY, canvas.width, srcH, 0, 0, canvas.width, srcH);
    const sliceBytes = dataUrlToBytes(sliceCanvas.toDataURL('image/png'));
    const slicePng = await totalDoc.embedPng(sliceBytes);
    const page = totalDoc.addPage([PAGE_W, PAGE_H]);
    const drawH = (srcH / canvas.width) * imgW;
    page.drawImage(slicePng, { x: MARGIN, y: PAGE_H - MARGIN - drawH, width: imgW, height: drawH });
    renderedPages += 1;
  }
  const bytes = await totalDoc.save();
  // Suppress unused warning — doc was used for sizing only.
  void doc;
  return {
    data_url: bytesToDataUrl(bytes, 'application/pdf'),
    page_count: renderedPages,
    byte_size: bytes.length,
    source_canvas_px: { width: canvas.width, height: canvas.height },
  };
}

// ──────────────────────────────────────────────────────────────────────
// 16. pdf.ocr — extract text from image-based PDFs via tesseract.js.
//
// Strategy: render each PDF page to a canvas via pdf.js (already wired),
// then feed the canvas to Tesseract for OCR. Slow (~1-3s/page in browser)
// but accurate for printed text. Adds ~10MB lazy chunk; only loads when
// the tool runs. Language defaults to English; a future iteration can
// expose `lang` in inputs once the language download UX is wired.
// ──────────────────────────────────────────────────────────────────────
async function pdfOcr(inputs: RunInputs): Promise<RunOutputs> {
  const pdf = requireString(inputs, 'pdf');
  const lang = asString(inputs.lang, 'eng');
  const bytes = dataUrlToBytes(pdf);
  const pdfjs = await loadPdfJs();
  let doc: PdfJsDoc;
  try { doc = await pdfjs.getDocument({ data: bytes }).promise; }
  catch (e) { throw new ValidationError(`Failed to load PDF: ${e instanceof Error ? e.message : String(e)}`); }

  const tesseractMod = await import('tesseract.js');
  const worker = await tesseractMod.createWorker(lang);

  try {
    const pageTexts: string[] = [];
    const confidences: number[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const viewport = page.getViewport({ scale: 2 });
      const canvas = document.createElement('canvas');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context unavailable');
      await page.render({ canvasContext: ctx, viewport }).promise;
      const { data } = await worker.recognize(canvas);
      pageTexts.push(data.text);
      if (typeof data.confidence === 'number') confidences.push(data.confidence);
    }
    const full = pageTexts.join('\n\n--- Page Break ---\n\n');
    const avgConfidence = confidences.length > 0
      ? Math.round(confidences.reduce((a, b) => a + b, 0) / confidences.length * 10) / 10
      : 0;
    return {
      text: full,
      page_count: doc.numPages,
      char_count: full.length,
      word_count: full.split(/\s+/).filter(Boolean).length,
      avg_confidence: avgConfidence,
      lang,
    };
  } finally {
    await worker.terminate();
  }
}

// ──────────────────────────────────────────────────────────────────────
// 17. file_conversion.docx_to_pdf — convert .docx to PDF via mammoth + html_to_pdf.
//
// Strategy: mammoth.js produces semantic HTML from the .docx XML. We then
// feed that HTML through the existing renderHtmlToPdf pipeline (html2canvas
// → pdf-lib). Mammoth's output is already trusted (it strips embedded
// scripts / event handlers by design), so we skip DOMPurify on the second
// pass to preserve list/table semantics that DOMPurify can rewrite.
//
// Inputs:
//   - docx: data URL of an uploaded .docx file
//   - page_size: 'a4' | 'letter'
// ──────────────────────────────────────────────────────────────────────
async function docxToPdf(inputs: RunInputs): Promise<RunOutputs> {
  const docx = requireString(inputs, 'docx');
  const pageSize = asString(inputs.page_size, 'a4');
  if (typeof document === 'undefined') {
    throw new NotImplementedError(`docx_to_pdf requires a browser environment.`);
  }
  const docxBytes = dataUrlToBytes(docx);
  // mammoth.js consumes an ArrayBuffer or Buffer; pass a fresh ArrayBuffer
  // slice so the view is not detached.
  const mammothMod = await import('mammoth');
  const mammoth = mammothMod.default;
  let result: { value: string; messages: Array<{ message: string; type: string }> };
  try {
    result = await mammoth.convertToHtml({
      arrayBuffer: docxBytes.buffer.slice(
        docxBytes.byteOffset,
        docxBytes.byteOffset + docxBytes.byteLength,
      ) as ArrayBuffer,
    });
  } catch (e) {
    throw new ValidationError(`Failed to read .docx: ${e instanceof Error ? e.message : String(e)}`);
  }
  // Wrap mammoth's body fragment in minimal styling so the off-screen
  // render matches typical Word output (line height, body font).
  const wrappedHtml = `<div style="font-family:'Segoe UI',Arial,sans-serif;font-size:11pt;line-height:1.5;color:#000;padding:24px;">${result.value}</div>`;
  const pdf = await renderHtmlToPdf(wrappedHtml, pageSize, { sanitize: false });
  // Surface mammoth warnings (unsupported styles, missing fonts, etc.)
  // so the user understands fidelity differences.
  const warnings = result.messages.filter((m) => m.type === 'warning').map((m) => m.message);
  return {
    ...pdf,
    mammoth_warnings: warnings,
    warning_count: warnings.length,
  };
}

// ──────────────────────────────────────────────────────────────────────
// pdf.metadata — read document info (title, author, subject, etc.) + page
// count + file size from a PDF. Uses pdf-lib (already a dep) to parse.
// ──────────────────────────────────────────────────────────────────────
async function pdfMetadata(inputs: RunInputs): Promise<RunOutputs> {
  const pdf = requireString(inputs, 'pdf');
  const bytes = dataUrlToBytes(pdf);
  let doc;
  try { doc = await PDFDocument.load(bytes, { ignoreEncryption: true }); }
  catch (e) { throw new ValidationError(`Failed to load PDF: ${e instanceof Error ? e.message : String(e)}`); }
  const fmtDate = (d: Date | undefined): string | null => {
    if (!d) return null;
    try { return d.toISOString(); } catch { return null; }
  };
  return {
    title: doc.getTitle() ?? null,
    author: doc.getAuthor() ?? null,
    subject: doc.getSubject() ?? null,
    keywords: doc.getKeywords() ?? null,
    creator: doc.getCreator() ?? null,
    producer: doc.getProducer() ?? null,
    creation_date: fmtDate(doc.getCreationDate()),
    modification_date: fmtDate(doc.getModificationDate()),
    page_count: doc.getPageCount(),
    file_size_bytes: bytes.length,
    file_size_kb: Math.round(bytes.length / 1024),
    pdf_version: 'PDF 1.4+', // pdf-lib doesn't expose version directly
  };
}

// ──────────────────────────────────────────────────────────────────────
// Dispatch.
// ──────────────────────────────────────────────────────────────────────

type ToolHandler = (inputs: RunInputs) => RunOutputs | Promise<RunOutputs>;

const HANDLERS: Record<string, ToolHandler> = {
  'pdf.metadata': pdfMetadata,
  'pdf.merger': pdfMerger,
  'pdf.splitter': pdfSplitter,
  'pdf.rotate': pdfRotate,
  'pdf.page_extract': pdfPageExtract,
  'pdf.password_add': pdfPasswordAdd,
  'pdf.password_remove': pdfPasswordRemove,
  'pdf.watermark': pdfWatermark,
  'image.image_to_pdf': imageToPdf,
  'svg.svg_to_pdf': svgToPdf,
  'file_conversion.txt_to_pdf': txtToPdf,
  'file_conversion.markdown_to_pdf': markdownToPdf,
  'file_conversion.html_to_pdf': htmlToPdf,
  'file_conversion.docx_to_pdf': docxToPdf,
  'pdf.to_text': pdfToText,
  'pdf.to_images': pdfToImages,
  'pdf.compress': pdfCompress,
  'pdf.ocr': pdfOcr,
};

export const PDF_RUNNER_TOOL_IDS: readonly string[] = Object.freeze(Object.keys(HANDLERS));

function utf8ByteLength(value: unknown): number {
  try { return new TextEncoder().encode(typeof value === 'string' ? value : JSON.stringify(value ?? null)).length; }
  catch { return 0; }
}
function makeRunId(): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  if (g.crypto?.randomUUID) return g.crypto.randomUUID();
  return `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

const RUNNER_KEY = 'pdf-runner';

export async function run(opts: RunOptions): Promise<RunResult> {
  const start = performance.now();
  const runId = opts.runId ?? makeRunId();
  const toolId = opts.toolId;
  const toolSlug = opts.toolSlug ?? '';
  const userId = opts.userId ?? null;
  const isAnonymous = opts.isAnonymous ?? userId === null;
  const inputByteSize = utf8ByteLength(opts.inputs);
  telemetry.toolRunStarted({ runId, toolId, toolSlug, userId, isAnonymous, inputByteSize, runnerKey: RUNNER_KEY });
  const handler = HANDLERS[toolId];
  if (!handler) {
    const result: RunFailure = {
      ok: false, errorCode: 'UNKNOWN_TOOL',
      errorMessage: `pdf-runner does not handle tool '${toolId}'`,
      durationMs: performance.now() - start,
    };
    telemetry.toolRunFailed({ runId, toolId, toolSlug, userId, isAnonymous, durationMs: result.durationMs, errorCode: result.errorCode, errorMessage: result.errorMessage });
    return result;
  }
  try {
    const outputs = await handler(opts.inputs);
    const durationMs = performance.now() - start;
    const outputByteSize = utf8ByteLength(outputs);
    const result: RunSuccess = { ok: true, outputs, durationMs, outputByteSize };
    telemetry.toolRunCompleted({ runId, toolId, toolSlug, userId, isAnonymous, durationMs, outputByteSize, outputStorageStrategy: 'inline' });
    return result;
  } catch (err) {
    const durationMs = performance.now() - start;
    const errorCode = err instanceof ValidationError ? 'VALIDATION_FAILED'
      : err instanceof NotImplementedError ? 'NOT_IMPLEMENTED' : 'HANDLER_THREW';
    const errorMessage = err instanceof Error ? `${err.name}: ${err.message}` : 'Unknown handler error';
    const result: RunFailure = { ok: false, errorCode, errorMessage, durationMs };
    telemetry.toolRunFailed({ runId, toolId, toolSlug, userId, isAnonymous, durationMs, errorCode, errorMessage });
    return result;
  }
}

export const pdfRunner: RunnerModule = {
  key: RUNNER_KEY,
  categories: Object.freeze(['pdf', 'image', 'svg', 'file_conversion']),
  run,
};

export default pdfRunner;
