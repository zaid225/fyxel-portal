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

import { telemetry } from '@/lib/telemetry';
import type {
  RunFailure, RunOptions, RunResult, RunSuccess, RunnerModule, RunInputs, RunOutputs,
} from './types';

class ValidationError extends Error {
  constructor(message: string) { super(message); this.name = 'ValidationError'; }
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
  const rows = parseCsv(tsv, '\t');
  if (rows.length === 0) throw new ValidationError(`TSV must contain at least one row`);
  if (target === 'csv') {
    const out = rows.map((row) => row.map((cell) => {
      // Quote when needed.
      if (cell.includes(',') || cell.includes('"') || cell.includes('\n')) {
        return `"${cell.replace(/"/g, '""')}"`;
      }
      return cell;
    }).join(',')).join('\n');
    return { csv: out, row_count: rows.length, column_count: rows[0]!.length };
  }
  if (target === 'json') {
    const hasHeader = asBool(inputs.has_header, true);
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
    return { json: JSON.stringify(data, null, 2), row_count: data.length, column_count: header.length };
  }
  throw new ValidationError(`Unknown target '${target}'. Use 'csv' or 'json'.`);
}

// ──────────────────────────────────────────────────────────────────────
// Dispatch.
// ──────────────────────────────────────────────────────────────────────

type ToolHandler = (inputs: RunInputs) => RunOutputs;

const HANDLERS: Record<string, ToolHandler> = {
  'file_conversion.env_to_json': envToJson,
  'file_conversion.csv_to_html_table': csvToHtmlTable,
  'file_conversion.json_to_html_table': jsonToHtmlTable,
  'file_conversion.tsv_converter': tsvConverter,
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
    const outputs = handler(opts.inputs);
    const durationMs = performance.now() - start;
    const outputByteSize = utf8ByteLength(outputs);
    const result: RunSuccess = { ok: true, outputs, durationMs, outputByteSize };
    telemetry.toolRunCompleted({ runId, toolId, toolSlug, userId, isAnonymous, durationMs, outputByteSize, outputStorageStrategy: 'inline' });
    return result;
  } catch (err) {
    const durationMs = performance.now() - start;
    const errorCode = err instanceof ValidationError ? 'VALIDATION_FAILED' : 'HANDLER_THREW';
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
