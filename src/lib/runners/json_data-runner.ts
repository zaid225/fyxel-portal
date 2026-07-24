// JSON / data category runner (RUNNER-json_data-runner — phase-5-tool-runners).
//
// Responsibilities
// ────────────────────────────────────────────────────────────────────────
// Implements the 30 json_data-category tools listed in
// `planning/TOOLS_INVENTORY.json#tools[?category_id=='json_data']`. Every
// tool dispatches to a pure-JS handler in this module — no network calls;
// no external library imports beyond what the runtime already provides
// (`JSON`, `TextEncoder`, `Intl.Collator`).
//
// The handlers that DO need a third-party parser (YAML, XML, TOML,
// JSONPath, JSON-Schema validate) are intentionally library-gated and
// return `{ ok: false, errorCode: 'NOT_IMPLEMENTED', errorMessage: ... }`
// naming the specific library so the follow-up TOOL-* iteration can grep
// the sentinel + wire the dep. See the "Library-gated tools" block below.
//
// Library-gated tools (10 of 30; 2 wired so far)
// ────────────────────────────────────────────────────────────────────────
//   - `json_data.json_to_yaml`              — WIRED (`js-yaml`, TOOL-json_to_yaml)
//   - `json_data.yaml_to_json`              — WIRED (`js-yaml`, TOOL-yaml_to_json)
//   - `json_data.json_to_xml`               — needs `fast-xml-parser`
//   - `json_data.xml_to_json`               — needs `fast-xml-parser`
//   - `json_data.xml_format`                — needs `fast-xml-parser`
//   - `json_data.xml_to_csv`                — needs `fast-xml-parser`
//   - `json_data.toml_to_json`              — needs `smol-toml`
//   - `json_data.json_to_toml`              — needs `smol-toml`
//   - `json_data.jsonpath_tester`           — needs `jsonpath-plus`
//   - `json_data.json_schema_validate`      — needs `ajv`
//
// Every other tool (20 of 30) ships a working implementation in this
// iteration so the thin TOOL-* UI tasks can wire the runner contract
// directly. The library-gated handlers throw a `NotImplementedError`
// inside the runner's try/catch so dispatch still emits the proper
// telemetry pair (started → failed).
//
// Why all 30 in one file
// ────────────────────────────────────────────────────────────────────────
// Splitting per-tool would multiply the lazy-load boundary surface and
// force every tool page to import a per-tool ESM chunk by name. Keeping
// them in one ~900-line file lets the runner be a single Vite chunk that
// the dispatcher imports once; the handlers themselves are small (the
// median tool is <30 LoC of pure logic). Mirrors the `text-runner`
// precedent.
//
// CSV / RFC 4180 note
// ────────────────────────────────────────────────────────────────────────
// We implement a small RFC 4180-compliant CSV parser/serializer inline
// (`parseCsv` / `serializeCsv`) rather than pulling in `papaparse`.
// Reasoning: the inventory's six CSV-touching tools (json_to_csv,
// csv_to_json, csv_format, csv_validate, tsv_to_csv, tsv_to_json,
// xml_to_csv) need only field/record splitting + quoting — papaparse's
// streaming + worker features are overkill for the client surface. The
// future TOOL-csv-* iterations can swap the parser per-tool if they need
// streaming (large CSV → server runner anyway per PRD-08 file-size cap).
//
// Telemetry contract
// ────────────────────────────────────────────────────────────────────────
// `run()` always emits ONE pair of events: `tool.run.started` at entry
// and either `tool.run.completed` or `tool.run.failed` at exit. Never
// emits both terminal events. Handler exceptions are caught and surface
// as `tool.run.failed` with `errorCode='HANDLER_THREW'` so the dashboard
// never sees a started-without-terminal orphan. Mirrors `text-runner`.

import yaml from 'js-yaml';
import { XMLParser, XMLBuilder, XMLValidator } from 'fast-xml-parser';
import * as smolToml from 'smol-toml';
import { JSONPath } from 'jsonpath-plus';
import Ajv from 'ajv';

import { telemetry } from '@/lib/telemetry';
import type {
  RunFailure,
  RunInputs,
  RunOptions,
  RunOutputs,
  RunResult,
  RunSuccess,
  RunnerModule,
} from './types';

// ────────────────────────────────────────────────────────────────────────
// Error classes — caught + mapped to errorCode in `run()`.
// ────────────────────────────────────────────────────────────────────────

class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

class NotImplementedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NotImplementedError';
  }
}

// ────────────────────────────────────────────────────────────────────────
// Boundary helpers — narrow `RunInputs` keys to typed values.
// ────────────────────────────────────────────────────────────────────────

function asString(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

function asBool(v: unknown, fallback = false): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string') return v === 'true' || v === '1' || v === 'on';
  return fallback;
}

function requireString(inputs: RunInputs, key: string): string {
  const v = inputs[key];
  if (typeof v !== 'string') {
    throw new ValidationError(`Required input '${key}' must be a string`);
  }
  return v;
}

function parseJsonOrThrow(text: string, key = 'json'): unknown {
  if (text.trim() === '') throw new ValidationError(`'${key}' must not be empty`);
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new ValidationError(`Invalid JSON in '${key}': ${(err as Error).message}`);
  }
}

// ────────────────────────────────────────────────────────────────────────
// CSV parser / serializer (RFC 4180 — minimal subset, no streaming).
// ────────────────────────────────────────────────────────────────────────

interface CsvParseOptions {
  delimiter?: string;
}

function parseCsv(text: string, opts: CsvParseOptions = {}): string[][] {
  const delimiter = opts.delimiter ?? ',';
  if (delimiter.length !== 1) {
    throw new ValidationError("CSV delimiter must be a single character");
  }
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let i = 0;
  const n = text.length;
  while (i < n) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      field += ch;
      i++;
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      i++;
      continue;
    }
    if (ch === delimiter) {
      row.push(field);
      field = '';
      i++;
      continue;
    }
    if (ch === '\n' || ch === '\r') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      if (ch === '\r' && text[i + 1] === '\n') i += 2;
      else i++;
      continue;
    }
    field += ch;
    i++;
  }
  // Flush the final field/row, but skip an empty trailing row that comes
  // from a file that ends in a newline.
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function serializeCsv(rows: (string | number | boolean | null | undefined)[][], delimiter = ','): string {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          const s = cell == null ? '' : String(cell);
          if (s.includes('"') || s.includes(delimiter) || s.includes('\n') || s.includes('\r')) {
            return `"${s.replace(/"/g, '""')}"`;
          }
          return s;
        })
        .join(delimiter),
    )
    .join('\n');
}

// ────────────────────────────────────────────────────────────────────────
// JSON.parse error-location helper.
// JSON.parse throws "Unexpected token X in JSON at position N" — extract
// `N` and walk the original text to compute (line, col). Browsers + V8
// don't expose a stable location API.
// ────────────────────────────────────────────────────────────────────────

function locateJsonError(text: string, err: unknown): { line: number; column: number; position: number } | null {
  const msg = err instanceof Error ? err.message : '';
  const match = /at position (\d+)/.exec(msg);
  if (!match) return null;
  const pos = Number.parseInt(match[1]!, 10);
  if (!Number.isFinite(pos)) return null;
  let line = 1;
  let col = 1;
  for (let i = 0; i < pos && i < text.length; i++) {
    if (text[i] === '\n') {
      line++;
      col = 1;
    } else {
      col++;
    }
  }
  return { line, column: col, position: pos };
}

// ────────────────────────────────────────────────────────────────────────
// Per-tool handlers (grouped by sub-topic).
// Each returns `RunOutputs` synchronously and throws `ValidationError`
// for boundary failures. NOT_IMPLEMENTED handlers throw NotImplementedError.
// ────────────────────────────────────────────────────────────────────────

// ─── Core JSON ────────────────────────────────────────────────────────

// json_data.json_format
function jsonFormat(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'json');
  const indent = asString(inputs.indent, '2');
  const parsed = parseJsonOrThrow(text);
  const indentArg: string | number = indent === 'tab' ? '\t' : Number.parseInt(indent, 10) || 2;
  const formatted = JSON.stringify(parsed, null, indentArg);
  return { text: formatted, valid: true };
}

// json_data.json_validate
function jsonValidate(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'json');
  if (text.trim() === '') {
    return { valid: false, error: 'Empty input', location: null };
  }
  try {
    JSON.parse(text);
    return { valid: true, error: null, location: null };
  } catch (err) {
    const location = locateJsonError(text, err);
    return {
      valid: false,
      error: (err as Error).message,
      location,
    };
  }
}

// json_data.json_minify
function jsonMinify(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'json');
  const parsed = parseJsonOrThrow(text);
  return { text: JSON.stringify(parsed) };
}

// json_data.json_sort
function jsonSort(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'json');
  const parsed = parseJsonOrThrow(text);
  const sorted = sortKeysDeep(parsed);
  return { text: JSON.stringify(sorted, null, 2) };
}

function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeysDeep);
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj).sort();
    const out: Record<string, unknown> = {};
    for (const k of keys) out[k] = sortKeysDeep(obj[k]);
    return out;
  }
  return value;
}

// json_data.json_flatten
function jsonFlatten(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'json');
  const parsed = parseJsonOrThrow(text);
  const out: Record<string, unknown> = {};
  flatten(parsed, '', out);
  return { flat: out, text: JSON.stringify(out, null, 2) };
}

function flatten(value: unknown, prefix: string, out: Record<string, unknown>): void {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj);
    if (keys.length === 0) {
      out[prefix || '$'] = {};
      return;
    }
    for (const k of keys) {
      const nextKey = prefix ? `${prefix}.${k}` : k;
      flatten(obj[k], nextKey, out);
    }
    return;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) {
      out[prefix || '$'] = [];
      return;
    }
    value.forEach((v, i) => flatten(v, `${prefix}[${i}]`, out));
    return;
  }
  out[prefix || '$'] = value;
}

// json_data.json_tree_view — return a tree node structure for the UI to render.
interface TreeNode {
  key: string;
  type: 'object' | 'array' | 'string' | 'number' | 'boolean' | 'null';
  path: string;
  value?: unknown;
  children?: TreeNode[];
  childCount?: number;
}

function jsonTreeView(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'json');
  const parsed = parseJsonOrThrow(text);
  return { tree: toTree('$', parsed, '$') };
}

function toTree(key: string, value: unknown, path: string): TreeNode {
  if (value === null) return { key, type: 'null', path, value: null };
  if (Array.isArray(value)) {
    return {
      key,
      type: 'array',
      path,
      childCount: value.length,
      children: value.map((v, i) => toTree(`[${i}]`, v, `${path}[${i}]`)),
    };
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj);
    return {
      key,
      type: 'object',
      path,
      childCount: keys.length,
      children: keys.map((k) => toTree(k, obj[k], `${path}.${k}`)),
    };
  }
  if (typeof value === 'string') return { key, type: 'string', path, value };
  if (typeof value === 'number') return { key, type: 'number', path, value };
  if (typeof value === 'boolean') return { key, type: 'boolean', path, value };
  return { key, type: 'string', path, value: String(value) };
}

// json_data.json_stringify — escape OR unescape a JSON string literal.
function jsonStringify(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const mode = asString(inputs.mode, 'stringify');
  if (mode === 'parse' || mode === 'unstringify') {
    // Best-effort: try parsing as JSON string; if that fails try treating
    // input as the contents of a JS string literal.
    try {
      const parsed = JSON.parse(text);
      if (typeof parsed !== 'string') {
        throw new ValidationError('Input is not a JSON string literal');
      }
      return { text: parsed };
    } catch (err) {
      throw new ValidationError(`Cannot parse as JSON string: ${(err as Error).message}`);
    }
  }
  return { text: JSON.stringify(text) };
}

// json_data.json_diff — structural diff between two JSON documents.
type JsonDiffOp =
  | { op: 'add'; path: string; value: unknown }
  | { op: 'remove'; path: string; before: unknown }
  | { op: 'replace'; path: string; before: unknown; after: unknown };

function jsonDiff(inputs: RunInputs): RunOutputs {
  const a = parseJsonOrThrow(requireString(inputs, 'json_a'), 'json_a');
  const b = parseJsonOrThrow(requireString(inputs, 'json_b'), 'json_b');
  const ops: JsonDiffOp[] = [];
  diffValues('$', a, b, ops);
  return {
    diff: ops,
    additions: ops.filter((o) => o.op === 'add').length,
    deletions: ops.filter((o) => o.op === 'remove').length,
    changes: ops.filter((o) => o.op === 'replace').length,
    identical: ops.length === 0,
  };
}

function diffValues(path: string, a: unknown, b: unknown, out: JsonDiffOp[]): void {
  if (deepEqual(a, b)) return;
  const aIsObj = a !== null && typeof a === 'object' && !Array.isArray(a);
  const bIsObj = b !== null && typeof b === 'object' && !Array.isArray(b);
  const aIsArr = Array.isArray(a);
  const bIsArr = Array.isArray(b);
  if (aIsObj && bIsObj) {
    const aRec = a as Record<string, unknown>;
    const bRec = b as Record<string, unknown>;
    const keys = new Set([...Object.keys(aRec), ...Object.keys(bRec)]);
    for (const k of keys) {
      const childPath = `${path}.${k}`;
      if (!(k in aRec)) out.push({ op: 'add', path: childPath, value: bRec[k] });
      else if (!(k in bRec)) out.push({ op: 'remove', path: childPath, before: aRec[k] });
      else diffValues(childPath, aRec[k], bRec[k], out);
    }
    return;
  }
  if (aIsArr && bIsArr) {
    const aArr = a as unknown[];
    const bArr = b as unknown[];
    const max = Math.max(aArr.length, bArr.length);
    for (let i = 0; i < max; i++) {
      const childPath = `${path}[${i}]`;
      if (i >= aArr.length) out.push({ op: 'add', path: childPath, value: bArr[i] });
      else if (i >= bArr.length) out.push({ op: 'remove', path: childPath, before: aArr[i] });
      else diffValues(childPath, aArr[i], bArr[i], out);
    }
    return;
  }
  out.push({ op: 'replace', path, before: a, after: b });
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null) return a === b;
  if (typeof a !== typeof b) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    return a.every((v, i) => deepEqual(v, b[i]));
  }
  if (typeof a === 'object' && typeof b === 'object') {
    const aRec = a as Record<string, unknown>;
    const bRec = b as Record<string, unknown>;
    const aKeys = Object.keys(aRec);
    const bKeys = Object.keys(bRec);
    if (aKeys.length !== bKeys.length) return false;
    return aKeys.every((k) => k in bRec && deepEqual(aRec[k], bRec[k]));
  }
  return false;
}

// ─── CSV / TSV ────────────────────────────────────────────────────────

// json_data.json_to_csv
function jsonToCsv(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'json');
  const parsed = parseJsonOrThrow(text);
  if (!Array.isArray(parsed)) {
    throw new ValidationError('JSON-to-CSV requires a top-level array of objects');
  }
  if (parsed.length === 0) return { text: '' };
  const columns = collectColumns(parsed);
  // Array of primitives/arrays (no object keys): collectColumns is empty, which
  // used to yield blank rows and a silent "success". Emit a single `value`
  // column so e.g. ["a","b","c"] → value\na\nb\nc instead of empty lines.
  if (columns.length === 0) {
    const primRows: (string | number | boolean | null)[][] = [
      ['value'],
      ...parsed.map((v) => [primitiveOrJson(v)]),
    ];
    return { text: serializeCsv(primRows), columns: ['value'], row_count: parsed.length };
  }
  const rows: (string | number | boolean | null)[][] = [columns];
  for (const item of parsed) {
    const obj = item && typeof item === 'object' && !Array.isArray(item) ? (item as Record<string, unknown>) : {};
    rows.push(columns.map((c) => primitiveOrJson(obj[c])));
  }
  return { text: serializeCsv(rows), columns, row_count: parsed.length };
}

function collectColumns(arr: unknown[]): string[] {
  const seen = new Set<string>();
  const cols: string[] = [];
  for (const item of arr) {
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      for (const k of Object.keys(item as Record<string, unknown>)) {
        if (!seen.has(k)) {
          seen.add(k);
          cols.push(k);
        }
      }
    }
  }
  return cols;
}

// Disambiguate duplicate CSV/TSV header names so no column is silently dropped
// when mapping rows to objects (a,a,b → a, a_2, b instead of the 2nd 'a' clobbering
// the 1st). Empty header names get a positional fallback.
function dedupeHeaders(headers: string[]): string[] {
  const seen = new Map<string, number>();
  return headers.map((h, i) => {
    const name = h === '' ? `column_${i + 1}` : h;
    const n = seen.get(name) ?? 0;
    seen.set(name, n + 1);
    return n === 0 ? name : `${name}_${n + 1}`;
  });
}

function primitiveOrJson(v: unknown): string | number | boolean | null {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return v;
  return JSON.stringify(v);
}

// json_data.csv_to_json
function csvToJson(inputs: RunInputs): RunOutputs {
  const csv = requireString(inputs, 'csv');
  const delimRaw = asString(inputs.delimiter, ',');
  const delimiter = delimRaw === '\\t' ? '\t' : delimRaw;
  const hasHeader = asBool(inputs.has_header, true);
  const rows = parseCsv(csv, { delimiter });
  if (rows.length === 0) return { json: [], row_count: 0 };
  if (hasHeader) {
    const headers = dedupeHeaders(rows[0]!);
    const data: Record<string, string>[] = [];
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i]!;
      const obj: Record<string, string> = {};
      for (let j = 0; j < headers.length; j++) obj[headers[j]!] = r[j] ?? '';
      data.push(obj);
    }
    return { json: data, text: JSON.stringify(data, null, 2), row_count: data.length, columns: headers };
  }
  return { json: rows, text: JSON.stringify(rows, null, 2), row_count: rows.length, columns: null };
}

// json_data.tsv_to_json
function tsvToJson(inputs: RunInputs): RunOutputs {
  const tsv = requireString(inputs, 'tsv');
  const hasHeader = asBool(inputs.has_header, true);
  const rows = parseCsv(tsv, { delimiter: '\t' });
  if (rows.length === 0) return { json: [], row_count: 0 };
  if (hasHeader) {
    const headers = dedupeHeaders(rows[0]!);
    const data: Record<string, string>[] = [];
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i]!;
      const obj: Record<string, string> = {};
      for (let j = 0; j < headers.length; j++) obj[headers[j]!] = r[j] ?? '';
      data.push(obj);
    }
    return { json: data, text: JSON.stringify(data, null, 2), row_count: data.length };
  }
  return { json: rows, text: JSON.stringify(rows, null, 2), row_count: rows.length };
}

// json_data.tsv_to_csv
function tsvToCsv(inputs: RunInputs): RunOutputs {
  const tsv = requireString(inputs, 'tsv');
  const rows = parseCsv(tsv, { delimiter: '\t' });
  return { text: serializeCsv(rows, ','), row_count: rows.length };
}

// json_data.csv_format — pretty-print + align columns.
function csvFormat(inputs: RunInputs): RunOutputs {
  const csv = requireString(inputs, 'csv');
  const delimRaw = asString(inputs.delimiter, ',');
  const delimiter = delimRaw === '\\t' ? '\t' : delimRaw;
  const rows = parseCsv(csv, { delimiter });
  if (rows.length === 0) return { text: '' };
  const escapeCell = (cell: string | undefined): string => {
    const s = cell ?? '';
    const needsQuote = s.includes('"') || s.includes(delimiter) || s.includes('\n');
    return needsQuote ? `"${s.replace(/"/g, '""')}"` : s;
  };
  // Compute column widths from the ESCAPED cell text (what actually gets
  // rendered) — computing from the raw length misaligned any cell that needed
  // quoting/escaping (the escaped form is longer).
  const widths: number[] = [];
  for (const r of rows) {
    for (let i = 0; i < r.length; i++) {
      const w = escapeCell(r[i]).length;
      if (widths[i] === undefined || w > widths[i]!) widths[i] = w;
    }
  }
  const aligned = rows
    .map((r) => r.map((cell, i) => escapeCell(cell).padEnd(widths[i] ?? 0, ' ')).join(`${delimiter} `))
    .join('\n');
  return { text: aligned, columns: rows[0]?.length ?? 0, rows: rows.length };
}

// json_data.csv_validate — RFC 4180 column-count consistency.
function csvValidate(inputs: RunInputs): RunOutputs {
  const csv = requireString(inputs, 'csv');
  const delimRaw = asString(inputs.delimiter, ',');
  const delimiter = delimRaw === '\\t' ? '\t' : delimRaw;
  try {
    const rows = parseCsv(csv, { delimiter });
    if (rows.length === 0) return { valid: true, errors: [], row_count: 0, column_count: 0 };
    const expected = rows[0]!.length;
    const errors: { line: number; message: string }[] = [];
    rows.forEach((r, idx) => {
      if (r.length !== expected) {
        errors.push({
          line: idx + 1,
          message: `Expected ${expected} columns but found ${r.length}`,
        });
      }
    });
    return {
      valid: errors.length === 0,
      errors,
      row_count: rows.length,
      column_count: expected,
    };
  } catch (err) {
    return {
      valid: false,
      errors: [{ line: 0, message: (err as Error).message }],
      row_count: 0,
      column_count: 0,
    };
  }
}

// ─── JSON repair / analysis ───────────────────────────────────────────

// json_data.json_repair — best-effort heuristic fixer (no LLM).
function jsonRepair(inputs: RunInputs): RunOutputs {
  const broken = requireString(inputs, 'broken_json');
  const strict = asBool(inputs.strict, false);
  const repaired = repairJsonText(broken);
  try {
    const parsed = JSON.parse(repaired);
    return {
      text: JSON.stringify(parsed, null, 2),
      repaired: true,
      original: broken,
    };
  } catch (err) {
    if (strict) {
      throw new ValidationError(`Could not repair JSON: ${(err as Error).message}`);
    }
    return {
      text: repaired,
      repaired: false,
      error: (err as Error).message,
      original: broken,
    };
  }
}

function repairJsonText(text: string): string {
  let out = text;
  // Strip block + line comments (JSONC-ish).
  out = stripJsonComments(out);
  // Replace Python-style booleans/None.
  out = out.replace(/\bTrue\b/g, 'true').replace(/\bFalse\b/g, 'false').replace(/\bNone\b/g, 'null');
  // Replace single-quoted string literals with double-quoted (naive — only
  // when not inside an already-quoted double string).
  out = convertSingleQuoteStrings(out);
  // Quote unquoted object keys: `{ foo: 1 }` → `{ "foo": 1 }`.
  out = out.replace(/([{,]\s*)([A-Za-z_$][A-Za-z0-9_$]*)\s*:/g, '$1"$2":');
  // Strip trailing commas before `]` or `}`.
  out = out.replace(/,\s*([}\]])/g, '$1');
  return out;
}

function stripJsonComments(text: string): string {
  let out = '';
  let i = 0;
  const n = text.length;
  let inString = false;
  let stringChar: string | null = null;
  while (i < n) {
    const ch = text[i]!;
    const next = text[i + 1];
    if (inString) {
      out += ch;
      if (ch === '\\') {
        if (next !== undefined) {
          out += next;
          i += 2;
          continue;
        }
      }
      if (ch === stringChar) {
        inString = false;
        stringChar = null;
      }
      i++;
      continue;
    }
    if (ch === '"' || ch === "'") {
      inString = true;
      stringChar = ch;
      out += ch;
      i++;
      continue;
    }
    if (ch === '/' && next === '/') {
      while (i < n && text[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < n && !(text[i] === '*' && text[i + 1] === '/')) i++;
      i += 2;
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

function convertSingleQuoteStrings(text: string): string {
  // Walk character-by-character; only replace single quotes that look like
  // string delimiters (preceded by `:`, `[`, `,`, `{`, or whitespace; or at
  // start of input). Keep apostrophes inside double-quoted strings intact.
  let out = '';
  let i = 0;
  const n = text.length;
  let inDouble = false;
  while (i < n) {
    const ch = text[i]!;
    if (inDouble) {
      out += ch;
      if (ch === '\\' && i + 1 < n) {
        out += text[i + 1];
        i += 2;
        continue;
      }
      if (ch === '"') inDouble = false;
      i++;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      out += ch;
      i++;
      continue;
    }
    if (ch === "'") {
      // Find matching unescaped single quote.
      let j = i + 1;
      let inner = '';
      while (j < n && text[j] !== "'") {
        if (text[j] === '\\' && j + 1 < n) {
          inner += text[j];
          inner += text[j + 1];
          j += 2;
          continue;
        }
        inner += text[j];
        j++;
      }
      // Re-escape double quotes inside the captured string + unescape single quotes.
      const reEscaped = inner.replace(/\\'/g, "'").replace(/"/g, '\\"');
      out += `"${reEscaped}"`;
      i = j + 1;
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

// json_data.jsonc_to_json
function jsoncToJson(inputs: RunInputs): RunOutputs {
  const jsonc = requireString(inputs, 'jsonc');
  const stripped = stripJsonComments(jsonc).replace(/,\s*([}\]])/g, '$1');
  try {
    const parsed = JSON.parse(stripped);
    return { text: JSON.stringify(parsed, null, 2) };
  } catch (err) {
    throw new ValidationError(`Stripped JSONC is still invalid JSON: ${(err as Error).message}`);
  }
}

// json_data.json_size_analyzer
function jsonSizeAnalyzer(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'json');
  const parsed = parseJsonOrThrow(text);
  const stats = {
    total_bytes: new TextEncoder().encode(text).length,
    minified_bytes: new TextEncoder().encode(JSON.stringify(parsed)).length,
    depth: 0,
    total_keys: 0,
    total_values: 0,
    array_count: 0,
    object_count: 0,
    string_count: 0,
    number_count: 0,
    boolean_count: 0,
    null_count: 0,
    largest_keys: [] as { path: string; bytes: number }[],
  };
  const sizes: { path: string; bytes: number }[] = [];
  walkSize(parsed, '$', 0, stats, sizes);
  sizes.sort((a, b) => b.bytes - a.bytes);
  stats.largest_keys = sizes.slice(0, 10);
  return { stats };
}

interface SizeStats {
  depth: number;
  total_keys: number;
  total_values: number;
  array_count: number;
  object_count: number;
  string_count: number;
  number_count: number;
  boolean_count: number;
  null_count: number;
}

function walkSize(value: unknown, path: string, depth: number, stats: SizeStats, sizes: { path: string; bytes: number }[]): void {
  if (depth > stats.depth) stats.depth = depth;
  stats.total_values++;
  if (value === null) {
    stats.null_count++;
    return;
  }
  if (Array.isArray(value)) {
    stats.array_count++;
    value.forEach((v, i) => walkSize(v, `${path}[${i}]`, depth + 1, stats, sizes));
    return;
  }
  if (typeof value === 'object') {
    stats.object_count++;
    for (const k of Object.keys(value as Record<string, unknown>)) {
      stats.total_keys++;
      const v = (value as Record<string, unknown>)[k];
      const bytes = new TextEncoder().encode(JSON.stringify(v ?? null)).length;
      sizes.push({ path: `${path}.${k}`, bytes });
      walkSize(v, `${path}.${k}`, depth + 1, stats, sizes);
    }
    return;
  }
  if (typeof value === 'string') stats.string_count++;
  else if (typeof value === 'number') stats.number_count++;
  else if (typeof value === 'boolean') stats.boolean_count++;
}

// json_data.json_search
function jsonSearch(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'json');
  const query = requireString(inputs, 'query');
  if (query === '') throw new ValidationError("'query' must not be empty");
  const searchIn = asString(inputs.search_in, 'both');
  const caseSensitive = asBool(inputs.case_sensitive, false);
  const useRegex = asBool(inputs.regex, false);
  const parsed = parseJsonOrThrow(text);
  let matcher: (s: string) => boolean;
  if (useRegex) {
    let re: RegExp;
    try {
      re = new RegExp(query, caseSensitive ? '' : 'i');
    } catch (err) {
      throw new ValidationError(`Invalid regex: ${(err as Error).message}`);
    }
    matcher = (s) => re.test(s);
  } else {
    const q = caseSensitive ? query : query.toLocaleLowerCase();
    matcher = (s) => (caseSensitive ? s : s.toLocaleLowerCase()).includes(q);
  }
  const matches: { path: string; key?: string; value?: unknown; matched: 'key' | 'value' }[] = [];
  walkSearch(parsed, '$', matcher, searchIn, matches);
  return { matches, count: matches.length };
}

function walkSearch(
  value: unknown,
  path: string,
  matcher: (s: string) => boolean,
  searchIn: string,
  out: { path: string; key?: string; value?: unknown; matched: 'key' | 'value' }[],
): void {
  if (value === null) {
    if ((searchIn === 'values' || searchIn === 'both') && matcher('null')) {
      out.push({ path, value: null, matched: 'value' });
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((v, i) => walkSearch(v, `${path}[${i}]`, matcher, searchIn, out));
    return;
  }
  if (typeof value === 'object') {
    for (const k of Object.keys(value as Record<string, unknown>)) {
      if ((searchIn === 'keys' || searchIn === 'both') && matcher(k)) {
        out.push({ path: `${path}.${k}`, key: k, matched: 'key' });
      }
      walkSearch((value as Record<string, unknown>)[k], `${path}.${k}`, matcher, searchIn, out);
    }
    return;
  }
  if (searchIn === 'values' || searchIn === 'both') {
    const str = String(value);
    if (matcher(str)) out.push({ path, value, matched: 'value' });
  }
}

// json_data.json_schema_generator
function jsonSchemaGenerator(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'json');
  const schemaVersion = asString(inputs.schema_version, 'draft-07');
  const inferRequired = asBool(inputs.infer_required, true);
  const inferEnums = asBool(inputs.infer_enums, false);
  const parsed = parseJsonOrThrow(text);
  const dialect: Record<string, string> = {
    'draft-07': 'http://json-schema.org/draft-07/schema#',
    '2019-09': 'https://json-schema.org/draft/2019-09/schema',
    '2020-12': 'https://json-schema.org/draft/2020-12/schema',
  };
  const schema: Record<string, unknown> = {
    $schema: dialect[schemaVersion] ?? dialect['draft-07'],
    ...inferSchema(parsed, inferRequired, inferEnums),
  };
  return { schema, text: JSON.stringify(schema, null, 2) };
}

function inferSchema(value: unknown, inferRequired: boolean, inferEnums: boolean): Record<string, unknown> {
  if (value === null) return { type: 'null' };
  if (Array.isArray(value)) {
    if (value.length === 0) return { type: 'array' };
    // Merge all item schemas — naive: use the first item's schema as the
    // representative items shape.
    const items = inferSchema(value[0], inferRequired, inferEnums);
    return { type: 'array', items };
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const properties: Record<string, unknown> = {};
    const required: string[] = [];
    for (const k of Object.keys(obj)) {
      properties[k] = inferSchema(obj[k], inferRequired, inferEnums);
      if (inferRequired) required.push(k);
    }
    const out: Record<string, unknown> = { type: 'object', properties };
    if (required.length > 0) out.required = required;
    return out;
  }
  if (typeof value === 'string') {
    const out: Record<string, unknown> = { type: 'string' };
    if (inferEnums) out.enum = [value];
    return out;
  }
  if (typeof value === 'number') return { type: Number.isInteger(value) ? 'integer' : 'number' };
  if (typeof value === 'boolean') return { type: 'boolean' };
  return {};
}

// json_data.json_table_viewer
function jsonTableViewer(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'json');
  const parsed = parseJsonOrThrow(text);
  if (!Array.isArray(parsed)) {
    throw new ValidationError('Table viewer requires a top-level array');
  }
  if (parsed.length === 0) return { rows: [], columns: [], row_count: 0 };
  const columns = collectColumns(parsed);
  const rows = parsed.map((item) => {
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      const obj = item as Record<string, unknown>;
      const row: Record<string, unknown> = {};
      for (const c of columns) row[c] = obj[c] ?? null;
      return row;
    }
    return { value: item };
  });
  return { rows, columns, row_count: rows.length };
}

// ─── Library-backed handlers (js-yaml wired in TOOL-json_to_yaml) ─────

// json_data.json_to_yaml
//
// Contract pins
//   - Input key is `json` (string) — same convention as every other JSON
//     handler in this file.
//   - Parses with our shared `parseJsonOrThrow` so the empty-string / bad-
//     JSON failure modes surface as `errorCode='VALIDATION_FAILED'` (not
//     `HANDLER_THREW`). Mirrors `jsonFormat`.
//   - `indent` option is one of `'2' | '4' | 'tab'`. Default is `'2'`.
//     'tab' is rejected by js-yaml's dump (it requires a positive integer)
//     so we map it to 8-space indent for parity with the json_format
//     `'tab'` → `\t` UX while keeping YAML-valid output.
//   - `lineWidth: -1` disables wrapping — long string values stay on one
//     line, matching what most users paste-back into IDEs expect.
//   - `noRefs: true` prevents js-yaml from emitting YAML anchors / aliases
//     for duplicate object refs. The default behavior would surprise users
//     who paste JSON (no aliases) and get YAML with `&ref_0` markers back.
//   - `sortKeys: false` by default — preserve input key order, like
//     `jsonFormat`.
//   - Output: `{ text: <yaml> }`. We strip the single trailing `\n` js-yaml
//     appends so the output mirrors `jsonFormat`'s no-trailing-newline
//     convention (the Copy button + Textarea round-trip both behave better
//     without an extra blank line).
function jsonToYaml(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'json');
  const indentInput = asString(inputs.indent, '2');
  const sortKeys = asBool(inputs.sort_keys, false);
  const parsed = parseJsonOrThrow(text);

  let indent: number;
  if (indentInput === 'tab') indent = 8;
  else if (indentInput === '4') indent = 4;
  else indent = 2;

  let dumped: string;
  try {
    dumped = yaml.dump(parsed, {
      indent,
      lineWidth: -1,
      noRefs: true,
      sortKeys,
    });
  } catch (err) {
    // js-yaml's YAMLException covers unrepresentable values (e.g. functions,
    // symbols). JSON.parse can't produce those, but a future caller passing
    // a pre-parsed object via the runner shape could. Treat as validation.
    throw new ValidationError(
      `Failed to serialize to YAML: ${(err as Error).message}`,
    );
  }

  // js-yaml emits a trailing `\n`; strip it for parity with jsonFormat.
  const trimmed = dumped.endsWith('\n') ? dumped.slice(0, -1) : dumped;
  return { text: trimmed };
}

// json_data.yaml_to_json
//
// Contract pins
//   - Input key is `yaml` (string). Empty / whitespace-only input surfaces
//     as `errorCode: 'VALIDATION_FAILED'` — mirrors `parseJsonOrThrow`'s
//     empty-input rejection on the JSON side.
//   - Output shape: `{ text: <pretty-json> }`. Always 2-space indented to
//     match `jsonFormat`'s default — yaml_to_json's inventory has no
//     `indent` option, so we keep the output deterministic.
//   - js-yaml's `YAMLException` is caught and re-thrown as
//     `ValidationError` so syntax failures emit `'VALIDATION_FAILED'`
//     rather than `'HANDLER_THREW'`, matching the convention pinned by
//     `jsonToYaml`.
//   - js-yaml `load()` may return `undefined` for an input that contains
//     only a YAML document marker (e.g. `---`) with no body. We coerce
//     that to `null` so `JSON.stringify(undefined)` (which returns
//     undefined, not a string) doesn't leak through. `null` is the
//     YAML-spec-aligned "no value" rendering.
//   - We accept any YAML scalar / sequence / map / null. No restriction
//     to top-level maps — most paste-in fixtures are mixed shapes.
//   - Safety: js-yaml v4's `yaml.load()` is the safe variant. It uses
//     DEFAULT_SCHEMA which does NOT process `!!js/function`,
//     `!!js/regexp`, or `!!js/undefined` (those types are confined to
//     `EXTENDED_SCHEMA` and the deprecated `unsafeLoad` path). v4 removed
//     the `safeLoad` alias because `load` IS the safe one. We never opt
//     into a custom schema, so untrusted YAML input cannot construct
//     callable values.
function yamlToJson(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'yaml');
  if (text.trim() === '') {
    throw new ValidationError("'yaml' must not be empty");
  }
  let parsed: unknown;
  try {
    parsed = yaml.load(text);
  } catch (err) {
    throw new ValidationError(
      `Failed to parse YAML: ${(err as Error).message}`,
    );
  }
  const value = parsed === undefined ? null : parsed;
  return { text: JSON.stringify(value, null, 2) };
}

// ────────────────────────────────────────────────────────────────────────
// XML family — wired via fast-xml-parser (5.8.0).
// ────────────────────────────────────────────────────────────────────────

// fast-xml-parser's `.parse()` does NOT throw on malformed/non-XML input — it
// silently returns {} or a "repaired" tree. Validate first so garbage-in
// surfaces a clean ValidationError instead of a false-positive success.
function assertValidXml(xml: string): void {
  const result = XMLValidator.validate(xml);
  if (result !== true) {
    const err = (result as { err?: { msg?: string; line?: number } }).err;
    const where = err?.line ? ` (line ${err.line})` : '';
    throw new ValidationError(`Invalid XML: ${err?.msg ?? 'malformed document'}${where}`);
  }
}

function jsonToXml(inputs: RunInputs): RunOutputs {
  const jsonText = typeof inputs.text === 'string' ? inputs.text : typeof inputs.json === 'string' ? inputs.json : null;
  if (jsonText === null) throw new ValidationError(`Input 'text' (JSON string) is required`);
  const rootName = typeof inputs.root_name === 'string' && inputs.root_name ? inputs.root_name : 'root';
  let value: unknown;
  try { value = JSON.parse(jsonText); }
  catch (e) { throw new ValidationError(`Invalid JSON: ${e instanceof Error ? e.message : String(e)}`); }
  // A top-level array handed straight to XMLBuilder emits one <root> element PER
  // item (no single containing element) — structurally invalid XML, and empty
  // output for []. Nest array items under a synthetic <item> so there is always
  // exactly one root element wrapping repeated children.
  const wrapped = Array.isArray(value) ? { [rootName]: { item: value } } : { [rootName]: value };
  // Lazy require to avoid bundling cost when this tool isn't loaded.
  const builder = new XMLBuilder({
    format: true,
    indentBy: '  ',
    ignoreAttributes: false,
    suppressEmptyNode: true,
  });
  const body = builder.build(wrapped) as string;
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n${body.replace(/\n$/, '')}`;
  return { text: xml };
}

function xmlToJson(inputs: RunInputs): RunOutputs {
  const xml = typeof inputs.text === 'string' ? inputs.text : typeof inputs.xml === 'string' ? inputs.xml : null;
  if (xml === null) throw new ValidationError(`Input 'text' (XML string) is required`);
  assertValidXml(xml);
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    parseTagValue: true,
    parseAttributeValue: true,
    trimValues: true,
  });
  let value: unknown;
  try { value = parser.parse(xml); }
  catch (e) { throw new ValidationError(`Invalid XML: ${e instanceof Error ? e.message : String(e)}`); }
  return { text: JSON.stringify(value, null, 2) };
}

function xmlFormat(inputs: RunInputs): RunOutputs {
  const xml = typeof inputs.text === 'string' ? inputs.text : typeof inputs.xml === 'string' ? inputs.xml : null;
  if (xml === null) throw new ValidationError(`Input 'text' (XML string) is required`);
  assertValidXml(xml);
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    preserveOrder: true,
    parseTagValue: false,
    parseAttributeValue: false,
    trimValues: true,
  });
  let parsed: unknown;
  try { parsed = parser.parse(xml); }
  catch (e) { throw new ValidationError(`Invalid XML: ${e instanceof Error ? e.message : String(e)}`); }
  const builder = new XMLBuilder({
    format: true,
    indentBy: '  ',
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    preserveOrder: true,
    suppressEmptyNode: true,
  });
  const out = builder.build(parsed) as string;
  return { text: out };
}

function xmlToCsv(inputs: RunInputs): RunOutputs {
  const xml = typeof inputs.text === 'string' ? inputs.text : typeof inputs.xml === 'string' ? inputs.xml : null;
  if (xml === null) throw new ValidationError(`Input 'text' (XML string) is required`);
  assertValidXml(xml);
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    parseTagValue: true,
    parseAttributeValue: true,
    trimValues: true,
  });
  let value: unknown;
  try { value = parser.parse(xml); }
  catch (e) { throw new ValidationError(`Invalid XML: ${e instanceof Error ? e.message : String(e)}`); }
  // Find the first array of objects inside the parsed tree. That's the
  // canonical "rows" shape XML→CSV expects (e.g. <root><row>...</row><row>...</row></root>).
  function findRows(v: unknown): Array<Record<string, unknown>> | null {
    if (Array.isArray(v)) {
      if (v.every((x) => x !== null && typeof x === 'object' && !Array.isArray(x))) return v as Array<Record<string, unknown>>;
      return null;
    }
    if (v !== null && typeof v === 'object') {
      for (const child of Object.values(v as Record<string, unknown>)) {
        const found = findRows(child);
        if (found) return found;
      }
    }
    return null;
  }
  // Fallback: a valid SINGLE-row document (<root><row>...</row></root>) parses
  // its lone <row> as a bare object, not an array, so findRows misses it.
  // Descend to the first "leaf record" (an object whose values are all
  // non-objects) and treat it as a one-row table.
  function findLeafRecord(v: unknown): Record<string, unknown> | null {
    if (v === null || typeof v !== 'object' || Array.isArray(v)) return null;
    const entries = Object.entries(v as Record<string, unknown>);
    if (entries.length > 0 && entries.every(([, val]) => val === null || typeof val !== 'object')) {
      return v as Record<string, unknown>;
    }
    for (const [, child] of entries) {
      const found = findLeafRecord(child);
      if (found) return found;
    }
    return null;
  }
  let rows = findRows(value);
  if (!rows || rows.length === 0) {
    const single = findLeafRecord(value);
    if (single) rows = [single];
  }
  if (!rows || rows.length === 0) throw new ValidationError(`Could not locate a repeating row element inside the XML. Expected something like <root><row><field>...</field></row><row>...</row></root>.`);
  // Compute union of keys across all rows.
  const keySet = new Set<string>();
  for (const r of rows) for (const k of Object.keys(r)) keySet.add(k);
  const keys = [...keySet];
  const escapeCsv = (s: string): string =>
    /[,"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  const header = keys.map(escapeCsv).join(',');
  const body = rows.map((r) => keys.map((k) => {
    const v = r[k];
    if (v === undefined || v === null) return '';
    const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
    return escapeCsv(s);
  }).join(',')).join('\n');
  return { text: `${header}\n${body}`, row_count: rows.length, column_count: keys.length };
}

// ────────────────────────────────────────────────────────────────────────
// TOML family — wired via smol-toml (1.6.1).
// ────────────────────────────────────────────────────────────────────────

function tomlToJson(inputs: RunInputs): RunOutputs {
  const toml = typeof inputs.text === 'string' ? inputs.text : typeof inputs.toml === 'string' ? inputs.toml : null;
  if (toml === null) throw new ValidationError(`Input 'text' (TOML string) is required`);
  let parsed: unknown;
  try { parsed = smolToml.parse(toml); }
  catch (e) { throw new ValidationError(`Invalid TOML: ${e instanceof Error ? e.message : String(e)}`); }
  return { text: JSON.stringify(parsed, null, 2) };
}

function jsonToToml(inputs: RunInputs): RunOutputs {
  const jsonText = typeof inputs.text === 'string' ? inputs.text : typeof inputs.json === 'string' ? inputs.json : null;
  if (jsonText === null) throw new ValidationError(`Input 'text' (JSON string) is required`);
  let value: unknown;
  try { value = JSON.parse(jsonText); }
  catch (e) { throw new ValidationError(`Invalid JSON: ${e instanceof Error ? e.message : String(e)}`); }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new ValidationError(`TOML requires a root object/table. Got ${Array.isArray(value) ? 'array' : typeof value}.`);
  }
  let toml: string;
  try { toml = smolToml.stringify(value as Record<string, unknown>); }
  catch (e) { throw new ValidationError(`Cannot stringify to TOML: ${e instanceof Error ? e.message : String(e)}`); }
  return { text: toml };
}

// ────────────────────────────────────────────────────────────────────────
// JSONPath — wired via jsonpath-plus (10.4.0).
// ────────────────────────────────────────────────────────────────────────

function jsonPathTester(inputs: RunInputs): RunOutputs {
  const jsonText = typeof inputs.json === 'string' ? inputs.json : typeof inputs.text === 'string' ? inputs.text : null;
  if (jsonText === null) throw new ValidationError(`Input 'json' is required`);
  const path = typeof inputs.path === 'string' ? inputs.path : null;
  if (!path) throw new ValidationError(`Input 'path' (JSONPath expression) is required`);
  let value: unknown;
  try { value = JSON.parse(jsonText); }
  catch (e) { throw new ValidationError(`Invalid JSON: ${e instanceof Error ? e.message : String(e)}`); }
  let results: unknown;
  try { results = JSONPath({ path, json: value as object, wrap: true }); }
  catch (e) { throw new ValidationError(`Invalid JSONPath: ${e instanceof Error ? e.message : String(e)}`); }
  const matches = Array.isArray(results) ? results : [];
  return {
    matches,
    count: matches.length,
    text: JSON.stringify(matches, null, 2),
  };
}

// ────────────────────────────────────────────────────────────────────────
// JSON Schema validate — wired via ajv (8.20.0).
// ────────────────────────────────────────────────────────────────────────

function jsonSchemaValidate(inputs: RunInputs): RunOutputs {
  const dataText = typeof inputs.data === 'string' ? inputs.data : typeof inputs.json === 'string' ? inputs.json : null;
  if (dataText === null) throw new ValidationError(`Input 'data' (JSON string) is required`);
  const schemaText = typeof inputs.schema === 'string' ? inputs.schema : null;
  if (schemaText === null) throw new ValidationError(`Input 'schema' (JSON Schema string) is required`);
  let data: unknown;
  let schema: unknown;
  try { data = JSON.parse(dataText); }
  catch (e) { throw new ValidationError(`Invalid data JSON: ${e instanceof Error ? e.message : String(e)}`); }
  try { schema = JSON.parse(schemaText); }
  catch (e) { throw new ValidationError(`Invalid schema JSON: ${e instanceof Error ? e.message : String(e)}`); }
  const ajv = new Ajv({ allErrors: true, strict: false });
  let validate: ReturnType<typeof ajv.compile>;
  try { validate = ajv.compile(schema as object); }
  catch (e) { throw new ValidationError(`Invalid JSON Schema: ${e instanceof Error ? e.message : String(e)}`); }
  const valid = validate(data);
  const errors = validate.errors ?? [];
  return {
    valid: valid === true,
    errors,
    error_count: errors.length,
  };
}

// ────────────────────────────────────────────────────────────────────────
// Tool dispatch map.
// ────────────────────────────────────────────────────────────────────────

type ToolHandler = (inputs: RunInputs) => RunOutputs;

const HANDLERS: Record<string, ToolHandler> = {
  // Core JSON
  'json_data.json_format': jsonFormat,
  'json_data.json_validate': jsonValidate,
  'json_data.json_minify': jsonMinify,
  'json_data.json_sort': jsonSort,
  'json_data.json_flatten': jsonFlatten,
  'json_data.json_tree_view': jsonTreeView,
  'json_data.json_stringify': jsonStringify,
  'json_data.json_diff': jsonDiff,
  'json_data.json_repair': jsonRepair,
  'json_data.jsonc_to_json': jsoncToJson,
  'json_data.json_size_analyzer': jsonSizeAnalyzer,
  'json_data.json_search': jsonSearch,
  'json_data.json_schema_generator': jsonSchemaGenerator,
  'json_data.json_table_viewer': jsonTableViewer,
  // CSV / TSV
  'json_data.json_to_csv': jsonToCsv,
  'json_data.csv_to_json': csvToJson,
  'json_data.csv_format': csvFormat,
  'json_data.csv_validate': csvValidate,
  'json_data.tsv_to_json': tsvToJson,
  'json_data.tsv_to_csv': tsvToCsv,
  // Library-gated (NOT_IMPLEMENTED)
  'json_data.json_to_yaml': jsonToYaml,
  'json_data.yaml_to_json': yamlToJson,
  'json_data.json_to_xml': jsonToXml,
  'json_data.xml_to_json': xmlToJson,
  'json_data.xml_format': xmlFormat,
  'json_data.xml_to_csv': xmlToCsv,
  'json_data.toml_to_json': tomlToJson,
  'json_data.json_to_toml': jsonToToml,
  'json_data.jsonpath_tester': jsonPathTester,
  'json_data.json_schema_validate': jsonSchemaValidate,
};

/** Inventory `tool_id`s this runner is responsible for. Used by tests
 *  + the registry to detect drift against TOOLS_INVENTORY.json. */
export const JSON_DATA_RUNNER_TOOL_IDS: readonly string[] = Object.freeze(Object.keys(HANDLERS));

// ────────────────────────────────────────────────────────────────────────
// Public dispatch entrypoint — mirrors text-runner's `run()` exactly.
// ────────────────────────────────────────────────────────────────────────

function byteSize(value: unknown): number {
  try {
    return new TextEncoder().encode(JSON.stringify(value ?? null)).length;
  } catch {
    return 0;
  }
}

function makeRunId(): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  if (g.crypto?.randomUUID) return g.crypto.randomUUID();
  return `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

const RUNNER_KEY = 'json_data-runner';

/**
 * Execute a json_data-category tool. Telemetry contract per module header.
 */
export async function run(opts: RunOptions): Promise<RunResult> {
  const start = performance.now();
  const runId = opts.runId ?? makeRunId();
  const toolId = opts.toolId;
  const toolSlug = opts.toolSlug ?? '';
  const userId = opts.userId ?? null;
  const isAnonymous = opts.isAnonymous ?? userId === null;
  const inputByteSize = byteSize(opts.inputs);

  telemetry.toolRunStarted({
    runId,
    toolId,
    toolSlug,
    userId,
    isAnonymous,
    inputByteSize,
    runnerKey: RUNNER_KEY,
  });

  const handler = HANDLERS[toolId];
  if (!handler) {
    const result: RunFailure = {
      ok: false,
      errorCode: 'UNKNOWN_TOOL',
      errorMessage: `json_data-runner does not handle tool '${toolId}'`,
      durationMs: performance.now() - start,
    };
    telemetry.toolRunFailed({
      runId,
      toolId,
      toolSlug,
      userId,
      isAnonymous,
      durationMs: result.durationMs,
      errorCode: result.errorCode,
      errorMessage: result.errorMessage,
    });
    return result;
  }

  try {
    const outputs = handler(opts.inputs);
    const durationMs = performance.now() - start;
    const outputByteSize = byteSize(outputs);
    const result: RunSuccess = { ok: true, outputs, durationMs, outputByteSize };
    telemetry.toolRunCompleted({
      runId,
      toolId,
      toolSlug,
      userId,
      isAnonymous,
      durationMs,
      outputByteSize,
      outputStorageStrategy: 'inline',
    });
    return result;
  } catch (err) {
    const durationMs = performance.now() - start;
    const errorCode =
      err instanceof ValidationError
        ? 'VALIDATION_FAILED'
        : err instanceof NotImplementedError
          ? 'NOT_IMPLEMENTED'
          : 'HANDLER_THREW';
    const errorMessage = err instanceof Error ? `${err.name}: ${err.message}` : 'Unknown handler error';
    const result: RunFailure = { ok: false, errorCode, errorMessage, durationMs };
    telemetry.toolRunFailed({
      runId,
      toolId,
      toolSlug,
      userId,
      isAnonymous,
      durationMs,
      errorCode,
      errorMessage,
    });
    return result;
  }
}

export const jsonDataRunner: RunnerModule = {
  key: RUNNER_KEY,
  categories: Object.freeze(['json_data']),
  run,
};

export default jsonDataRunner;
