// Hash-generator runner (RUNNER-hash-generator — phase-5-tool-runners).
//
// Responsibilities
// ────────────────────────────────────────────────────────────────────────
// Dispatches the 4 standalone hashing tools declared with
// `runner_key: hash-generator` in TOOLS_INVENTORY.json (all P0):
//   - encoding_security.md5_hash
//   - encoding_security.sha1_hash
//   - encoding_security.sha256_hash
//   - encoding_security.sha512_hash
//
// These tools previously lived inside `encoding_security-runner.ts`, but
// the inventory's `runner_key` now routes them here — keeping a hash-only
// runner makes the per-tool UI pages lazy-import a tiny chunk (no AES /
// JWT / cipher code along for the ride) and isolates the MD5 pure-TS impl
// from the larger encoding bag.
//
// The encoding_security-runner's standalone hash handlers have been
// removed in the same iteration so the dispatcher never has two
// candidates for a given `tool_id` — silent precedence drift is the
// failure mode warned about in every other runner header.
//
// Future scope (NOT in this iteration)
// ────────────────────────────────────────────────────────────────────────
//   - `encoding_security.hash_generator` (P2 hub tool) is documented in
//     TOOLS_INVENTORY.json line ~10165 as "Shares runner with md5/sha1/
//     sha256/sha512 standalone tools." Its inventory entry currently has
//     no `runner_key` field, so the dispatcher does NOT route it here yet.
//     When that hub lands, the `algorithm` switch case can extend this
//     runner with `sha384`, `sha3-*`, `crc16`, `crc32`, `ripemd160`, etc.
//     — most of which need a library (or pure-TS impl) and are deliberately
//     held out of this base ship.
//   - `encoding_security.hmac_generator` (P1) stays inside
//     `encoding_security-runner.ts` since it needs the same Web Crypto
//     subtle import path as `aes_*`, and the HMAC key/secret UX flow is
//     paired with the cipher tools in the encoding category page.
//
// Implementation choices
// ────────────────────────────────────────────────────────────────────────
//   - SHA-1 / SHA-256 / SHA-512 use Web Crypto (`crypto.subtle.digest`).
//     Available everywhere portal targets (modern browsers + Cloudflare
//     Workers + Node 18+). No library cost.
//   - MD5 is implemented in pure TypeScript per RFC 1321 §3. Web Crypto
//     deliberately excludes MD5; we ship it LIVE rather than gating on
//     `spark-md5` because:
//       1. MD5 is widely needed for legacy file checksums + Etag matching,
//          and gating it costs us the entire tool surface for that use
//          case until the per-tool TOOL-* task lands.
//       2. The RFC 1321 reference implementation is well-understood and
//          deterministic; the inventory marks the tool with a "weak —
//          do not use for security" badge so users see the disclaimer
//          BEFORE they submit a password to the form.
//       3. The pure-TS impl is ~130 LoC and fits this runner's
//          zero-dep-where-applicable philosophy (mulberry32 in
//          generators-runner, Catmull–Rom path in svg-client-runner).
//
// Output shape
// ────────────────────────────────────────────────────────────────────────
// Every LIVE handler returns `{ hash, algorithm, input_byte_length }`.
// `format` accepts `'hex'` (default) or `'base64'` so future per-tool
// pages can toggle output encoding without re-running the hash.
//
// Telemetry contract
// ────────────────────────────────────────────────────────────────────────
// `run()` emits exactly one pair of PRD-09 events per call:
// `tool.run.started` at entry + `tool.run.completed` OR `tool.run.failed`
// at exit. Mirror of generators-runner / svg-client-runner.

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
// Input narrowing helpers — boundary guards.
// ────────────────────────────────────────────────────────────────────────

function asString(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

function requireString(inputs: RunInputs, key: string): string {
  const v = inputs[key];
  if (typeof v !== 'string') {
    throw new ValidationError(`Required input '${key}' must be a string`);
  }
  return v;
}

// ────────────────────────────────────────────────────────────────────────
// Crypto helpers.
// ────────────────────────────────────────────────────────────────────────

const TEXT_ENCODER = new TextEncoder();

function getSubtle(): SubtleCrypto {
  const subtle = (globalThis as { crypto?: { subtle?: SubtleCrypto } }).crypto?.subtle;
  if (!subtle) {
    throw new ValidationError('Web Crypto API (crypto.subtle) is not available in this environment');
  }
  return subtle;
}

// TypeScript 5.7+ tightened Uint8Array variance vs. BufferSource — cast
// at the Web Crypto boundary so call sites stay readable. Mirrors the
// `bs()` helper in encoding_security-runner.
function bs(b: Uint8Array): BufferSource {
  return b as BufferSource;
}

function bytesToHex(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) {
    s += bytes[i]!.toString(16).padStart(2, '0');
  }
  return s;
}

function bytesToBase64(bytes: Uint8Array): string {
  // btoa accepts a binary-string — encode each byte as a code-point.
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
  return btoa(bin);
}

function encodeBytes(bytes: Uint8Array, format: 'hex' | 'base64'): string {
  return format === 'base64' ? bytesToBase64(bytes) : bytesToHex(bytes);
}

function normalizeFormat(v: unknown): 'hex' | 'base64' {
  const s = asString(v, 'hex').toLowerCase();
  if (s === 'base64' || s === 'b64') return 'base64';
  return 'hex';
}

// ────────────────────────────────────────────────────────────────────────
// MD5 — pure-TS impl per RFC 1321 §3.4.
//
// The four auxiliary functions F/G/H/I plus the per-round s-table and
// per-round T-table are reproduced verbatim from RFC 1321 Appendix A.
// State is held in four 32-bit unsigned integers; we keep them as JS
// numbers and force back to uint32 with `>>> 0` after every arithmetic
// op so the high bits don't leak through the Number's 53-bit mantissa.
// ────────────────────────────────────────────────────────────────────────

function md5(input: Uint8Array): Uint8Array {
  // Pre-processing — append the `1` bit (0x80), pad zeros to length ≡ 56 mod 64,
  // then append the 64-bit little-endian length-in-bits.
  const origByteLen = input.length;
  const origBitLen = origByteLen * 8;
  const paddedLen = ((origByteLen + 8) >>> 6) * 64 + 64; // round UP to next 64 after the +9 padding.
  const buf = new Uint8Array(paddedLen);
  buf.set(input);
  buf[origByteLen] = 0x80;
  // 64-bit length, little-endian. We only support inputs < 2^32 bytes (4 GB)
  // which is fine for portal use; everything above that triggers an upstream
  // size cap regardless.
  const lenOffset = paddedLen - 8;
  buf[lenOffset + 0] = origBitLen & 0xff;
  buf[lenOffset + 1] = (origBitLen >>> 8) & 0xff;
  buf[lenOffset + 2] = (origBitLen >>> 16) & 0xff;
  buf[lenOffset + 3] = (origBitLen >>> 24) & 0xff;
  // bytes 4..7 stay zero (length-high-32-bits).

  // RFC 1321 §3.3 — initial state.
  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  // Per-round shift amounts.
  const s = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];

  // Per-round T-table — floor(abs(sin(i+1)) * 2^32). Hard-coded to avoid
  // floating-point drift across JS engines.
  const K = [
    0xd76aa478, 0xe8c7b756, 0x242070db, 0xc1bdceee, 0xf57c0faf, 0x4787c62a, 0xa8304613, 0xfd469501,
    0x698098d8, 0x8b44f7af, 0xffff5bb1, 0x895cd7be, 0x6b901122, 0xfd987193, 0xa679438e, 0x49b40821,
    0xf61e2562, 0xc040b340, 0x265e5a51, 0xe9b6c7aa, 0xd62f105d, 0x02441453, 0xd8a1e681, 0xe7d3fbc8,
    0x21e1cde6, 0xc33707d6, 0xf4d50d87, 0x455a14ed, 0xa9e3e905, 0xfcefa3f8, 0x676f02d9, 0x8d2a4c8a,
    0xfffa3942, 0x8771f681, 0x6d9d6122, 0xfde5380c, 0xa4beea44, 0x4bdecfa9, 0xf6bb4b60, 0xbebfbc70,
    0x289b7ec6, 0xeaa127fa, 0xd4ef3085, 0x04881d05, 0xd9d4d039, 0xe6db99e5, 0x1fa27cf8, 0xc4ac5665,
    0xf4292244, 0x432aff97, 0xab9423a7, 0xfc93a039, 0x655b59c3, 0x8f0ccc92, 0xffeff47d, 0x85845dd1,
    0x6fa87e4f, 0xfe2ce6e0, 0xa3014314, 0x4e0811a1, 0xf7537e82, 0xbd3af235, 0x2ad7d2bb, 0xeb86d391,
  ];

  function leftRotate(x: number, c: number): number {
    return ((x << c) | (x >>> (32 - c))) >>> 0;
  }

  // Process each 64-byte chunk.
  for (let chunk = 0; chunk < paddedLen; chunk += 64) {
    // Decompose chunk into 16 little-endian uint32 words.
    const M = new Array<number>(16);
    for (let i = 0; i < 16; i++) {
      const off = chunk + i * 4;
      M[i] =
        ((buf[off]! | (buf[off + 1]! << 8) | (buf[off + 2]! << 16) | (buf[off + 3]! << 24)) >>>
          0);
    }

    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;

    for (let i = 0; i < 64; i++) {
      let F: number;
      let g: number;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }
      F = (F + A + K[i]! + M[g]!) >>> 0;
      A = D;
      D = C;
      C = B;
      B = (B + leftRotate(F, s[i]!)) >>> 0;
    }

    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  // Output the four state words in little-endian order.
  const out = new Uint8Array(16);
  function writeLE(off: number, v: number): void {
    out[off + 0] = v & 0xff;
    out[off + 1] = (v >>> 8) & 0xff;
    out[off + 2] = (v >>> 16) & 0xff;
    out[off + 3] = (v >>> 24) & 0xff;
  }
  writeLE(0, a0);
  writeLE(4, b0);
  writeLE(8, c0);
  writeLE(12, d0);
  return out;
}

// ────────────────────────────────────────────────────────────────────────
// Algorithm dispatch.
// ────────────────────────────────────────────────────────────────────────

type SubtleAlgo = 'SHA-1' | 'SHA-256' | 'SHA-512';

async function subtleDigest(algo: SubtleAlgo, text: string): Promise<Uint8Array> {
  const bytes = TEXT_ENCODER.encode(text);
  const digest = await getSubtle().digest(algo, bs(bytes));
  return new Uint8Array(digest);
}

function md5Hash(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const format = normalizeFormat(inputs.format);
  const bytes = TEXT_ENCODER.encode(text);
  const digest = md5(bytes);
  return {
    hash: encodeBytes(digest, format),
    algorithm: 'MD5',
    format,
    input_byte_length: bytes.length,
  };
}

async function sha1Hash(inputs: RunInputs): Promise<RunOutputs> {
  const text = requireString(inputs, 'text');
  const format = normalizeFormat(inputs.format);
  const digest = await subtleDigest('SHA-1', text);
  return {
    hash: encodeBytes(digest, format),
    algorithm: 'SHA-1',
    format,
    input_byte_length: TEXT_ENCODER.encode(text).length,
  };
}

async function sha256Hash(inputs: RunInputs): Promise<RunOutputs> {
  const text = requireString(inputs, 'text');
  const format = normalizeFormat(inputs.format);
  const digest = await subtleDigest('SHA-256', text);
  return {
    hash: encodeBytes(digest, format),
    algorithm: 'SHA-256',
    format,
    input_byte_length: TEXT_ENCODER.encode(text).length,
  };
}

async function sha512Hash(inputs: RunInputs): Promise<RunOutputs> {
  const text = requireString(inputs, 'text');
  const format = normalizeFormat(inputs.format);
  const digest = await subtleDigest('SHA-512', text);
  return {
    hash: encodeBytes(digest, format),
    algorithm: 'SHA-512',
    format,
    input_byte_length: TEXT_ENCODER.encode(text).length,
  };
}

// ────────────────────────────────────────────────────────────────────────
// Tool dispatch map.
// ────────────────────────────────────────────────────────────────────────

type ToolHandler = (inputs: RunInputs) => RunOutputs | Promise<RunOutputs>;

const HANDLERS: Record<string, ToolHandler> = {
  'encoding_security.md5_hash': md5Hash,
  'encoding_security.sha1_hash': sha1Hash,
  'encoding_security.sha256_hash': sha256Hash,
  'encoding_security.sha512_hash': sha512Hash,
};

/** Inventory `tool_id`s this runner is responsible for. Used by tests to
 *  detect drift against TOOLS_INVENTORY.json (where `runner_key: hash-generator`). */
export const HASH_GENERATOR_TOOL_IDS: readonly string[] = Object.freeze(Object.keys(HANDLERS));

// Re-export internals for unit tests (drift-floor + MD5 conformance vectors).
export { md5 as __md5ForTests };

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

const RUNNER_KEY = 'hash-generator';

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
      errorMessage: `hash-generator does not handle tool '${toolId}'`,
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
    const outputs = await handler(opts.inputs);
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

export const hashGeneratorRunner: RunnerModule = {
  key: RUNNER_KEY,
  categories: Object.freeze(['encoding_security']),
  run,
};

export default hashGeneratorRunner;
