// File conversion runner (RUNNER-file-conversion-runner — phase-5).
//
// Dispatches 4 LIVE pure-JS file format conversions. The other
// file_conversion tools (docx/xlsx/pdf/ico) all need libraries and stay
// todo behind their owning RUNNER-* tasks.
//
// Tools shipped:
//   1. file_conversion.env_to_json         — .env file → JSON object
//   2. file_conversion.csv_to_html_table   — CSV → <table> HTML
//   3. file_conversion.json_to_html_table  — flat JSON array → <table> HTML
//   4. file_conversion.tsv_converter       — TSV → CSV / JSON

import yaml from 'js-yaml';
import * as smolToml from 'smol-toml';
import { telemetry } from '@/lib/telemetry';
import type {
  RunFailure, RunOptions, RunResult, RunSuccess, RunnerModule, RunInputs, RunOutputs,
} from './types';

class ValidationError extends Error {
  constructor(message: string) { super(message); this.name = 'ValidationError'; }
}
class NotImplementedError extends Error {
  constructor(message: string) { super(message); this.name = 'NotImplementedError'; }
}

/**
 * Decode a base64 string to a binary string, reclassifying the raw DOMException
 * that atob throws on malformed input as a ValidationError so the runner reports
 * VALIDATION_FAILED (bad upload) rather than HANDLER_THREW (internal error).
 */
function decodeBase64(b64: string): string {
  try {
    return typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('binary');
  } catch {
    throw new ValidationError('File is not valid base64 — the upload may be corrupt or truncated.');
  }
}

function asString(v: unknown, dflt: string): string { return typeof v === 'string' ? v : dflt; }
function requireString(inputs: RunInputs, key: string): string {
  const v = inputs[key];
  if (typeof v !== 'string') throw new ValidationError(`Input '${key}' must be a string`);
  return v;
}
function asBool(v: unknown, dflt: boolean): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string') return v === 'true' || v === '1';
  return dflt;
}
function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// ──────────────────────────────────────────────────────────────────────
// CSV parser — RFC-4180 lite. Handles quoted cells with embedded commas
// and "" escape for literal quotes.
// ──────────────────────────────────────────────────────────────────────
function parseCsv(text: string, delim: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  let i = 0;
  while (i < text.length) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i += 2; continue; }
        inQuotes = false; i++; continue;
      }
      cell += ch; i++; continue;
    }
    if (ch === '"') { inQuotes = true; i++; continue; }
    if (ch === delim) { row.push(cell); cell = ''; i++; continue; }
    if (ch === '\r') { i++; continue; }
    if (ch === '\n') {
      row.push(cell); rows.push(row); row = []; cell = ''; i++; continue;
    }
    cell += ch; i++;
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  // Drop fully-empty trailing rows.
  while (rows.length > 0 && rows[rows.length - 1]!.every((c) => c === '')) rows.pop();
  return rows;
}

// ──────────────────────────────────────────────────────────────────────
// 1. env_to_json — parse .env format → { key: value }.
//
// Handles:
//   - KEY=value
//   - KEY="value with spaces"
//   - KEY='value with spaces'
//   - KEY=value # trailing comment
//   - export KEY=value
//   - empty lines + # comments
//   - escape sequences in double-quoted strings (\n, \t, \r, \\, \")
// ──────────────────────────────────────────────────────────────────────
function envToJson(inputs: RunInputs): RunOutputs {
  const env = requireString(inputs, 'env');
  const out: Record<string, string> = {};
  const lines = env.split(/\r?\n/);
  for (const raw of lines) {
    let line = raw.trim();
    if (line === '' || line.startsWith('#')) continue;
    if (line.startsWith('export ')) line = line.slice(7).trimStart();
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    let value = line.slice(eq + 1).trim();
    // Detect quoted string.
    if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) {
      // Process escape sequences for double quotes.
      value = value.slice(1, -1).replace(/\\(["\\nrt])/g, (_m, c) => {
        switch (c) { case 'n': return '\n'; case 'r': return '\r'; case 't': return '\t'; case '\\': return '\\'; case '"': return '"'; default: return c; }
      });
    } else if (value.startsWith("'") && value.endsWith("'") && value.length >= 2) {
      value = value.slice(1, -1);
    } else {
      // Strip trailing comment after unquoted value.
      const hashIdx = value.indexOf(' #');
      if (hashIdx !== -1) value = value.slice(0, hashIdx).trimEnd();
    }
    out[key] = value;
  }
  return { json: out, count: Object.keys(out).length };
}

// ──────────────────────────────────────────────────────────────────────
// 2. csv_to_html_table — CSV → <table> HTML.
// ──────────────────────────────────────────────────────────────────────
function csvToHtmlTable(inputs: RunInputs): RunOutputs {
  const csv = requireString(inputs, 'csv');
  const delim = asString(inputs.delimiter, ',');
  const hasHeader = asBool(inputs.has_header, true);
  const tableClass = asString(inputs.table_class, '').trim();
  const rows = parseCsv(csv, delim);
  if (rows.length === 0) throw new ValidationError(`CSV must contain at least one row`);
  const tableAttr = tableClass ? ` class="${escapeHtml(tableClass)}"` : '';
  const lines: string[] = [`<table${tableAttr}>`];
  let bodyStart = 0;
  if (hasHeader) {
    const head = rows[0]!;
    lines.push('  <thead>');
    lines.push('    <tr>' + head.map((c) => `<th>${escapeHtml(c)}</th>`).join('') + '</tr>');
    lines.push('  </thead>');
    bodyStart = 1;
  }
  lines.push('  <tbody>');
  for (let i = bodyStart; i < rows.length; i++) {
    lines.push('    <tr>' + rows[i]!.map((c) => `<td>${escapeHtml(c)}</td>`).join('') + '</tr>');
  }
  lines.push('  </tbody>');
  lines.push('</table>');
  return {
    html: lines.join('\n'),
    row_count: rows.length - bodyStart,
    column_count: rows[0]!.length,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 3. json_to_html_table — JSON array of flat objects → <table> HTML.
// ──────────────────────────────────────────────────────────────────────
function jsonToHtmlTable(inputs: RunInputs): RunOutputs {
  const jsonStr = requireString(inputs, 'json');
  const tableClass = asString(inputs.table_class, '').trim();
  let data: unknown;
  try { data = JSON.parse(jsonStr); }
  catch (e) { throw new ValidationError(`Invalid JSON: ${e instanceof Error ? e.message : String(e)}`); }
  if (!Array.isArray(data)) throw new ValidationError(`JSON root must be an array of objects`);
  if (data.length === 0) throw new ValidationError(`JSON array must contain at least one object`);
  // Compute union of keys across all rows.
  const keySet = new Set<string>();
  for (const row of data) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      throw new ValidationError(`Each array entry must be a flat object — got ${Array.isArray(row) ? 'array' : typeof row}`);
    }
    for (const k of Object.keys(row as object)) keySet.add(k);
  }
  const keys = [...keySet];
  const tableAttr = tableClass ? ` class="${escapeHtml(tableClass)}"` : '';
  const lines: string[] = [`<table${tableAttr}>`];
  lines.push('  <thead>');
  lines.push('    <tr>' + keys.map((k) => `<th>${escapeHtml(k)}</th>`).join('') + '</tr>');
  lines.push('  </thead>');
  lines.push('  <tbody>');
  for (const row of data as Record<string, unknown>[]) {
    const cells = keys.map((k) => {
      const v = row[k];
      if (v === undefined || v === null) return '<td></td>';
      const text = typeof v === 'string' ? v : (typeof v === 'object' ? JSON.stringify(v) : String(v));
      return `<td>${escapeHtml(text)}</td>`;
    });
    lines.push('    <tr>' + cells.join('') + '</tr>');
  }
  lines.push('  </tbody>');
  lines.push('</table>');
  return {
    html: lines.join('\n'),
    row_count: data.length,
    column_count: keys.length,
    columns: keys,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 4. tsv_converter — TSV → CSV / JSON.
// ──────────────────────────────────────────────────────────────────────
function tsvConverter(inputs: RunInputs): RunOutputs {
  const tsv = requireString(inputs, 'tsv');
  const target = asString(inputs.target, 'csv').toLowerCase();
  const hasHeader = asBool(inputs.has_header, true);
  const rows = parseCsv(tsv, '\t');
  if (rows.length === 0) throw new ValidationError(`TSV must contain at least one row`);
  // row_count means DATA rows (header excluded when present) in every target so
  // the same TSV reports the same count whether converted to CSV or JSON.
  const dataRowCount = hasHeader ? Math.max(0, rows.length - 1) : rows.length;
  if (target === 'csv') {
    const out = rows.map((row) => row.map((cell) => {
      // Quote when needed.
      if (cell.includes(',') || cell.includes('"') || cell.includes('\n')) {
        return `"${cell.replace(/"/g, '""')}"`;
      }
      return cell;
    }).join(',')).join('\n');
    return { csv: out, row_count: dataRowCount, total_rows: rows.length, column_count: rows[0]!.length };
  }
  if (target === 'json') {
    const data: Array<Record<string, string>> = [];
    const header = hasHeader ? rows[0]! : rows[0]!.map((_, i) => `col_${i + 1}`);
    const start = hasHeader ? 1 : 0;
    for (let i = start; i < rows.length; i++) {
      const row = rows[i]!;
      const obj: Record<string, string> = {};
      for (let j = 0; j < header.length; j++) {
        obj[header[j]!] = row[j] ?? '';
      }
      data.push(obj);
    }
    return { json: JSON.stringify(data, null, 2), row_count: data.length, total_rows: rows.length, column_count: header.length };
  }
  throw new ValidationError(`Unknown target '${target}'. Use 'csv' or 'json'.`);
}

// ──────────────────────────────────────────────────────────────────────
// 5. yaml_to_json — file_conversion mirror of json_data.yaml_to_json.
// ──────────────────────────────────────────────────────────────────────
function yamlToJson(inputs: RunInputs): RunOutputs {
  const text = typeof inputs.text === 'string' ? inputs.text : typeof inputs.yaml === 'string' ? inputs.yaml : null;
  if (text === null) throw new ValidationError(`Input 'text' (YAML string) is required`);
  let parsed: unknown;
  try { parsed = yaml.load(text); }
  catch (e) { throw new ValidationError(`Invalid YAML: ${e instanceof Error ? e.message : String(e)}`); }
  return { text: JSON.stringify(parsed ?? null, null, 2) };
}

// ──────────────────────────────────────────────────────────────────────
// 6. json_to_yaml — mirror.
// ──────────────────────────────────────────────────────────────────────
function jsonToYaml(inputs: RunInputs): RunOutputs {
  const text = typeof inputs.text === 'string' ? inputs.text : typeof inputs.json === 'string' ? inputs.json : null;
  if (text === null) throw new ValidationError(`Input 'text' (JSON string) is required`);
  let value: unknown;
  try { value = JSON.parse(text); }
  catch (e) { throw new ValidationError(`Invalid JSON: ${e instanceof Error ? e.message : String(e)}`); }
  let out: string;
  try { out = yaml.dump(value, { indent: 2, noRefs: true }); }
  catch (e) { throw new ValidationError(`Cannot serialize to YAML: ${e instanceof Error ? e.message : String(e)}`); }
  return { text: out.replace(/\n$/, '') };
}

// ──────────────────────────────────────────────────────────────────────
// 7. toml_to_json — mirror.
// ──────────────────────────────────────────────────────────────────────
function tomlToJson(inputs: RunInputs): RunOutputs {
  const text = typeof inputs.text === 'string' ? inputs.text : typeof inputs.toml === 'string' ? inputs.toml : null;
  if (text === null) throw new ValidationError(`Input 'text' (TOML string) is required`);
  let parsed: unknown;
  try { parsed = smolToml.parse(text); }
  catch (e) { throw new ValidationError(`Invalid TOML: ${e instanceof Error ? e.message : String(e)}`); }
  return { text: JSON.stringify(parsed, null, 2) };
}

// ──────────────────────────────────────────────────────────────────────
// 8. xlsx_to_csv — extract a worksheet from XLSX → CSV via SheetJS.
// ──────────────────────────────────────────────────────────────────────
async function xlsxToCsv(inputs: RunInputs): Promise<RunOutputs> {
  const xlsxDataUrl = requireString(inputs, 'xlsx');
  const sheetName = asString(inputs.sheet, '');
  const comma = xlsxDataUrl.indexOf(',');
  const base64 = comma === -1 ? xlsxDataUrl : xlsxDataUrl.slice(comma + 1);
  const bin = decodeBase64(base64);
  const buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  const XLSX = await import('xlsx');
  let wb: ReturnType<typeof XLSX.read>;
  try { wb = XLSX.read(buf, { type: 'array' }); }
  catch (e) { throw new ValidationError(`Failed to parse XLSX: ${e instanceof Error ? e.message : String(e)}`); }
  const sheets = wb.SheetNames;
  if (sheets.length === 0) throw new ValidationError(`XLSX has no sheets`);
  const target = sheetName && sheets.includes(sheetName) ? sheetName : sheets[0]!;
  const sheet = wb.Sheets[target];
  if (!sheet) throw new ValidationError(`Sheet '${target}' not found`);
  const csv = XLSX.utils.sheet_to_csv(sheet);
  return {
    csv,
    sheet: target,
    sheets,
    row_count: csv.split(/\r?\n/).filter((l) => l.length > 0).length,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 9. csv_to_xlsx — wrap CSV into an XLSX workbook via SheetJS.
// ──────────────────────────────────────────────────────────────────────
async function csvToXlsx(inputs: RunInputs): Promise<RunOutputs> {
  const csv = requireString(inputs, 'csv');
  const sheetName = asString(inputs.sheet, 'Sheet1');
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet(parseCsv(csv, ','));
  XLSX.utils.book_append_sheet(wb, sheet, sheetName);
  // XLSX.write({type:'array'}) returns an ArrayBuffer — wrap it in a Uint8Array
  // so the byte loop actually runs. Casting it `as Uint8Array` made `out.length`
  // undefined → the loop never executed → a 0-byte, unopenable .xlsx every time
  // (jsonToXlsx already does this correctly).
  const out = new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);
  // Bytes → base64 data URL.
  let bin = '';
  for (let i = 0; i < out.length; i++) bin += String.fromCharCode(out[i]!);
  const dataUrl = `data:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;base64,${btoa(bin)}`;
  return {
    data_url: dataUrl,
    sheet: sheetName,
    byte_size: out.length,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 10. ico_to_png — parse ICO container, return its largest frame as PNG.
//
// ICO format:
//   ICONDIR: 6 bytes (reserved=0, type=1=ICO, count)
//   ICONDIRENTRY[count]: 16 bytes each (w, h, palette, reserved, planes, bpp,
//                                       bytesInRes, imageOffset)
//   then per-entry image data — either a PNG blob (if first 8 bytes are PNG
//   signature) or a BMP-format DIB (without file header).
// ──────────────────────────────────────────────────────────────────────
function bytesEqual(a: Uint8Array, b: number[], offset = 0): boolean {
  for (let i = 0; i < b.length; i++) if (a[offset + i] !== b[i]) return false;
  return true;
}
async function icoToPng(inputs: RunInputs): Promise<RunOutputs> {
  const ico = requireString(inputs, 'ico');
  const comma = ico.indexOf(',');
  const base64 = comma === -1 ? ico : ico.slice(comma + 1);
  const bin = decodeBase64(base64);
  const buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  if (buf.length < 6) throw new ValidationError(`Input is too small to be an ICO file`);
  const view = new DataView(buf.buffer);
  const reserved = view.getUint16(0, true);
  const type = view.getUint16(2, true);
  const count = view.getUint16(4, true);
  if (reserved !== 0 || (type !== 1 && type !== 2) || count === 0) {
    throw new ValidationError(`Not a valid ICO file (header reserved=${reserved} type=${type} count=${count})`);
  }
  // Pick the largest frame by image size.
  let best: { offset: number; size: number; width: number; height: number; index: number } | null = null;
  for (let i = 0; i < count; i++) {
    const base = 6 + i * 16;
    if (base + 16 > buf.length) break;
    const width = buf[base] === 0 ? 256 : buf[base]!;
    const height = buf[base + 1] === 0 ? 256 : buf[base + 1]!;
    const bytesInRes = view.getUint32(base + 8, true);
    const offset = view.getUint32(base + 12, true);
    const area = width * height;
    if (!best || area > best.width * best.height) {
      best = { offset, size: bytesInRes, width, height, index: i };
    }
  }
  if (!best) throw new ValidationError(`No valid frame found in ICO`);
  const frame = buf.slice(best.offset, best.offset + best.size);
  // PNG signature check: 89 50 4E 47 0D 0A 1A 0A
  if (bytesEqual(frame, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    // Already PNG — emit directly.
    let pngBin = '';
    for (let i = 0; i < frame.length; i++) pngBin += String.fromCharCode(frame[i]!);
    return {
      data_url: `data:image/png;base64,${btoa(pngBin)}`,
      width: best.width,
      height: best.height,
      frame_count: count,
      selected_frame: best.index,
      source_format: 'png',
    };
  }
  // BMP DIB — wrap into a canvas to re-emit as PNG.
  // The DIB inside ICO is "AND-mask + XOR-mask". For 32-bit BGRA, the image
  // is stored upside-down in bottom-up rows. Most modern icons embed PNG
  // directly, so we keep this path minimal: decode header, render BGRA pixels.
  if (frame.length < 40) throw new ValidationError(`BMP DIB header too short`);
  const dibSize = view.getUint32(best.offset, true);
  if (dibSize !== 40) throw new ValidationError(`Unsupported DIB header size ${dibSize} (expected BITMAPINFOHEADER = 40)`);
  const dibWidth = view.getInt32(best.offset + 4, true);
  const dibHeight = view.getInt32(best.offset + 8, true); // doubled (image + mask)
  const bpp = view.getUint16(best.offset + 14, true);
  if (bpp !== 32) throw new ValidationError(`ICO frame uses ${bpp} bpp — only 32-bit BGRA is supported in this client-side decoder. Use a server-side runner for paletted ICOs.`);
  const w = dibWidth;
  const h = dibHeight / 2;
  if (typeof document === 'undefined') throw new NotImplementedError(`Canvas required for BMP→PNG decode`);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  const imageData = ctx.createImageData(w, h);
  const pixelStart = best.offset + 40;
  for (let y = 0; y < h; y++) {
    // BMP is bottom-up; flip y-axis when writing to ImageData.
    const dstRow = h - 1 - y;
    for (let x = 0; x < w; x++) {
      const srcIdx = pixelStart + (y * w + x) * 4;
      const dstIdx = (dstRow * w + x) * 4;
      imageData.data[dstIdx] = buf[srcIdx + 2]!;       // R from BGRA
      imageData.data[dstIdx + 1] = buf[srcIdx + 1]!;   // G
      imageData.data[dstIdx + 2] = buf[srcIdx]!;       // B
      imageData.data[dstIdx + 3] = buf[srcIdx + 3]!;   // A
    }
  }
  ctx.putImageData(imageData, 0, 0);
  return {
    data_url: canvas.toDataURL('image/png'),
    width: w,
    height: h,
    frame_count: count,
    selected_frame: best.index,
    source_format: 'bmp',
  };
}

// ──────────────────────────────────────────────────────────────────────
// 11. png_to_ico — wrap a PNG into a minimal ICO container.
//
// Single-frame ICO. We resize the source PNG to 256×256 max (ICO supports
// up to 256×256 per frame), or smaller if the source is smaller. The data
// portion is the PNG bytes as-is — that's a valid Vista+ ICO frame.
// ──────────────────────────────────────────────────────────────────────
async function pngToIco(inputs: RunInputs): Promise<RunOutputs> {
  const png = requireString(inputs, 'png');
  if (typeof document === 'undefined') throw new NotImplementedError(`Canvas required for ICO build`);
  // Decode PNG to learn dimensions, then re-encode at ≤256×256 if needed.
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error('Failed to decode PNG'));
    im.src = png;
  });
  const maxDim = Math.min(256, Math.max(img.naturalWidth, img.naturalHeight));
  const scale = maxDim / Math.max(img.naturalWidth, img.naturalHeight);
  const targetW = Math.max(1, Math.round(img.naturalWidth * scale));
  const targetH = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, targetW, targetH);
  const resizedPng = canvas.toDataURL('image/png');
  const pngBytes = (() => {
    const comma = resizedPng.indexOf(',');
    const b64 = comma === -1 ? resizedPng : resizedPng.slice(comma + 1);
    const bin = decodeBase64(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  })();
  // Build ICO header.
  //   ICONDIR (6 bytes) + 1 × ICONDIRENTRY (16 bytes) + PNG bytes.
  const header = new Uint8Array(6 + 16);
  const hv = new DataView(header.buffer);
  hv.setUint16(0, 0, true);    // reserved
  hv.setUint16(2, 1, true);    // type=ICO
  hv.setUint16(4, 1, true);    // count=1
  // ICONDIRENTRY
  header[6] = targetW >= 256 ? 0 : targetW;   // width (0 means 256)
  header[7] = targetH >= 256 ? 0 : targetH;   // height
  header[8] = 0;                              // palette
  header[9] = 0;                              // reserved
  hv.setUint16(10, 1, true);   // planes
  hv.setUint16(12, 32, true);  // bpp
  hv.setUint32(14, pngBytes.length, true);   // bytesInRes
  hv.setUint32(18, 22, true);  // imageOffset (right after header)
  const total = new Uint8Array(header.length + pngBytes.length);
  total.set(header, 0);
  total.set(pngBytes, header.length);
  let bin = '';
  for (let i = 0; i < total.length; i++) bin += String.fromCharCode(total[i]!);
  return {
    data_url: `data:image/x-icon;base64,${btoa(bin)}`,
    width: targetW,
    height: targetH,
    byte_size: total.length,
  };
}

// ──────────────────────────────────────────────────────────────────────
// json_to_markdown — flatten JSON to nested markdown lists with code blocks.
// ──────────────────────────────────────────────────────────────────────
function jsonToMarkdown(inputs: RunInputs): RunOutputs {
  const raw = requireString(inputs, 'json');
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch (e) { throw new ValidationError(`Invalid JSON: ${e instanceof Error ? e.message : String(e)}`); }
  function render(value: unknown, depth: number): string {
    const indent = '  '.repeat(depth);
    if (value === null) return `${indent}- _null_\n`;
    if (typeof value !== 'object') {
      if (typeof value === 'string') return `${indent}- ${value}\n`;
      return `${indent}- ${String(value)}\n`;
    }
    if (Array.isArray(value)) {
      if (value.length === 0) return `${indent}- _[]_\n`;
      return value.map((v) => render(v, depth)).join('');
    }
    const obj = value as Record<string, unknown>;
    return Object.entries(obj).map(([k, v]) => {
      if (v !== null && typeof v === 'object') {
        return `${indent}- **${k}:**\n${render(v, depth + 1)}`;
      }
      return `${indent}- **${k}:** ${typeof v === 'string' ? v : String(v)}\n`;
    }).join('');
  }
  const markdown = render(parsed, 0);
  return { markdown, output: markdown, byte_size: markdown.length };
}

// ──────────────────────────────────────────────────────────────────────
// json_to_sql / csv_to_sql / sql_to_json / sql_to_csv — INSERT-row codecs.
// ──────────────────────────────────────────────────────────────────────
function sqlEscape(v: unknown): string {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  // Nested objects/arrays previously hit String(v) → literal '[object Object]'
  // in the INSERT. Serialize them as JSON strings instead.
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return `'${s.replace(/'/g, "''")}'`;
}
function sqlIdent(name: string): string {
  // Strip non-safe chars; wrap in double quotes for safety with reserved words.
  const safe = name.replace(/[^a-zA-Z0-9_]/g, '_');
  return /^[a-zA-Z_]/.test(safe) ? safe : `_${safe}`;
}
function jsonToSql(inputs: RunInputs): RunOutputs {
  const raw = requireString(inputs, 'json');
  const table = sqlIdent(asString(inputs.table, 'data'));
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch (e) { throw new ValidationError(`Invalid JSON: ${e instanceof Error ? e.message : String(e)}`); }
  const rows = Array.isArray(parsed) ? parsed : [parsed];
  if (rows.length === 0) return { sql: `-- No rows`, output: '', row_count: 0 };
  // Collect columns across all rows for consistent INSERTs
  const cols = new Set<string>();
  for (const r of rows) {
    if (r && typeof r === 'object' && !Array.isArray(r)) Object.keys(r).forEach((k) => cols.add(k));
  }
  const colList = [...cols];
  const colSql = colList.map(sqlIdent).join(', ');
  const stmts: string[] = [];
  for (const r of rows) {
    if (!r || typeof r !== 'object' || Array.isArray(r)) continue;
    const obj = r as Record<string, unknown>;
    const vals = colList.map((c) => sqlEscape(obj[c])).join(', ');
    stmts.push(`INSERT INTO ${table} (${colSql}) VALUES (${vals});`);
  }
  const sql = stmts.join('\n');
  return { sql, output: sql, row_count: stmts.length, column_count: colList.length, columns: colList };
}
function csvToSql(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'csv');
  const table = sqlIdent(asString(inputs.table, 'data'));
  const delim = asString(inputs.delimiter, ',');
  const rows = parseCsv(text, delim);
  if (rows.length < 2) throw new ValidationError('CSV must have a header row and at least one data row.');
  const headers = rows[0]!.map(sqlIdent);
  const colSql = headers.join(', ');
  const stmts: string[] = [];
  for (let i = 1; i < rows.length; i++) {
    // Normalize ragged rows to the header width — extra cells were previously
    // emitted verbatim (3 values for 2 columns → invalid INSERT), and short
    // rows under-filled. Truncate extras; pad missing cells with NULL.
    const r = rows[i]!;
    const vals = headers.map((_, j) => sqlEscape(j < r.length ? r[j] : null)).join(', ');
    stmts.push(`INSERT INTO ${table} (${colSql}) VALUES (${vals});`);
  }
  const sql = stmts.join('\n');
  return { sql, output: sql, row_count: stmts.length, columns: headers };
}
function sqlToJson(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'sql');
  // Header only — the VALUES payload is scanned with QUOTE-AWARE state below.
  // The old approach regex-matched `[\s\S]+?;` / `\(...+?\)`, so a `;` or `)`
  // INSIDE a quoted value (e.g. 'Hello; World') truncated the statement and the
  // row was silently dropped (row_count: 0, no error).
  const headerRe = /INSERT\s+INTO\s+[`"]?(\w+)[`"]?\s*\(([^)]+)\)\s*VALUES\s*/gi;
  const rows: Array<Record<string, unknown>> = [];
  let m: RegExpExecArray | null;
  const tables = new Set<string>();
  while ((m = headerRe.exec(text)) !== null) {
    const [, table, colsRaw] = m;
    tables.add(table!);
    const cols = colsRaw!.split(',').map((c) => c.trim().replace(/^[`"]|[`"]$/g, ''));
    // Scan tuples char-by-char, honouring single-quoted strings ('' escape).
    let i = headerRe.lastIndex;
    let inStr = false;
    let depth = 0;
    let tuple = '';
    for (; i < text.length; i++) {
      const c = text[i]!;
      if (inStr) {
        tuple += c;
        if (c === "'") {
          if (text[i + 1] === "'") { tuple += "'"; i++; } // '' escaped quote
          else inStr = false;
        }
        continue;
      }
      if (c === "'") { inStr = true; tuple += c; continue; }
      if (c === '(') { depth++; if (depth === 1) { tuple = ''; continue; } }
      if (c === ')') {
        depth--;
        if (depth === 0) {
          const vals = splitSqlValues(tuple);
          const obj: Record<string, unknown> = {};
          cols.forEach((col, j) => { obj[col] = parseSqlValue(vals[j] ?? null); });
          rows.push(obj);
          continue;
        }
      }
      if (c === ';' && depth === 0) break; // end of this INSERT statement
      if (depth >= 1) tuple += c;
    }
    headerRe.lastIndex = i;
  }
  const json = JSON.stringify(rows, null, 2);
  return { json, output: json, row_count: rows.length, tables: [...tables] };
}
function splitSqlValues(s: string): string[] {
  // Split on commas, respecting single-quoted strings + escaped quotes.
  const out: string[] = [];
  let cur = '';
  let inStr = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "'" && s[i - 1] !== '\\') {
      inStr = !inStr;
      cur += c;
    } else if (c === ',' && !inStr) {
      out.push(cur.trim());
      cur = '';
    } else cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
function parseSqlValue(v: string | null): unknown {
  if (v === null) return null;
  const trimmed = v.trim();
  if (trimmed.toUpperCase() === 'NULL') return null;
  if (/^[+-]?\d+$/.test(trimmed)) return Number(trimmed);
  if (/^[+-]?\d*\.\d+$/.test(trimmed)) return Number(trimmed);
  if (trimmed === 'TRUE' || trimmed === 'true') return true;
  if (trimmed === 'FALSE' || trimmed === 'false') return false;
  // Strip quotes
  if (trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1).replace(/''/g, "'");
  }
  return trimmed;
}
function sqlToCsv(inputs: RunInputs): RunOutputs {
  const jsonOut = sqlToJson(inputs) as { json: string; row_count: number };
  const rows = JSON.parse(jsonOut.json) as Array<Record<string, unknown>>;
  if (rows.length === 0) return { csv: '', output: '', row_count: 0 };
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  function csvEscape(v: unknown): string {
    if (v === null || v === undefined) return '';
    const s = String(v);
    if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  }
  const lines = [cols.join(','), ...rows.map((r) => cols.map((c) => csvEscape(r[c])).join(','))];
  const csv = lines.join('\n');
  return { csv, output: csv, row_count: rows.length };
}

// ──────────────────────────────────────────────────────────────────────
// csv_to_xml — wrap rows as <row><col1>val</col1>…</row>.
// ──────────────────────────────────────────────────────────────────────
function csvToXml(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'csv');
  const delim = asString(inputs.delimiter, ',');
  const rowTag = asString(inputs.row_tag, 'row');
  const rootTag = asString(inputs.root_tag, 'rows');
  const rows = parseCsv(text, delim);
  if (rows.length < 1) throw new ValidationError('CSV must have at least a header row.');
  const headers = rows[0]!.map((h) => h.replace(/[^a-zA-Z0-9_]/g, '_') || 'col');
  const inner = rows.slice(1).map((r) => {
    const cells = headers.map((h, i) => `  <${h}>${escapeHtml(r[i] ?? '')}</${h}>`).join('\n');
    return `<${rowTag}>\n${cells}\n</${rowTag}>`;
  }).join('\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<${rootTag}>\n${inner}\n</${rootTag}>`;
  return { xml, output: xml, row_count: rows.length - 1 };
}

// ──────────────────────────────────────────────────────────────────────
// xml_to_yaml — XML → JS object → YAML.
// ──────────────────────────────────────────────────────────────────────
function xmlToYaml(inputs: RunInputs): RunOutputs {
  const xml = requireString(inputs, 'xml');
  if (typeof DOMParser === 'undefined') throw new Error('xml_to_yaml requires a browser environment.');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const errEl = doc.querySelector('parsererror');
  if (errEl) throw new ValidationError(`XML parse error: ${errEl.textContent ?? 'unknown'}`);
  function elToObj(el: Element): unknown {
    // Capture attributes (mirrors htmlElToObj) — previously dropped entirely,
    // so <config env="production"> lost env in the YAML. Keyed as '@attr' to
    // avoid colliding with child-element names.
    const attrs: Record<string, string> = {};
    for (const a of Array.from(el.attributes)) attrs[`@${a.name}`] = a.value;
    const hasAttrs = Object.keys(attrs).length > 0;
    const children = Array.from(el.children);
    if (children.length === 0) {
      const text = el.textContent?.trim() ?? '';
      // Try to coerce
      let value: unknown = text;
      if (/^-?\d+$/.test(text)) value = Number(text);
      else if (text === 'true' || text === 'false') value = text === 'true';
      return hasAttrs ? { ...attrs, ...(text !== '' ? { '#text': value } : {}) } : value;
    }
    const obj: Record<string, unknown[]> = {};
    for (const ch of children) {
      const name = ch.tagName;
      (obj[name] ||= []).push(elToObj(ch));
    }
    // Collapse single-element arrays
    const collapsed: Record<string, unknown> = { ...attrs };
    for (const [k, arr] of Object.entries(obj)) {
      collapsed[k] = arr.length === 1 ? arr[0]! : arr;
    }
    return collapsed;
  }
  const obj = doc.documentElement ? { [doc.documentElement.tagName]: elToObj(doc.documentElement) } : {};
  // Serialize as YAML (small inline implementation)
  function yamlOf(v: unknown, indent = 0): string {
    const pad = '  '.repeat(indent);
    if (v === null || v === undefined) return 'null';
    if (typeof v === 'string') return JSON.stringify(v);
    if (typeof v === 'number' || typeof v === 'boolean') return String(v);
    if (Array.isArray(v)) {
      if (v.length === 0) return '[]';
      return v.map((x) => `\n${pad}- ${yamlOf(x, indent + 1).replace(/^\n/, '')}`).join('');
    }
    const entries = Object.entries(v as Record<string, unknown>);
    if (entries.length === 0) return '{}';
    return entries.map(([k, val]) => {
      const out = yamlOf(val, indent + 1);
      if (out.startsWith('\n')) return `\n${pad}${k}:${out}`;
      return `\n${pad}${k}: ${out}`;
    }).join('').replace(/^\n/, '');
  }
  const yaml = yamlOf(obj);
  return { yaml, output: yaml };
}

// ──────────────────────────────────────────────────────────────────────
// html_to_json — DOM tree as JSON.
// html_to_yaml — same but YAML.
// html_to_pug — heuristic conversion (tag.class#id > children).
// ──────────────────────────────────────────────────────────────────────
function htmlElToObj(el: Element): Record<string, unknown> {
  const obj: Record<string, unknown> = { tag: el.tagName.toLowerCase() };
  const attrs: Record<string, string> = {};
  for (const a of Array.from(el.attributes)) attrs[a.name] = a.value;
  if (Object.keys(attrs).length > 0) obj.attrs = attrs;
  const children: unknown[] = [];
  for (const node of Array.from(el.childNodes)) {
    if (node.nodeType === 1) children.push(htmlElToObj(node as Element));
    else if (node.nodeType === 3) {
      const t = node.textContent ?? '';
      if (t.trim()) children.push(t);
    }
  }
  if (children.length > 0) obj.children = children;
  return obj;
}
function htmlToJson(inputs: RunInputs): RunOutputs {
  const html = requireString(inputs, 'html');
  if (typeof DOMParser === 'undefined') throw new Error('html_to_json requires a browser environment.');
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const root = doc.body?.firstElementChild ?? doc.body ?? doc.documentElement;
  if (!root) throw new ValidationError('No HTML elements found.');
  const obj = htmlElToObj(root);
  const json = JSON.stringify(obj, null, 2);
  return { json, output: json };
}
function htmlToYaml(inputs: RunInputs): RunOutputs {
  const { output: jsonOutput } = htmlToJson(inputs) as { output: string };
  const obj = JSON.parse(jsonOutput);
  // Reuse yamlOf via xmlToYaml's helper inline
  function yamlOf(v: unknown, indent = 0): string {
    const pad = '  '.repeat(indent);
    if (v === null) return 'null';
    if (typeof v === 'string') return JSON.stringify(v);
    if (typeof v === 'number' || typeof v === 'boolean') return String(v);
    if (Array.isArray(v)) {
      if (v.length === 0) return '[]';
      return v.map((x) => `\n${pad}- ${yamlOf(x, indent + 1).replace(/^\n/, '')}`).join('');
    }
    const entries = Object.entries(v as Record<string, unknown>);
    if (entries.length === 0) return '{}';
    return entries.map(([k, val]) => {
      const o = yamlOf(val, indent + 1);
      if (o.startsWith('\n')) return `\n${pad}${k}:${o}`;
      return `\n${pad}${k}: ${o}`;
    }).join('').replace(/^\n/, '');
  }
  const yaml = yamlOf(obj);
  return { yaml, output: yaml };
}
function htmlToPug(inputs: RunInputs): RunOutputs {
  const html = requireString(inputs, 'html');
  if (typeof DOMParser === 'undefined') throw new Error('html_to_pug requires a browser environment.');
  const doc = new DOMParser().parseFromString(html, 'text/html');
  function renderEl(el: Element, depth: number): string {
    const pad = '  '.repeat(depth);
    const tag = el.tagName.toLowerCase();
    const classes = el.classList.length > 0 ? '.' + Array.from(el.classList).join('.') : '';
    const id = el.id ? `#${el.id}` : '';
    const otherAttrs = Array.from(el.attributes).filter((a) => a.name !== 'class' && a.name !== 'id');
    const attrStr = otherAttrs.length > 0 ? `(${otherAttrs.map((a) => `${a.name}="${a.value.replace(/"/g, '\\"')}"`).join(', ')})` : '';
    const head = `${pad}${tag === 'div' && (classes || id) ? '' : tag}${id}${classes}${attrStr}`;
    const children = Array.from(el.childNodes);
    const textOnly = children.length === 1 && children[0]!.nodeType === 3;
    if (textOnly) return `${head} ${children[0]!.textContent?.trim() ?? ''}\n`;
    if (children.length === 0) return `${head}\n`;
    const sub = children.map((n) => {
      if (n.nodeType === 1) return renderEl(n as Element, depth + 1);
      if (n.nodeType === 3) {
        const t = n.textContent?.trim();
        return t ? `${'  '.repeat(depth + 1)}| ${t}\n` : '';
      }
      return '';
    }).join('');
    return `${head}\n${sub}`;
  }
  const root = doc.body?.firstElementChild ?? doc.body ?? doc.documentElement;
  if (!root) throw new ValidationError('No HTML elements found.');
  const pug = renderEl(root, 0);
  return { pug, output: pug };
}

// ──────────────────────────────────────────────────────────────────────
// xlsx_to_html — re-use xlsx via xlsx_to_csv → csv_to_html_table.
// xlsx_to_json — xlsx_to_csv output → JSON.
// json_to_xlsx — JSON rows → SheetJS workbook.
// ──────────────────────────────────────────────────────────────────────
async function xlsxToHtml(inputs: RunInputs): Promise<RunOutputs> {
  const csvOut = (await xlsxToCsv(inputs)) as { csv?: string };
  const html = csvToHtmlTable({ csv: csvOut.csv ?? '' }) as { html?: string };
  return { html: html.html ?? '', output: html.html ?? '' };
}
async function xlsxToJson(inputs: RunInputs): Promise<RunOutputs> {
  const csvOut = (await xlsxToCsv(inputs)) as { csv?: string };
  const csv = csvOut.csv ?? '';
  const rows = parseCsv(csv, ',');
  if (rows.length < 1) return { json: '[]', output: '[]', row_count: 0 };
  const [headers, ...data] = rows;
  const objs = data.map((r) => {
    const o: Record<string, string> = {};
    headers!.forEach((h, i) => { o[h] = r[i] ?? ''; });
    return o;
  });
  const json = JSON.stringify(objs, null, 2);
  return { json, output: json, row_count: objs.length };
}
async function jsonToXlsx(inputs: RunInputs): Promise<RunOutputs> {
  const raw = requireString(inputs, 'json');
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch (e) { throw new ValidationError(`Invalid JSON: ${e instanceof Error ? e.message : String(e)}`); }
  const rows = Array.isArray(parsed) ? parsed : [parsed];
  if (rows.length === 0) throw new ValidationError('JSON must be a non-empty array of objects.');
  const XLSX = await import('xlsx');
  const ws = XLSX.utils.json_to_sheet(rows as Record<string, unknown>[]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  const arr = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  const bytes = new Uint8Array(arr);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
  const base64 = typeof btoa === 'function' ? btoa(bin) : Buffer.from(bytes).toString('base64');
  const dataUrl = `data:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;base64,${base64}`;
  return { data_url: dataUrl, output: dataUrl, row_count: rows.length, byte_size: bytes.length };
}

// ──────────────────────────────────────────────────────────────────────
// docx_to_html — mammoth.js (already a dep) converts .docx → HTML.
// ──────────────────────────────────────────────────────────────────────
async function docxToHtml(inputs: RunInputs): Promise<RunOutputs> {
  const docx = requireString(inputs, 'docx');
  const bytes = dataUrlToBytes(docx);
  const mammothMod = await import('mammoth');
  const mammoth = mammothMod.default;
  let result: { value: string; messages: Array<{ message: string; type: string }> };
  try {
    result = await mammoth.convertToHtml({
      arrayBuffer: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
    });
  } catch (e) {
    throw new Error(`Failed to read .docx: ${e instanceof Error ? e.message : String(e)}`);
  }
  const warnings = result.messages.filter((m) => m.type === 'warning').map((m) => m.message);
  return {
    html: result.value,
    output: result.value,
    byte_size: result.value.length,
    mammoth_warnings: warnings,
    warning_count: warnings.length,
  };
}

// Helper used by docxToHtml + docxToPdf — reads a data URL into bytes.
function dataUrlToBytes(dataUrl: string): Uint8Array {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) throw new Error('Invalid data URL.');
  const b64 = dataUrl.slice(commaIdx + 1);
  const bin = decodeBase64(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

// ──────────────────────────────────────────────────────────────────────
// image_batch_convert — convert N images (data URLs) to a target format
// in one pass via canvas. Output is an array of converted data URLs.
// ──────────────────────────────────────────────────────────────────────
async function imageBatchConvert(inputs: RunInputs): Promise<RunOutputs> {
  const imagesRaw = inputs.images;
  if (!Array.isArray(imagesRaw) || imagesRaw.length === 0) {
    throw new Error(`Input 'images' must be a non-empty array of data URLs.`);
  }
  const format = asString(inputs.format, 'png').toLowerCase();
  const quality = Math.max(0.1, Math.min(1, Number(inputs.quality ?? 0.92)));
  if (typeof document === 'undefined') throw new Error('image_batch_convert requires a browser.');
  const mime = ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' } as Record<string, string>)[format] ?? 'image/png';
  const ext = format === 'jpeg' ? 'jpg' : format;

  const results: Array<{ index: number; ok: boolean; data_url?: string; byte_size?: number; original_size?: number; reduction_pct?: number; error?: string }> = [];
  for (let i = 0; i < imagesRaw.length; i++) {
    const src = imagesRaw[i];
    if (typeof src !== 'string') { results.push({ index: i, ok: false, error: 'Not a data URL' }); continue; }
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      const loaded = new Promise<void>((res, rej) => {
        img.onload = () => res();
        img.onerror = () => rej(new Error('Image failed to load'));
      });
      img.src = src;
      await loaded;
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D unavailable');
      if (format === 'jpg' || format === 'jpeg') {
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.drawImage(img, 0, 0);
      const out = canvas.toDataURL(mime, quality);
      const origSize = Math.floor((src.length * 3) / 4);
      const newSize = Math.floor((out.length * 3) / 4);
      results.push({
        index: i, ok: true, data_url: out, byte_size: newSize, original_size: origSize,
        reduction_pct: origSize > 0 ? Math.round(((origSize - newSize) / origSize) * 1000) / 10 : 0,
      });
    } catch (e) {
      results.push({ index: i, ok: false, error: e instanceof Error ? e.message : String(e) });
    }
  }
  const okCount = results.filter((r) => r.ok).length;
  return {
    results, total: imagesRaw.length, success_count: okCount, failure_count: imagesRaw.length - okCount,
    target_format: ext,
  };
}

// ──────────────────────────────────────────────────────────────────────
// Dispatch.
// ──────────────────────────────────────────────────────────────────────

type ToolHandler = (inputs: RunInputs) => RunOutputs | Promise<RunOutputs>;

const HANDLERS: Record<string, ToolHandler> = {
  'file_conversion.env_to_json': envToJson,
  'file_conversion.csv_to_html_table': csvToHtmlTable,
  'file_conversion.json_to_html_table': jsonToHtmlTable,
  'file_conversion.tsv_converter': tsvConverter,
  'file_conversion.yaml_to_json': yamlToJson,
  'file_conversion.json_to_yaml': jsonToYaml,
  'file_conversion.toml_to_json': tomlToJson,
  'file_conversion.xlsx_to_csv': xlsxToCsv,
  'file_conversion.csv_to_xlsx': csvToXlsx,
  'file_conversion.ico_to_png': icoToPng,
  'file_conversion.png_to_ico': pngToIco,
  'file_conversion.json_to_markdown': jsonToMarkdown,
  'file_conversion.json_to_sql': jsonToSql,
  'file_conversion.csv_to_sql': csvToSql,
  'file_conversion.sql_to_json': sqlToJson,
  'file_conversion.sql_to_csv': sqlToCsv,
  'file_conversion.csv_to_xml': csvToXml,
  'file_conversion.xml_to_yaml': xmlToYaml,
  'file_conversion.html_to_json': htmlToJson,
  'file_conversion.html_to_yaml': htmlToYaml,
  'file_conversion.html_to_pug': htmlToPug,
  'file_conversion.xlsx_to_html': xlsxToHtml,
  'file_conversion.xlsx_to_json': xlsxToJson,
  'file_conversion.json_to_xlsx': jsonToXlsx,
  'file_conversion.docx_to_html': docxToHtml,
  'file_conversion.image_batch_convert': imageBatchConvert,
};

export const FILE_CONVERSION_RUNNER_TOOL_IDS: readonly string[] = Object.freeze(Object.keys(HANDLERS));

function utf8ByteLength(value: unknown): number {
  try { return new TextEncoder().encode(typeof value === 'string' ? value : JSON.stringify(value ?? null)).length; }
  catch { return 0; }
}
function makeRunId(): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  if (g.crypto?.randomUUID) return g.crypto.randomUUID();
  return `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

const RUNNER_KEY = 'file-conversion-runner';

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
      errorMessage: `file-conversion-runner does not handle tool '${toolId}'`,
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

export const fileConversionRunner: RunnerModule = {
  key: RUNNER_KEY,
  categories: Object.freeze(['file_conversion']),
  run,
};

export default fileConversionRunner;
