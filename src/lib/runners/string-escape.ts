// String-escape runner (RUNNER-string-escape — phase-5-tool-runners).
//
// Responsibilities
// ────────────────────────────────────────────────────────────────────────
// Dispatches the 2 inventory tools declared with `runner_key: string-escape`
// in TOOLS_INVENTORY.json (encoding_security category):
//   - encoding_security.html_entities_encode   (P0 — encode dangerous chars as entities)
//   - encoding_security.html_entities_decode   (P0 — decode named + numeric entities)
//
// Both handlers previously lived inside `encoding_security-runner.ts` and
// have been removed from that runner in the SAME iteration. The dispatcher
// resolves by `tools.runner_key`; leaving stale duplicates would create
// silent precedence drift — the failure mode every runner header warns
// about. See the precedent: `random-data` (2026-05-29 02:20) and
// `hash-generator` (2026-05-29 02:00) made identical moves.
//
// Why a separate runner (vs. keeping in encoding_security-runner)
// ────────────────────────────────────────────────────────────────────────
// `string-escape` is the inventory's pattern for primitives that escape /
// unescape sequences into transport-safe forms. The first 2 inhabitants
// happen to be HTML, but the inventory's intent is wider — future TOOL-*
// iterations are likely to land `xml_entity_*`, `js_string_escape`,
// `regex_escape`, `attribute_escape`, etc. under this same runner_key.
// Co-locating them isolates the entity-table generation surface and gives
// the future TOOL-* per-tool pages a single import target — they don't
// need to know the primitive "belongs" to encoding_security category. The
// `xml_entity_encode` tool currently stays in encoding_security-runner
// (its inventory entry has no runner_key yet); if a follow-up iteration
// adds `runner_key: string-escape` to it, the relocation will be trivial.
//
// Implementation choices
// ────────────────────────────────────────────────────────────────────────
//   - Encode: replaces the OWASP "dangerous five" (& < > " ') with their
//     canonical entity forms. Single-quote uses the numeric `&#39;` rather
//     than `&apos;` because `&apos;` is XML-only — not in the HTML 4.01
//     entity set — and breaks rendering in older parsers. This matches the
//     behavior of the version that previously lived in
//     encoding_security-runner so existing tests + smoke calls see
//     byte-identical output.
//   - Decode: handles named entities (subset: amp, lt, gt, quot, apos,
//     nbsp), decimal numeric (&#NN;), and hex numeric (&#xNN;). Unknown
//     named entities are left UNCHANGED (the original `&foo;` round-trips
//     as-is) so the decoder is non-destructive when fed unrecognized
//     entities — important for tools like RSS sanitizers that might pass
//     mixed input. Numeric code points outside the Unicode range
//     (`> 0x10FFFF`) or negative also pass through unchanged.
//   - No external dependency. The named-entity table is intentionally
//     compact; a future iteration that needs the full HTML5 named-entity
//     set (~2000 entries) can lazy-import `he` or `html-entities` and route
//     through this dispatch contract — but for the P0 surface (encode the
//     5 dangerous chars + decode the obviously common entities), inlining
//     the table is faster, dependency-free, and ~120 bytes minified.
//
// Output shape contract
// ────────────────────────────────────────────────────────────────────────
// Both handlers return `{ text: string }` — single field, matching the
// inventory spec and the exact contract preserved from
// encoding_security-runner. Tests asserting `(result.outputs as { text }).text`
// continue to pass unchanged across the relocation.
//
// Telemetry contract
// ────────────────────────────────────────────────────────────────────────
// `run()` emits exactly one pair of PRD-09 events per call:
// `tool.run.started` at entry + `tool.run.completed` OR `tool.run.failed`
// at exit. Mirror of random-data / hash-generator / generators-runner.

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
// Input narrowing helper.
// ────────────────────────────────────────────────────────────────────────

function requireString(inputs: RunInputs, key: string): string {
  const v = inputs[key];
  if (typeof v !== 'string') {
    throw new ValidationError(`Input '${key}' must be a string`);
  }
  return v;
}

// ────────────────────────────────────────────────────────────────────────
// 1. encoding_security.html_entities_encode
//
// Escapes the OWASP "dangerous five" (& < > " ') with their canonical
// entity forms. Preserves the exact output of the version that lived in
// encoding_security-runner so consumers see no behavior change across the
// relocation.
// ────────────────────────────────────────────────────────────────────────

const HTML_ENTITY_MAP_ENCODE: Readonly<Record<string, string>> = Object.freeze({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
});

function htmlEntitiesEncode(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const out = text.replace(/[&<>"']/g, (c) => HTML_ENTITY_MAP_ENCODE[c]!);
  return { text: out };
}

// ────────────────────────────────────────────────────────────────────────
// 2. encoding_security.html_entities_decode
//
// Decodes named entities (compact subset) + decimal numeric (&#NN;) + hex
// numeric (&#xNN;). Unknown / out-of-range references pass through
// unchanged so the decoder is non-destructive on mixed input.
// ────────────────────────────────────────────────────────────────────────

const HTML_ENTITY_MAP_DECODE: Readonly<Record<string, string>> = Object.freeze({
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
});

function htmlEntitiesDecode(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const out = text.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (_, body: string) => {
    if (body[0] === '#') {
      const isHex = body[1] === 'x' || body[1] === 'X';
      const num = parseInt(body.slice(isHex ? 2 : 1), isHex ? 16 : 10);
      if (!Number.isFinite(num) || num < 0 || num > 0x10ffff) return _;
      return String.fromCodePoint(num);
    }
    const mapped = HTML_ENTITY_MAP_DECODE[body];
    return mapped ?? _;
  });
  return { text: out };
}

// ────────────────────────────────────────────────────────────────────────
// Tool dispatch map.
// ────────────────────────────────────────────────────────────────────────

type ToolHandler = (inputs: RunInputs) => RunOutputs;

const HANDLERS: Record<string, ToolHandler> = {
  'encoding_security.html_entities_encode': htmlEntitiesEncode,
  'encoding_security.html_entities_decode': htmlEntitiesDecode,
};

/** Inventory `tool_id`s this runner is responsible for. Used by tests to
 *  detect drift against TOOLS_INVENTORY.json (where `runner_key: string-escape`). */
export const STRING_ESCAPE_TOOL_IDS: readonly string[] = Object.freeze(Object.keys(HANDLERS));

// Re-exports for unit tests — exercising the internal handlers directly
// avoids the dispatch + telemetry overhead and keeps assertions tight.
export {
  htmlEntitiesEncode as __htmlEntitiesEncodeForTests,
  htmlEntitiesDecode as __htmlEntitiesDecodeForTests,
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

const RUNNER_KEY = 'string-escape';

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
      errorMessage: `string-escape does not handle tool '${toolId}'`,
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

export const stringEscapeRunner: RunnerModule = {
  key: RUNNER_KEY,
  categories: Object.freeze(['encoding_security']),
  run,
};

export default stringEscapeRunner;
