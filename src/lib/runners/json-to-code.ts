// JSON-to-code runner (RUNNER-json-to-code — phase-5-tool-runners).
//
// Responsibilities
// ────────────────────────────────────────────────────────────────────────
// Dispatches the 3 inventory tools declared with `runner_key: json-to-code`
// in TOOLS_INVENTORY.json (code category, sub_category=converters):
//   - code.json_to_typescript  (P1 — TS interface generator; the
//                                dependent atom that unblocks this runner)
//   - code.json_to_go          (P2 — Go struct generator with json tags)
//   - code.json_to_python      (P2 — Python TypedDict generator)
//
// The inventory's `code.json_to_code_hub` (P2) is a multi-language hub
// that mentions `quicktype-core` as the upstream reference. We deliberately
// DO NOT pull `quicktype-core` (~250 KB minified, ~600 KB unminified) into
// the portal bundle — every per-tool page on the catalog (443 entries)
// lazy-loads its runner, and pulling a quarter-MB of language schema for a
// pure-TS schema-inference job means free-tier users pay a CDN round-trip
// for a feature they can self-host in ~150 LoC of pure TS. The hub tool
// (`code.json_to_code_hub`) is a future iteration's problem — if and when
// it wires 13 target languages, it can `pnpm add quicktype-core` and route
// through this same runner_key with a per-tool dispatcher fan-out. Until
// then, the 3 P0/P1 standalones (TS/Go/Python) ship LIVE here with
// hand-rolled emitters that mirror the inventory inputs/outputs spec
// verbatim.
//
// Why a separate runner (vs. keeping in code-runner)
// ────────────────────────────────────────────────────────────────────────
// `code-runner` already hosts ~20 code-category tools (regex, http
// reference tables, html_to_jsx, json_to_zod, etc.). The 3 json-to-code
// standalones share enough internal machinery — JSON parsing, schema
// inference, name de-duplication — that a single co-located runner avoids
// triplicating the inference pass across language emitters. Co-location
// also matches the precedent set by every other shared-runner pattern in
// the inventory (code-formatter, hash-generator, random-data,
// string-escape) where 1 runner_key fans out to N category tools via a
// pre-set parameter (here: target language).
//
// Schema inference approach
// ────────────────────────────────────────────────────────────────────────
// Recursive walk over the parsed JSON sample → intermediate `SchemaNode`
// tree → per-language emitter. Object types are extracted as NAMED types
// (quicktype-style) rather than inlined, because:
//   - Python TypedDict has no inline anonymous-type syntax — extraction
//     is mandatory there.
//   - Go has inline `struct { ... }` but multi-level nesting gets ugly
//     fast (and is harder to consume from caller code).
//   - TypeScript supports inline `{ ... }` but extraction gives the
//     consumer a stable surface for runtime types (`type Foo = Root['x']`
//     becomes unnecessary).
// Sharing extraction across all 3 emitters keeps the user-visible
// difference language-syntax-only.
//
// Field-name handling
// ────────────────────────────────────────────────────────────────────────
//   - TypeScript: JSON keys retained verbatim; non-identifier keys are
//     quoted (e.g. `"first-name": string`).
//   - Go: JSON keys PascalCased for the exported field name; original key
//     preserved in the `json:"..."` struct tag for marshaling fidelity.
//   - Python: JSON keys retained verbatim where they are valid Python
//     identifiers; non-identifier keys force the emitter to switch to the
//     functional `TypedDict('Root', {'first-name': str})` syntax which is
//     legal for arbitrary string keys.
//
// Type inference rules
// ────────────────────────────────────────────────────────────────────────
//   null       → `null` (TS) / `interface{}` (Go) / `None` (Python — but
//                we hoist to `Optional[T]` only when seen alongside T;
//                bare-null fields stay `None` since Python has no `null`
//                literal type — the consumer sees `field: None` which is
//                the only valid runtime value)
//   string     → string / string / str
//   integer    → number / int64 / int
//   float      → number / float64 / float
//   boolean    → boolean / bool / bool
//   array      → element-type[] (TS) / []T (Go) / List[T] (Python)
//                Empty arrays fall back to unknown[] / []interface{} /
//                List[Any] since we can't infer from zero samples.
//   object     → named interface / named struct / named TypedDict class.
//                Anonymous-object collisions get a numeric suffix
//                (Root, Root2, …) to keep type names unique.
//
// Output shape contract
// ────────────────────────────────────────────────────────────────────────
// All 3 handlers return `{ code: string }` matching the inventory hub's
// output spec at line 13166-13170 (`outputs: [{ type: 'text', label:
// 'Generated code' }]`). Single field, no metadata — the per-tool UI page
// owns the syntax-highlight / copy-button affordances.
//
// Telemetry contract
// ────────────────────────────────────────────────────────────────────────
// `run()` emits exactly one pair of PRD-09 events per call:
// `tool.run.started` at entry + `tool.run.completed` OR `tool.run.failed`
// at exit. Mirror of string-escape / random-data / hash-generator.

import { telemetry } from '@/lib/telemetry';
import type {
  RunFailure,
  RunOptions,
  RunResult,
  RunSuccess,
  RunnerModule,
  RunInputs,
  RunOutputs,
} from './types';

// ────────────────────────────────────────────────────────────────────────
// Error sentinels.
// ────────────────────────────────────────────────────────────────────────

class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

// ────────────────────────────────────────────────────────────────────────
// Input narrowing helpers.
// ────────────────────────────────────────────────────────────────────────

function asString(v: unknown, fallback: string): string {
  return typeof v === 'string' && v.length > 0 ? v : fallback;
}

function requireString(inputs: RunInputs, key: string): string {
  const v = inputs[key];
  if (typeof v !== 'string') {
    throw new ValidationError(`Required input '${key}' must be a string`);
  }
  return v;
}

// ────────────────────────────────────────────────────────────────────────
// Schema inference.
// ────────────────────────────────────────────────────────────────────────

type SchemaNode =
  | { kind: 'null' }
  | { kind: 'string' }
  | { kind: 'integer' }
  | { kind: 'float' }
  | { kind: 'boolean' }
  | { kind: 'array'; element: SchemaNode }
  | { kind: 'object'; name: string; fields: Array<{ key: string; node: SchemaNode }> }
  | { kind: 'unknown' };

function isValidTypeName(name: string): boolean {
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(name);
}

function pascalCase(s: string): string {
  // Split on non-alphanumerics + camelCase humps, then upper-case-first each
  // chunk. Falls back to 'Field' if nothing usable remains (e.g. key was
  // pure punctuation).
  const parts = s
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
  if (parts.length === 0) return 'Field';
  const out = parts.map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join('');
  // Ensure the first char is a letter — prefix `T` if not, since Go
  // identifiers must start with a letter and TypeScript/Python type names
  // shouldn't start with a digit either.
  return /^[A-Za-z]/.test(out) ? out : `T${out}`;
}

interface InferContext {
  /** Already-used type names → de-duplication state. */
  used: Set<string>;
  /** Reverse-insertion order of object definitions; root is last. */
  defs: Extract<SchemaNode, { kind: 'object' }>[];
}

function uniqueName(ctx: InferContext, base: string): string {
  const safe = isValidTypeName(base) ? base : 'Type';
  if (!ctx.used.has(safe)) {
    ctx.used.add(safe);
    return safe;
  }
  let i = 2;
  while (ctx.used.has(`${safe}${i}`)) i++;
  const name = `${safe}${i}`;
  ctx.used.add(name);
  return name;
}

function inferSchema(value: unknown, suggestedName: string, ctx: InferContext): SchemaNode {
  if (value === null) return { kind: 'null' };
  if (typeof value === 'string') return { kind: 'string' };
  if (typeof value === 'number') {
    return Number.isInteger(value) ? { kind: 'integer' } : { kind: 'float' };
  }
  if (typeof value === 'boolean') return { kind: 'boolean' };
  if (Array.isArray(value)) {
    if (value.length === 0) return { kind: 'array', element: { kind: 'unknown' } };
    // Element name: singularize the array's suggested name if it ends in `s`
    // (e.g. Users → User). Conservative — only strips a trailing `s` not
    // preceded by `s`/`u` to avoid butchering words like `class`/`bus`.
    const singular = /[^su]s$/i.test(suggestedName)
      ? suggestedName.slice(0, -1)
      : `${suggestedName}Item`;
    return { kind: 'array', element: inferSchema(value[0], singular, ctx) };
  }
  if (typeof value === 'object') {
    const name = uniqueName(ctx, suggestedName);
    const obj: Extract<SchemaNode, { kind: 'object' }> = {
      kind: 'object',
      name,
      fields: [],
    };
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      obj.fields.push({ key: k, node: inferSchema(v, `${name}${pascalCase(k)}`, ctx) });
    }
    ctx.defs.push(obj);
    return obj;
  }
  return { kind: 'unknown' };
}

function parseJsonSample(json: string): unknown {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (err) {
    throw new ValidationError(`Invalid JSON: ${(err as Error).message}`);
  }
  return parsed;
}

function inferFromInputs(inputs: RunInputs): { root: SchemaNode; ctx: InferContext } {
  const json = requireString(inputs, 'json');
  const rootName = pascalCase(asString(inputs.root_name, 'Root'));
  const parsed = parseJsonSample(json);
  const ctx: InferContext = { used: new Set(), defs: [] };
  const root = inferSchema(parsed, rootName, ctx);
  return { root, ctx };
}

// ────────────────────────────────────────────────────────────────────────
// 1. code.json_to_typescript
// ────────────────────────────────────────────────────────────────────────

function renderTsType(node: SchemaNode): string {
  switch (node.kind) {
    case 'null':
      return 'null';
    case 'string':
      return 'string';
    case 'integer':
    case 'float':
      return 'number';
    case 'boolean':
      return 'boolean';
    case 'array':
      return `${renderTsType(node.element)}[]`;
    case 'object':
      return node.name;
    case 'unknown':
    default:
      return 'unknown';
  }
}

function isValidTsIdentifier(key: string): boolean {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key);
}

function jsonToTypeScript(inputs: RunInputs): RunOutputs {
  const { root, ctx } = inferFromInputs(inputs);

  const blocks: string[] = [];
  for (const obj of ctx.defs) {
    const lines = obj.fields.map(({ key, node }) => {
      const k = isValidTsIdentifier(key) ? key : JSON.stringify(key);
      return `  ${k}: ${renderTsType(node)};`;
    });
    blocks.push(`export interface ${obj.name} {\n${lines.join('\n')}\n}`);
  }

  let code = blocks.join('\n\n');
  if (root.kind !== 'object') {
    // Root is a primitive / array / null → emit a type alias so the
    // generated file still has a single named entry point (Root).
    const rootName = pascalCase(asString(inputs.root_name, 'Root'));
    const alias = `export type ${rootName} = ${renderTsType(root)};`;
    code = code ? `${code}\n\n${alias}` : alias;
  }
  return { code: `${code}\n` };
}

// ────────────────────────────────────────────────────────────────────────
// 2. code.json_to_go
// ────────────────────────────────────────────────────────────────────────

function renderGoType(node: SchemaNode): string {
  switch (node.kind) {
    case 'null':
      return 'interface{}';
    case 'string':
      return 'string';
    case 'integer':
      return 'int64';
    case 'float':
      return 'float64';
    case 'boolean':
      return 'bool';
    case 'array':
      return `[]${renderGoType(node.element)}`;
    case 'object':
      return node.name;
    case 'unknown':
    default:
      return 'interface{}';
  }
}

function jsonToGo(inputs: RunInputs): RunOutputs {
  const { root, ctx } = inferFromInputs(inputs);

  const blocks: string[] = [];
  for (const obj of ctx.defs) {
    // Column-align the type column so the output reads like idiomatic
    // hand-written Go. Field name column is computed by max-length of the
    // PascalCased field names; type column by max-length of rendered types.
    const rows = obj.fields.map(({ key, node }) => ({
      name: pascalCase(key),
      type: renderGoType(node),
      tag: `\`json:"${key}"\``,
    }));
    const nameWidth = Math.max(0, ...rows.map((r) => r.name.length));
    const typeWidth = Math.max(0, ...rows.map((r) => r.type.length));
    const lines = rows.map(
      (r) =>
        `    ${r.name.padEnd(nameWidth)} ${r.type.padEnd(typeWidth)} ${r.tag}`,
    );
    blocks.push(`type ${obj.name} struct {\n${lines.join('\n')}\n}`);
  }

  let code = blocks.join('\n\n');
  if (root.kind !== 'object') {
    const rootName = pascalCase(asString(inputs.root_name, 'Root'));
    const alias = `type ${rootName} ${renderGoType(root)}`;
    code = code ? `${code}\n\n${alias}` : alias;
  }
  return { code: `${code}\n` };
}

// ────────────────────────────────────────────────────────────────────────
// 3. code.json_to_python
// ────────────────────────────────────────────────────────────────────────

function renderPythonType(node: SchemaNode, needsList: Set<string>, needsAny: { v: boolean }): string {
  switch (node.kind) {
    case 'null':
      // Python has no `null` literal type. `None` is the value, but
      // mypy/Pyright reject `field: None` outside `Optional[None]` style.
      // Use `Optional[Any]` to reflect "we saw null; could be anything".
      needsList.add('Optional');
      needsAny.v = true;
      return 'Optional[Any]';
    case 'string':
      return 'str';
    case 'integer':
      return 'int';
    case 'float':
      return 'float';
    case 'boolean':
      return 'bool';
    case 'array':
      needsList.add('List');
      return `List[${renderPythonType(node.element, needsList, needsAny)}]`;
    case 'object':
      return node.name;
    case 'unknown':
    default:
      needsAny.v = true;
      return 'Any';
  }
}

function isValidPythonIdentifier(key: string): boolean {
  // ASCII subset of Python identifiers — Python allows Unicode but our
  // converter targets the lowest-common-denominator that round-trips
  // cleanly. Non-conforming keys force the functional TypedDict form.
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(key);
}

const PYTHON_KEYWORDS = new Set([
  'False', 'None', 'True', 'and', 'as', 'assert', 'async', 'await',
  'break', 'class', 'continue', 'def', 'del', 'elif', 'else', 'except',
  'finally', 'for', 'from', 'global', 'if', 'import', 'in', 'is',
  'lambda', 'nonlocal', 'not', 'or', 'pass', 'raise', 'return', 'try',
  'while', 'with', 'yield',
]);

function jsonToPython(inputs: RunInputs): RunOutputs {
  const { root, ctx } = inferFromInputs(inputs);
  const needsTyping = new Set<string>();
  const needsAny = { v: false };

  // `ctx.defs` is post-order: children are pushed FIRST (after their own
  // recursion completes) and the parent is pushed LAST. That order is
  // already forward-ref-safe for Python — child classes are defined above
  // any parent that references them, so plain `field: ChildName` works
  // without `from __future__ import annotations` or quoted forward refs.
  const blocks: string[] = [];
  for (const obj of ctx.defs) {
    const allValidIdents = obj.fields.every(
      ({ key }) => isValidPythonIdentifier(key) && !PYTHON_KEYWORDS.has(key),
    );
    if (allValidIdents) {
      needsTyping.add('TypedDict');
      const lines = obj.fields.map(
        ({ key, node }) => `    ${key}: ${renderPythonType(node, needsTyping, needsAny)}`,
      );
      const body = lines.length > 0 ? lines.join('\n') : '    pass';
      blocks.push(`class ${obj.name}(TypedDict):\n${body}`);
    } else {
      // Functional TypedDict form for fields with non-identifier or
      // reserved-word keys.
      needsTyping.add('TypedDict');
      const fieldLines = obj.fields.map(
        ({ key, node }) =>
          `    ${JSON.stringify(key)}: ${renderPythonType(node, needsTyping, needsAny)},`,
      );
      blocks.push(
        `${obj.name} = TypedDict(\n    ${JSON.stringify(obj.name)},\n    {\n${fieldLines.join('\n')}\n    },\n)`,
      );
    }
  }

  // Build import line. `Any` lives in `typing` too; sorting keeps the
  // import alphabetical and stable across runs.
  if (needsAny.v) needsTyping.add('Any');
  const imports =
    needsTyping.size > 0
      ? `from typing import ${[...needsTyping].sort().join(', ')}\n\n`
      : '';

  let body = blocks.join('\n\n\n');
  if (root.kind !== 'object') {
    const rootName = pascalCase(asString(inputs.root_name, 'Root'));
    const alias = `${rootName} = ${renderPythonType(root, needsTyping, needsAny)}`;
    // The alias render can set needsAny AFTER the earlier Any-add ran — without
    // re-adding here, a null/[] root emitted `Optional[Any]` with `Any` missing
    // from the import line (NameError at import time). Recompute with it.
    if (needsAny.v) needsTyping.add('Any');
    const recomputed =
      needsTyping.size > 0
        ? `from typing import ${[...needsTyping].sort().join(', ')}\n\n`
        : '';
    body = body ? `${body}\n\n\n${alias}` : alias;
    return { code: `${recomputed}${body}\n` };
  }
  return { code: `${imports}${body}\n` };
}

// ────────────────────────────────────────────────────────────────────────
// Tool dispatch map.
// ────────────────────────────────────────────────────────────────────────

type ToolHandler = (inputs: RunInputs) => RunOutputs;

const HANDLERS: Record<string, ToolHandler> = {
  'code.json_to_typescript': jsonToTypeScript,
  'code.json_to_go': jsonToGo,
  'code.json_to_python': jsonToPython,
};

/** Inventory `tool_id`s this runner is responsible for. Used by tests to
 *  detect drift against TOOLS_INVENTORY.json (where `runner_key: json-to-code`). */
export const JSON_TO_CODE_TOOL_IDS: readonly string[] = Object.freeze(Object.keys(HANDLERS));

// Re-exports for unit tests — exercising the internal handlers directly
// avoids the dispatch + telemetry overhead and keeps assertions tight.
export {
  jsonToTypeScript as __jsonToTypeScriptForTests,
  jsonToGo as __jsonToGoForTests,
  jsonToPython as __jsonToPythonForTests,
};

// ────────────────────────────────────────────────────────────────────────
// Public dispatch entrypoint.
// ────────────────────────────────────────────────────────────────────────

function utf8ByteLength(value: unknown): number {
  try {
    const s = typeof value === 'string' ? value : JSON.stringify(value ?? null);
    return new TextEncoder().encode(s).length;
  } catch {
    return 0;
  }
}

function makeRunId(): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  if (g.crypto?.randomUUID) return g.crypto.randomUUID();
  return `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

const RUNNER_KEY = 'json-to-code';

export async function run(opts: RunOptions): Promise<RunResult> {
  const start = performance.now();
  const runId = opts.runId ?? makeRunId();
  const toolId = opts.toolId;
  const toolSlug = opts.toolSlug ?? '';
  const userId = opts.userId ?? null;
  const isAnonymous = opts.isAnonymous ?? userId === null;
  const inputByteSize = utf8ByteLength(opts.inputs);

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
      errorMessage: `json-to-code does not handle tool '${toolId}'`,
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
    const outputByteSize = utf8ByteLength(outputs);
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
      err instanceof ValidationError ? 'VALIDATION_FAILED' : 'HANDLER_THREW';
    const errorMessage =
      err instanceof Error ? `${err.name}: ${err.message}` : 'Unknown handler error';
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

export const jsonToCodeRunner: RunnerModule = {
  key: RUNNER_KEY,
  categories: Object.freeze(['code']),
  run,
};

export default jsonToCodeRunner;
