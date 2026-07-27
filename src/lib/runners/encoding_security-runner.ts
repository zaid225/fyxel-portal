// Encoding & Security category runner (RUNNER-encoding_security-runner — phase-5).
//
// Responsibilities
// ────────────────────────────────────────────────────────────────────────
// Implements the 37 encoding_security-category tools listed in
// `planning/TOOLS_INVENTORY.json#tools[?category_id=='encoding_security']`.
// Every tool dispatches to a pure-TS handler in this module — no network
// calls. Web Crypto (`crypto.subtle.*`) is the only "external" surface and
// is available in modern browsers + Cloudflare Workers + Node 18+, so a
// future hybrid-mode dispatcher (PRD-29 sketch) can reuse the same module.
//
// Library-gated tools (NOT_IMPLEMENTED on entry)
// ────────────────────────────────────────────────────────────────────────
// 5 tools genuinely need a JS library that we don't want to pull into the
// portal bundle until their per-tool UI page lands. Each NOT_IMPLEMENTED
// message names the specific library so the follow-up TOOL-* task can
// grep + `pnpm add`:
//
//   - `encoding_security.md5_hash`        — needs `spark-md5` (Web Crypto
//                                            deliberately excludes MD5; a
//                                            pure-JS impl is ~300 LoC and
//                                            best owned by the per-tool task)
//   - `encoding_security.uuid_v5_generator` — needs `uuid` (v5 is HMAC-SHA1
//                                              over namespace+name; a tiny
//                                              impl is feasible but the
//                                              `uuid` package is the canonical
//                                              source)
//   - `encoding_security.bcrypt_hash`     — needs `bcryptjs` (~30 KB; bcrypt
//                                            cost is a UX concern owned by
//                                            the per-tool page)
//   - `encoding_security.bip39_passphrase` — needs `bip39` (BIP-39 wordlist
//                                             is a 60-KB payload not worth
//                                             shipping in the runner chunk)
//   - `encoding_security.pdf_signature_check` — needs server-side PDF parse
//                                                (`pdf-lib` + signature verify);
//                                                inventory marks this P2 +
//                                                may move to backend runner
//
// The general-purpose `hash_generator` dispatches by `algorithm`: SHA-1,
// SHA-256, SHA-384, SHA-512 ship LIVE via Web Crypto; an `md5` selection
// returns NOT_IMPLEMENTED with the same `spark-md5` sentinel.
//
// Library-FREE secure-random tools
// ────────────────────────────────────────────────────────────────────────
// `ulid_generator` and `uuid_v4_generator` use `crypto.getRandomValues` /
// `crypto.randomUUID` directly — no library needed. AES-GCM and RSA use
// `crypto.subtle.*` directly. TOTP uses `crypto.subtle.sign` over an
// HMAC-SHA1 key derived from the user's base32 secret.
//
// Why all 37 in one file
// ────────────────────────────────────────────────────────────────────────
// Same rationale as text-runner / json_data-runner: one Vite chunk per
// runner keeps the dispatcher's lazy-import boundary surface flat.
//
// Telemetry contract
// ────────────────────────────────────────────────────────────────────────
// `run()` always emits ONE pair of events: `tool.run.started` at entry
// and either `tool.run.completed` or `tool.run.failed` at exit. Never
// emits both terminal events. Handler exceptions are caught and surface
// as `tool.run.failed` with `errorCode='HANDLER_THREW'`.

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
// Multi-format `string_escape` (light dispatch) reuses the html_entities_*
// handlers that now live in the `string-escape` runner. Importing the
// sibling-runner internals is fine — there is no circular dep because
// `string-escape.ts` only imports from `./types` and `@/lib/telemetry`.
import {
  __htmlEntitiesDecodeForTests as htmlEntitiesDecode,
  __htmlEntitiesEncodeForTests as htmlEntitiesEncode,
} from './string-escape';

// ────────────────────────────────────────────────────────────────────────
// Error sentinels.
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
// Input narrowing helpers.
// ────────────────────────────────────────────────────────────────────────

function asString(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

function asNumber(v: unknown, fallback: number): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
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

// ────────────────────────────────────────────────────────────────────────
// Crypto / encoding helpers.
// ────────────────────────────────────────────────────────────────────────

function getSubtle(): SubtleCrypto {
  const subtle = (globalThis as { crypto?: { subtle?: SubtleCrypto } }).crypto?.subtle;
  if (!subtle) {
    throw new ValidationError('Web Crypto API is not available in this environment');
  }
  return subtle;
}

/**
 * TypeScript 5.7+ tightened `Uint8Array` variance: `Uint8Array<ArrayBufferLike>`
 * is no longer structurally assignable to `BufferSource` (which requires
 * `ArrayBufferView<ArrayBuffer>` specifically). At the Web Crypto boundary
 * we cast through `BufferSource` so the call sites stay readable.
 */
function bs(b: Uint8Array): BufferSource {
  return b as BufferSource;
}

function getRandomBytes(n: number): Uint8Array {
  const out = new Uint8Array(n);
  const cryptoObj = (globalThis as { crypto?: Crypto }).crypto;
  if (!cryptoObj?.getRandomValues) {
    throw new ValidationError('crypto.getRandomValues unavailable in this environment');
  }
  cryptoObj.getRandomValues(out);
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) {
    s += bytes[i]!.toString(16).padStart(2, '0');
  }
  return s;
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.replace(/\s+/g, '').replace(/^0x/i, '');
  if (clean.length % 2 !== 0) {
    throw new ValidationError('Hex string must have an even number of characters');
  }
  if (!/^[0-9a-fA-F]*$/.test(clean)) {
    throw new ValidationError('Hex string contains non-hex characters');
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToBase64(bytes: Uint8Array): string {
  // Use binary string + btoa — Web-safe, no Buffer dep.
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]!);
  return btoa(s);
}

function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/\s+/g, '');
  let binary: string;
  try {
    binary = atob(clean);
  } catch {
    throw new ValidationError('Invalid base64 input');
  }
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function base64UrlToBytes(b64u: string): Uint8Array {
  const pad = b64u.length % 4;
  const padded = b64u.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(pad === 0 ? 0 : 4 - pad);
  return base64ToBytes(padded);
}

// RFC 4648 Base32 (uppercase A-Z + 2-7).
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function bytesToBase32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i]!;
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 0x1f];
      bits -= 5;
    }
  }
  if (bits > 0) {
    out += BASE32_ALPHABET[(value << (5 - bits)) & 0x1f];
  }
  while (out.length % 8 !== 0) out += '=';
  return out;
}

function base32ToBytes(s: string): Uint8Array {
  const clean = s.toUpperCase().replace(/=+$/, '').replace(/\s+/g, '');
  if (!/^[A-Z2-7]*$/.test(clean)) {
    throw new ValidationError('Invalid base32 input');
  }
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]!);
    if (idx === -1) throw new ValidationError('Invalid base32 character');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

// Bitcoin Base58.
const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

function bytesToBase58(bytes: Uint8Array): string {
  if (bytes.length === 0) return '';
  // Leading zeros become '1's.
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros++;

  // Convert byte array to BigInt and then to base58.
  let n = 0n;
  for (let i = 0; i < bytes.length; i++) {
    n = (n << 8n) | BigInt(bytes[i]!);
  }
  let s = '';
  while (n > 0n) {
    const r = Number(n % 58n);
    n /= 58n;
    s = BASE58_ALPHABET[r] + s;
  }
  return '1'.repeat(zeros) + s;
}

function base58ToBytes(s: string): Uint8Array {
  if (s === '') return new Uint8Array();
  let zeros = 0;
  while (zeros < s.length && s[zeros] === '1') zeros++;
  let n = 0n;
  for (let i = 0; i < s.length; i++) {
    const idx = BASE58_ALPHABET.indexOf(s[i]!);
    if (idx === -1) throw new ValidationError('Invalid base58 character');
    n = n * 58n + BigInt(idx);
  }
  const buf: number[] = [];
  while (n > 0n) {
    buf.unshift(Number(n & 0xffn));
    n >>= 8n;
  }
  const out = new Uint8Array(zeros + buf.length);
  for (let i = 0; i < buf.length; i++) out[zeros + i] = buf[i]!;
  return out;
}

const TEXT_ENCODER = new TextEncoder();
const TEXT_DECODER = new TextDecoder();

// ────────────────────────────────────────────────────────────────────────
// Per-tool handlers.
// ────────────────────────────────────────────────────────────────────────

// encoding_security.base64_encode
function base64Encode(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const urlSafe = asBool(inputs.url_safe, false);
  const bytes = TEXT_ENCODER.encode(text);
  const b64 = bytesToBase64(bytes);
  return { text: urlSafe ? b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : b64 };
}

// encoding_security.base64_decode
function base64Decode(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const isUrl = /[-_]/.test(text);
  const bytes = isUrl ? base64UrlToBytes(text) : base64ToBytes(text);
  // Try to decode as UTF-8; if it throws, return hex.
  try {
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return { text: decoded };
  } catch {
    return { text: bytesToHex(bytes), encoding: 'hex', note: 'Input is not valid UTF-8; output is hex of raw bytes' };
  }
}

// encoding_security.url_encode
function urlEncode(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const mode = asString(inputs.mode, 'component');
  let out: string;
  if (mode === 'uri') out = encodeURI(text);
  else out = encodeURIComponent(text);
  return { text: out };
}

// encoding_security.url_decode
function urlDecode(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  try {
    return { text: decodeURIComponent(text) };
  } catch (err) {
    throw new ValidationError(`Invalid URL-encoded input: ${(err as Error).message}`);
  }
}

// html_entities_encode + html_entities_decode were RELOCATED 2026-05-29
// to `fyxel-portal/src/lib/runners/string-escape.ts` per
// `TOOLS_INVENTORY.json#runner_key: string-escape`. The dispatcher
// resolves by `tools.runner_key`, so duplicating handlers here would create
// silent precedence drift — see the header note in string-escape.ts.
// `xml_entity_encode` (no runner_key yet) stays here until inventory adds one.

// encoding_security.jwt_decode (NO signature verification — read-only inspection)
function jwtDecode(inputs: RunInputs): RunOutputs {
  const token = requireString(inputs, 'token');
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new ValidationError('JWT must have 3 dot-separated segments (header.payload.signature)');
  }
  const [headerB64, payloadB64, signatureB64] = parts as [string, string, string];
  let header: unknown;
  let payload: unknown;
  try {
    header = JSON.parse(TEXT_DECODER.decode(base64UrlToBytes(headerB64)));
  } catch (err) {
    throw new ValidationError(`Invalid JWT header: ${(err as Error).message}`);
  }
  try {
    payload = JSON.parse(TEXT_DECODER.decode(base64UrlToBytes(payloadB64)));
  } catch (err) {
    throw new ValidationError(`Invalid JWT payload: ${(err as Error).message}`);
  }
  return {
    header,
    payload,
    signature: signatureB64,
    verified: false,
    note: 'Signature is NOT verified by this tool — use a server-side runner for verification',
  };
}

// Standalone hash tools (md5_hash, sha1_hash, sha256_hash, sha512_hash)
// were RELOCATED 2026-05-29 to `fyxel-portal/src/lib/runners/hash-generator.ts`
// per `TOOLS_INVENTORY.json#runner_key: hash-generator`. The dispatcher
// resolves by `tools.runner_key`, so duplicating handlers here would create
// silent precedence drift — see the header note in hash-generator.ts. The
// `digestHex` helper below is retained for `hash_generator` (the P2 hub
// tool, NOT routed to hash-generator yet) and the `hmac_generator` LIVE
// handler.

async function digestHex(algorithm: 'SHA-1' | 'SHA-256' | 'SHA-384' | 'SHA-512', text: string): Promise<string> {
  const bytes = TEXT_ENCODER.encode(text);
  const digest = await getSubtle().digest(algorithm, bs(bytes));
  return bytesToHex(new Uint8Array(digest));
}

// encoding_security.hash_generator (multi-algorithm dispatch).
async function hashGenerator(inputs: RunInputs): Promise<RunOutputs> {
  const text = requireString(inputs, 'text');
  const algorithm = asString(inputs.algorithm, 'SHA-256').toUpperCase();
  if (algorithm === 'MD5') {
    throw new NotImplementedError(
      "hash_generator MD5 needs 'spark-md5'. Use SHA-1 / SHA-256 / SHA-384 / SHA-512 (Web Crypto) instead.",
    );
  }
  const algMap: Record<string, 'SHA-1' | 'SHA-256' | 'SHA-384' | 'SHA-512'> = {
    'SHA-1': 'SHA-1',
    SHA1: 'SHA-1',
    'SHA-256': 'SHA-256',
    SHA256: 'SHA-256',
    'SHA-384': 'SHA-384',
    SHA384: 'SHA-384',
    'SHA-512': 'SHA-512',
    SHA512: 'SHA-512',
  };
  const canonical = algMap[algorithm];
  if (!canonical) {
    throw new ValidationError(`Unsupported algorithm '${algorithm}'. Use SHA-1/SHA-256/SHA-384/SHA-512.`);
  }
  return { hash: await digestHex(canonical, text), algorithm: canonical };
}

// encoding_security.hmac_generator
async function hmacGenerator(inputs: RunInputs): Promise<RunOutputs> {
  const text = requireString(inputs, 'text');
  const secret = requireString(inputs, 'secret');
  const algorithm = asString(inputs.algorithm, 'SHA-256').toUpperCase();
  const algMap: Record<string, 'SHA-1' | 'SHA-256' | 'SHA-384' | 'SHA-512'> = {
    'SHA-1': 'SHA-1',
    SHA1: 'SHA-1',
    'SHA-256': 'SHA-256',
    SHA256: 'SHA-256',
    'SHA-384': 'SHA-384',
    SHA384: 'SHA-384',
    'SHA-512': 'SHA-512',
    SHA512: 'SHA-512',
  };
  const canonical = algMap[algorithm];
  if (!canonical) {
    throw new ValidationError(`Unsupported HMAC algorithm '${algorithm}'. Use SHA-1/SHA-256/SHA-384/SHA-512.`);
  }
  const subtle = getSubtle();
  const keyBytes = TEXT_ENCODER.encode(secret);
  const key = await subtle.importKey('raw', bs(keyBytes), { name: 'HMAC', hash: canonical }, false, ['sign']);
  const sig = await subtle.sign('HMAC', key, bs(TEXT_ENCODER.encode(text)));
  return { hash: bytesToHex(new Uint8Array(sig)), algorithm: `HMAC-${canonical}` };
}

// encoding_security.bcrypt_hash — LIVE (lazy-imports `bcryptjs` ~80 KB)
//
// Inputs: { password: string (required), cost?: number (4..15, default 10) }.
// Output: { hash, salt, cost, rounds, byte_size }.
// bcrypt is intentionally slow — cost=12 ≈ 300ms in the browser.
async function bcryptHash(inputs: RunInputs): Promise<RunOutputs> {
  const password = requireString(inputs, 'password');
  const costRaw = Number(inputs.cost);
  const cost = Number.isFinite(costRaw)
    ? Math.max(4, Math.min(15, Math.round(costRaw)))
    : 10;

  const mod = await import('bcryptjs');
  const bcrypt = (mod as { default?: unknown }).default ?? mod;
  const hashFn = (bcrypt as {
    hash?: (s: string, c: number) => Promise<string>;
    hashSync?: (s: string, c: number) => string;
  }).hash ?? (bcrypt as { hashSync?: (s: string, c: number) => string }).hashSync;
  if (typeof hashFn !== 'function') {
    throw new NotImplementedError(
      `'bcryptjs' module did not expose a hash function; check the install (got keys: ${Object.keys(mod).join(', ')})`,
    );
  }
  const hash = await Promise.resolve(hashFn(password, cost));
  // bcrypt format: $2a$<cost>$<22-char salt><31-char hash>
  const salt = hash.slice(0, 29);
  return {
    hash,
    salt,
    cost,
    rounds: Math.pow(2, cost),
    byte_size: new TextEncoder().encode(hash).length,
  };
}

// `encoding_security.uuid_v4_generator` previously lived here. As of
// 2026-05-29 it was relocated to `fyxel-portal/src/lib/runners/random-data.ts`
// because the inventory now declares `runner_key: random-data` on that
// entry. The dispatcher resolves by `tools.runner_key`, so a duplicate
// definition here would create silent precedence drift between two
// candidate handlers for the same `tool_id`. The relocated handler
// preserves its exact output shape ({ uuid?, uuids[], count }) so any
// consumer sees no behavior change. The `getRandomBytes` + `bytesToHex`
// helpers in this file stay — `ulid_generator` still uses them.

// encoding_security.uuid_v5_generator — LIVE (lazy-imports `uuid` ~12 KB)
//
// v5 UUID = HMAC-SHA1 over (namespace, name). Same name + namespace ALWAYS
// produces the same UUID — useful for stable IDs derived from a known string
// (e.g. user email, file URL). Standard namespaces (URL, DNS, OID, X500)
// are well-known UUIDs themselves.
//
// Inputs: { name: string (required), namespace?: string (default URL_NAMESPACE,
// or a custom UUID), count?: number (1..50, default 1) }.
// Output: { uuid?, uuids[], count, namespace }.
async function uuidV5Generator(inputs: RunInputs): Promise<RunOutputs> {
  const name = requireString(inputs, 'name');
  const NAMED: Record<string, string> = {
    URL: '6ba7b811-9dad-11d1-80b4-00c04fd430c8',
    DNS: '6ba7b810-9dad-11d1-80b4-00c04fd430c8',
    OID: '6ba7b812-9dad-11d1-80b4-00c04fd430c8',
    X500: '6ba7b814-9dad-11d1-80b4-00c04fd430c8',
  };
  const nsRaw = asString(inputs.namespace, 'URL').trim();
  const namespace = NAMED[nsRaw.toUpperCase()] ?? nsRaw;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(namespace)) {
    throw new ValidationError(
      `Invalid namespace '${nsRaw}' — expected one of URL/DNS/OID/X500 or a valid UUID`,
    );
  }
  const countRaw = Number(inputs.count);
  const count = Number.isFinite(countRaw)
    ? Math.max(1, Math.min(50, Math.round(countRaw)))
    : 1;

  const mod = await import('uuid');
  const v5 = (mod as { v5?: (name: string, namespace: string) => string }).v5;
  if (typeof v5 !== 'function') {
    throw new NotImplementedError(
      `'uuid' module did not expose v5(); check the install (got keys: ${Object.keys(mod).join(', ')})`,
    );
  }

  const uuids: string[] = [];
  for (let i = 0; i < count; i++) {
    // For >1, append the index so each UUID is unique but still deterministic.
    const variant = count === 1 ? name : `${name}#${i}`;
    uuids.push(v5(variant, namespace));
  }

  return {
    uuid: uuids[0] ?? null,
    uuids,
    count,
    namespace,
  };
}

// encoding_security.ulid_generator (RFC-style: 26 chars Crockford base32)
const CROCKFORD_BASE32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

function ulidGenerator(inputs: RunInputs): RunOutputs {
  const count = Math.max(1, Math.min(1000, Math.floor(asNumber(inputs.count, 1))));
  const ulids: string[] = [];
  for (let i = 0; i < count; i++) {
    const now = Date.now();
    // Encode 48-bit timestamp into 10 chars.
    let timePart = '';
    let ts = now;
    for (let j = 9; j >= 0; j--) {
      timePart = CROCKFORD_BASE32[ts % 32] + timePart;
      ts = Math.floor(ts / 32);
    }
    // 16-char random part (80 bits).
    const rand = getRandomBytes(10);
    let randPart = '';
    let buf = 0n;
    for (let j = 0; j < rand.length; j++) buf = (buf << 8n) | BigInt(rand[j]!);
    for (let j = 15; j >= 0; j--) {
      randPart = CROCKFORD_BASE32[Number(buf & 31n)] + randPart;
      buf >>= 5n;
    }
    ulids.push(timePart + randPart);
  }
  return count === 1 ? { ulid: ulids[0], ulids } : { ulids, count };
}

// encoding_security.password_generator
const PASSWORD_CHARSETS = {
  lower: 'abcdefghijklmnopqrstuvwxyz',
  upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  numbers: '0123456789',
  symbols: '!@#$%^&*()-_=+[]{};:,.<>?',
};

function passwordGenerator(inputs: RunInputs): RunOutputs {
  const length = Math.max(4, Math.min(256, Math.floor(asNumber(inputs.length, 16))));
  const useUpper = asBool(inputs.uppercase, true);
  const useNumbers = asBool(inputs.numbers, true);
  const useSymbols = asBool(inputs.symbols, false);
  let alphabet = PASSWORD_CHARSETS.lower;
  if (useUpper) alphabet += PASSWORD_CHARSETS.upper;
  if (useNumbers) alphabet += PASSWORD_CHARSETS.numbers;
  if (useSymbols) alphabet += PASSWORD_CHARSETS.symbols;
  if (alphabet.length === 0) {
    throw new ValidationError('At least one character class must be enabled');
  }
  // Use rejection sampling against the largest multiple of |alphabet| ≤ 256.
  const max = Math.floor(256 / alphabet.length) * alphabet.length;
  const out: string[] = [];
  while (out.length < length) {
    const buf = getRandomBytes(length * 2);
    for (let i = 0; i < buf.length && out.length < length; i++) {
      const b = buf[i]!;
      if (b < max) out.push(alphabet[b % alphabet.length]!);
    }
  }
  return { password: out.join('') };
}

// encoding_security.password_strength_checker (LIVE simple heuristic; zxcvbn-tier scoring is a follow-up)
function passwordStrengthChecker(inputs: RunInputs): RunOutputs {
  const password = requireString(inputs, 'password');
  let score = 0;
  const feedback: string[] = [];
  if (password.length >= 8) score++;
  else feedback.push('Use at least 8 characters');
  if (password.length >= 12) score++;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score++;
  else feedback.push('Mix uppercase and lowercase letters');
  if (/\d/.test(password)) score++;
  else feedback.push('Add at least one digit');
  if (/[^A-Za-z0-9]/.test(password)) score++;
  else feedback.push('Add at least one symbol');
  // Common-pattern penalty.
  if (/^(password|qwerty|admin|letmein|welcome)/i.test(password)) {
    score = Math.max(0, score - 2);
    feedback.push('Avoid common passwords');
  }
  // Length is a hard gate, not just a bonus point: character variety alone let
  // a 4-char password ("Ab1!") score 3 → "Strong" while the feedback list
  // simultaneously said "Use at least 8 characters". Cap short passwords at
  // Weak regardless of composition.
  const finalScore = password.length < 8 ? Math.min(1, score) : Math.min(4, score);
  const label = ['Very weak', 'Weak', 'Fair', 'Strong', 'Very strong'][finalScore]!;
  return {
    score: finalScore,
    label,
    length: password.length,
    feedback,
    note: 'Heuristic scorer. For zxcvbn-tier analysis the per-tool page will swap in the library.',
  };
}

// encoding_security.binary_to_text
function binaryToText(inputs: RunInputs): RunOutputs {
  const mode = asString(inputs.mode, 'decode'); // 'encode' = text→binary; 'decode' = binary→text
  if (mode === 'encode') {
    const text = requireString(inputs, 'text');
    const bytes = TEXT_ENCODER.encode(text);
    let out = '';
    for (let i = 0; i < bytes.length; i++) {
      if (i > 0) out += ' ';
      out += bytes[i]!.toString(2).padStart(8, '0');
    }
    return { text: out };
  }
  const binary = requireString(inputs, 'binary');
  const clean = binary.replace(/\s+/g, '');
  if (!/^[01]+$/.test(clean)) {
    throw new ValidationError('Binary input must contain only 0 and 1');
  }
  if (clean.length % 8 !== 0) {
    throw new ValidationError('Binary input length must be a multiple of 8');
  }
  const bytes = new Uint8Array(clean.length / 8);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(clean.slice(i * 8, i * 8 + 8), 2);
  }
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) };
  } catch {
    return { text: bytesToHex(bytes), encoding: 'hex', note: 'Bytes are not valid UTF-8; output is hex' };
  }
}

// encoding_security.hex_encode
function hexEncode(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const separator = asString(inputs.separator, '');
  const bytes = TEXT_ENCODER.encode(text);
  if (separator === '') return { text: bytesToHex(bytes) };
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i++) parts.push(bytes[i]!.toString(16).padStart(2, '0'));
  return { text: parts.join(separator) };
}

// encoding_security.hex_decode
function hexDecode(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const bytes = hexToBytes(text);
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) };
  } catch {
    return { text: bytesToHex(bytes), encoding: 'hex', note: 'Bytes are not valid UTF-8; output is hex' };
  }
}

// encoding_security.ascii_to_hex
function asciiToHex(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  // ASCII strict: code points must be ≤ 127.
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) > 127) {
      throw new ValidationError(`Non-ASCII character at position ${i} (use hex_encode for full Unicode)`);
    }
  }
  let out = '';
  for (let i = 0; i < text.length; i++) {
    if (i > 0) out += ' ';
    out += text.charCodeAt(i).toString(16).padStart(2, '0');
  }
  return { hex: out };
}

// encoding_security.morse_decode (LIVE — encoder is in text-runner; decoder lives here per inventory)
const MORSE_MAP_ENCODE: Record<string, string> = {
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....',
  I: '..', J: '.---', K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.',
  Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-',
  Y: '-.--', Z: '--..',
  '0': '-----', '1': '.----', '2': '..---', '3': '...--', '4': '....-',
  '5': '.....', '6': '-....', '7': '--...', '8': '---..', '9': '----.',
  '.': '.-.-.-', ',': '--..--', '?': '..--..', "'": '.----.', '!': '-.-.--',
  '/': '-..-.', '(': '-.--.', ')': '-.--.-', '&': '.-...', ':': '---...',
  ';': '-.-.-.', '=': '-...-', '+': '.-.-.', '-': '-....-', '_': '..--.-',
  '"': '.-..-.', '$': '...-..-', '@': '.--.-.',
};

const MORSE_MAP_DECODE: Record<string, string> = (() => {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(MORSE_MAP_ENCODE)) out[v] = k;
  return out;
})();

function morseDecode(inputs: RunInputs): RunOutputs {
  const morse = requireString(inputs, 'morse');
  // Word separator is ` / ` (slash with spaces); letter separator is whitespace.
  const words = morse.trim().split(/\s*\/\s*/);
  const decodedWords = words.map((word) =>
    word
      .split(/\s+/)
      .filter(Boolean)
      .map((code) => MORSE_MAP_DECODE[code] ?? '?')
      .join(''),
  );
  return { text: decodedWords.join(' ') };
}

// encoding_security.rot13_cipher
function rot13Cipher(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const shift = Math.floor(asNumber(inputs.shift, 13)) % 26;
  return { text: shiftAlpha(text, shift) };
}

// encoding_security.caesar_cipher
function caesarCipher(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const shift = Math.floor(asNumber(inputs.shift, 3));
  const mode = asString(inputs.mode, 'encode');
  return { text: shiftAlpha(text, mode === 'decode' ? -shift : shift) };
}

function shiftAlpha(text: string, shift: number): string {
  const s = ((shift % 26) + 26) % 26;
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c >= 65 && c <= 90) out += String.fromCharCode(((c - 65 + s) % 26) + 65);
    else if (c >= 97 && c <= 122) out += String.fromCharCode(((c - 97 + s) % 26) + 97);
    else out += text[i];
  }
  return out;
}

// encoding_security.aes_encrypt — AES-GCM, PBKDF2-derived key, envelope: salt(16) || iv(12) || ciphertext+tag.
async function aesEncrypt(inputs: RunInputs): Promise<RunOutputs> {
  const text = requireString(inputs, 'text');
  const password = requireString(inputs, 'key');
  const subtle = getSubtle();
  const salt = getRandomBytes(16);
  const iv = getRandomBytes(12);
  const baseKey = await subtle.importKey('raw', bs(TEXT_ENCODER.encode(password)), 'PBKDF2', false, ['deriveKey']);
  const aesKey = await subtle.deriveKey(
    { name: 'PBKDF2', salt: bs(salt), iterations: 100_000, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt'],
  );
  const cipher = await subtle.encrypt({ name: 'AES-GCM', iv: bs(iv) }, aesKey, bs(TEXT_ENCODER.encode(text)));
  const envelope = new Uint8Array(salt.length + iv.length + cipher.byteLength);
  envelope.set(salt, 0);
  envelope.set(iv, salt.length);
  envelope.set(new Uint8Array(cipher), salt.length + iv.length);
  return { ciphertext: bytesToBase64(envelope), algorithm: 'AES-GCM-256/PBKDF2-100k' };
}

// encoding_security.aes_decrypt
async function aesDecrypt(inputs: RunInputs): Promise<RunOutputs> {
  const ciphertext = requireString(inputs, 'ciphertext');
  const password = requireString(inputs, 'key');
  const envelope = base64ToBytes(ciphertext);
  if (envelope.length < 16 + 12 + 16) {
    throw new ValidationError('Ciphertext envelope is too short to contain salt + iv + tag');
  }
  const salt = envelope.slice(0, 16);
  const iv = envelope.slice(16, 28);
  const cipher = envelope.slice(28);
  const subtle = getSubtle();
  const baseKey = await subtle.importKey('raw', bs(TEXT_ENCODER.encode(password)), 'PBKDF2', false, ['deriveKey']);
  const aesKey = await subtle.deriveKey(
    { name: 'PBKDF2', salt: bs(salt), iterations: 100_000, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt'],
  );
  let plain: ArrayBuffer;
  try {
    plain = await subtle.decrypt({ name: 'AES-GCM', iv: bs(iv) }, aesKey, bs(cipher));
  } catch {
    throw new ValidationError('AES decryption failed (wrong key or corrupted ciphertext)');
  }
  return { text: TEXT_DECODER.decode(plain) };
}

// encoding_security.bip39_passphrase — LIVE (lazy-imports `bip39` ~80 KB)
//
// Generates a BIP-39 mnemonic phrase (the human-readable seed format used
// by hardware wallets like Ledger/Trezor and software wallets like
// MetaMask). The phrase encodes a cryptographically secure random seed —
// same phrase always generates the same wallet, so it's the canonical
// backup format.
//
// Inputs: { strength?: 128|160|192|224|256 (default 128 → 12 words),
//           passphrase?: string (optional 25th-word salt for the
//             derived seed only — does NOT change the mnemonic itself) }.
// Output: { mnemonic, word_count, entropy_bits, entropy_hex, seed_hex }.
//
// Word counts: 128 bits = 12 words, 160 = 15, 192 = 18, 224 = 21, 256 = 24.
async function bip39Passphrase(inputs: RunInputs): Promise<RunOutputs> {
  const strengthRaw = Number(inputs.strength);
  const ALLOWED_STRENGTHS = [128, 160, 192, 224, 256] as const;
  const strength = (ALLOWED_STRENGTHS as readonly number[]).includes(strengthRaw)
    ? (strengthRaw as 128 | 160 | 192 | 224 | 256)
    : 128;
  const passphrase = asString(inputs.passphrase, '');

  const mod = await import('bip39');
  const generateMnemonic = (mod as { generateMnemonic?: (strength: number) => string }).generateMnemonic;
  const mnemonicToEntropy = (mod as { mnemonicToEntropy?: (m: string) => string }).mnemonicToEntropy;
  const mnemonicToSeedSync = (mod as { mnemonicToSeedSync?: (m: string, p?: string) => { toString: (enc: string) => string } }).mnemonicToSeedSync;
  if (typeof generateMnemonic !== 'function') {
    throw new NotImplementedError(
      `'bip39' module did not expose generateMnemonic(); check the install (got keys: ${Object.keys(mod).join(', ')})`,
    );
  }

  const mnemonic = generateMnemonic(strength);
  const wordCount = mnemonic.split(/\s+/).filter(Boolean).length;
  const entropyHex = typeof mnemonicToEntropy === 'function' ? mnemonicToEntropy(mnemonic) : '';
  const seedBuffer = typeof mnemonicToSeedSync === 'function' ? mnemonicToSeedSync(mnemonic, passphrase) : null;
  const seedHex = seedBuffer && typeof seedBuffer.toString === 'function' ? seedBuffer.toString('hex') : '';

  return {
    mnemonic,
    word_count: wordCount,
    entropy_bits: strength,
    entropy_hex: entropyHex,
    seed_hex: seedHex,
  };
}

// encoding_security.rsa_keypair_generator
async function rsaKeypairGenerator(inputs: RunInputs): Promise<RunOutputs> {
  const sizeRaw = asString(inputs.size, '2048').replace(/[^0-9]/g, '');
  const size = Number(sizeRaw) || 2048;
  if (![1024, 2048, 3072, 4096].includes(size)) {
    throw new ValidationError(`Unsupported RSA size '${sizeRaw}'. Use 1024 / 2048 / 3072 / 4096.`);
  }
  const subtle = getSubtle();
  const pair = await subtle.generateKey(
    {
      name: 'RSA-OAEP',
      modulusLength: size,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['encrypt', 'decrypt'],
  );
  const pubSpki = await subtle.exportKey('spki', pair.publicKey);
  const privPkcs8 = await subtle.exportKey('pkcs8', pair.privateKey);
  return {
    public_key_pem: toPem(new Uint8Array(pubSpki), 'PUBLIC KEY'),
    private_key_pem: toPem(new Uint8Array(privPkcs8), 'PRIVATE KEY'),
    size,
    algorithm: 'RSA-OAEP-SHA256',
  };
}

function toPem(bytes: Uint8Array, label: string): string {
  const b64 = bytesToBase64(bytes);
  const lines: string[] = [];
  for (let i = 0; i < b64.length; i += 64) lines.push(b64.slice(i, i + 64));
  return `-----BEGIN ${label}-----\n${lines.join('\n')}\n-----END ${label}-----`;
}

// encoding_security.otp_generator (HOTP/TOTP)
async function otpGenerator(inputs: RunInputs): Promise<RunOutputs> {
  const secret = requireString(inputs, 'secret');
  const type = asString(inputs.type, 'totp').toLowerCase();
  const digits = Math.max(6, Math.min(8, Math.floor(asNumber(inputs.digits, 6))));
  const stepSec = Math.max(15, Math.min(120, Math.floor(asNumber(inputs.period, 30))));
  const counterIn = asNumber(inputs.counter, NaN);

  let counter: number;
  if (type === 'hotp') {
    if (!Number.isFinite(counterIn)) {
      throw new ValidationError("HOTP requires a numeric 'counter' input");
    }
    counter = counterIn;
  } else if (type === 'totp') {
    counter = Math.floor(Date.now() / 1000 / stepSec);
  } else {
    throw new ValidationError(`Unsupported OTP type '${type}'. Use 'totp' or 'hotp'.`);
  }

  // Counter → 8-byte big-endian.
  const counterBytes = new Uint8Array(8);
  let c = BigInt(counter);
  for (let i = 7; i >= 0; i--) {
    counterBytes[i] = Number(c & 0xffn);
    c >>= 8n;
  }
  const keyBytes = base32ToBytes(secret.replace(/\s+/g, ''));
  const subtle = getSubtle();
  const key = await subtle.importKey('raw', bs(keyBytes), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const hmac = new Uint8Array(await subtle.sign('HMAC', key, bs(counterBytes)));
  // RFC 4226 dynamic truncation.
  const offset = hmac[hmac.length - 1]! & 0x0f;
  const code =
    ((hmac[offset]! & 0x7f) << 24) |
    ((hmac[offset + 1]! & 0xff) << 16) |
    ((hmac[offset + 2]! & 0xff) << 8) |
    (hmac[offset + 3]! & 0xff);
  const modulus = 10 ** digits;
  const otp = (code % modulus).toString().padStart(digits, '0');
  return { code: otp, type, digits, counter };
}

// encoding_security.pdf_signature_check — implemented below near dispatch (magic-byte check).

// encoding_security.string_escape (light dispatch — full per-format coverage lives in the text-runner string-escape hub task)
function stringEscape(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const format = asString(inputs.format, 'json');
  const mode = asString(inputs.mode, 'escape');
  if (mode !== 'escape' && mode !== 'unescape') {
    throw new ValidationError(`mode must be 'escape' or 'unescape'`);
  }
  if (format === 'json') {
    if (mode === 'escape') return { text: JSON.stringify(text).slice(1, -1) };
    try {
      return { text: JSON.parse(`"${text}"`) };
    } catch {
      throw new ValidationError('Input is not a valid JSON-escaped string');
    }
  }
  if (format === 'html') {
    if (mode === 'escape') return htmlEntitiesEncode({ text });
    return htmlEntitiesDecode({ text });
  }
  if (format === 'url') {
    if (mode === 'escape') return { text: encodeURIComponent(text) };
    try {
      return { text: decodeURIComponent(text) };
    } catch (err) {
      throw new ValidationError(`Invalid URL-escaped input: ${(err as Error).message}`);
    }
  }
  throw new ValidationError(`Unsupported format '${format}'. Use json/html/url.`);
}

// encoding_security.base32_encode
function base32Encode(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const mode = asString(inputs.mode, 'encode');
  if (mode === 'decode') {
    const bytes = base32ToBytes(text);
    try {
      return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) };
    } catch {
      return { text: bytesToHex(bytes), encoding: 'hex', note: 'Bytes are not valid UTF-8; output is hex' };
    }
  }
  return { text: bytesToBase32(TEXT_ENCODER.encode(text)) };
}

// encoding_security.base58_encode
function base58Encode(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const mode = asString(inputs.mode, 'encode');
  if (mode === 'decode') {
    const bytes = base58ToBytes(text);
    try {
      return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) };
    } catch {
      return { text: bytesToHex(bytes), encoding: 'hex', note: 'Bytes are not valid UTF-8; output is hex' };
    }
  }
  return { text: bytesToBase58(TEXT_ENCODER.encode(text)) };
}

// encoding_security.xml_entity_encode
const XML_ENTITY_MAP_ENCODE: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};
const XML_ENTITY_MAP_DECODE: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

function xmlEntityEncode(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const mode = asString(inputs.mode, 'encode');
  if (mode === 'decode') {
    const out = text.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (_, body: string) => {
      if (body[0] === '#') {
        const isHex = body[1] === 'x' || body[1] === 'X';
        const num = parseInt(body.slice(isHex ? 2 : 1), isHex ? 16 : 10);
        if (!Number.isFinite(num) || num < 0 || num > 0x10ffff) return _;
        return String.fromCodePoint(num);
      }
      return XML_ENTITY_MAP_DECODE[body] ?? _;
    });
    return { text: out };
  }
  return { text: text.replace(/[&<>"']/g, (c) => XML_ENTITY_MAP_ENCODE[c]!) };
}

// encoding_security.credit_card_validator — Luhn check, no network.
function creditCardValidator(inputs: RunInputs): RunOutputs {
  const number = requireString(inputs, 'number').replace(/[\s-]/g, '');
  if (!/^\d{12,19}$/.test(number)) {
    return { valid: false, reason: 'Card number must be 12-19 digits (spaces/dashes ignored)' };
  }
  let sum = 0;
  let alt = false;
  for (let i = number.length - 1; i >= 0; i--) {
    let d = number.charCodeAt(i) - 48;
    if (alt) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    alt = !alt;
  }
  const valid = sum % 10 === 0;
  const brand = detectCardBrand(number);
  return { valid, brand, length: number.length };
}

function detectCardBrand(n: string): string {
  if (/^4\d{12}(\d{3})?(\d{3})?$/.test(n)) return 'Visa';
  if (/^(5[1-5]\d{4}|2(2[2-9]\d{3}|[3-6]\d{4}|7[01]\d{3}|720\d{2}))\d{10}$/.test(n)) return 'Mastercard';
  if (/^3[47]\d{13}$/.test(n)) return 'American Express';
  if (/^(6011|65\d{2}|64[4-9]\d|622\d)\d{12,15}$/.test(n)) return 'Discover';
  if (/^3(0[0-5]|[68]\d)\d{11}$/.test(n)) return 'Diners Club';
  if (/^35(2[89]|[3-8]\d)\d{12}$/.test(n)) return 'JCB';
  return 'Unknown';
}

// ────────────────────────────────────────────────────────────────────────
// pdf_signature_check — read magic bytes + EOF marker from a PDF data URL.
// Validates that the uploaded blob actually is a PDF and surfaces metadata
// from the structural header. Pure-JS — no pdf-lib required.
// ────────────────────────────────────────────────────────────────────────
function pdfSignatureCheck(inputs: RunInputs): RunOutputs {
  const dataUrl = (typeof inputs.pdf === 'string' ? inputs.pdf
    : typeof inputs.file === 'string' ? inputs.file
    : typeof inputs.data === 'string' ? inputs.data
    : '');
  // Use ValidationError (not raw Error) so these classify as VALIDATION_FAILED,
  // not HANDLER_THREW — consistent with every other handler + correct telemetry.
  if (!dataUrl) throw new ValidationError(`Upload a PDF (data URL).`);
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) throw new ValidationError(`Invalid data URL.`);
  const base64 = dataUrl.slice(commaIdx + 1);
  let bytes: Uint8Array;
  try {
    const bin = typeof atob === 'function' ? atob(base64) : Buffer.from(base64, 'base64').toString('binary');
    bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  } catch (e) {
    throw new ValidationError(`Failed to decode base64: ${e instanceof Error ? e.message : String(e)}`);
  }
  // PDF header: %PDF-X.Y (4-8 bytes)
  const head = Array.from(bytes.slice(0, 8)).map((b) => String.fromCharCode(b)).join('');
  const hasMagic = head.startsWith('%PDF-');
  let version: string | null = null;
  if (hasMagic) {
    const m = head.match(/%PDF-(\d+\.\d+)/);
    if (m) version = m[1]!;
  }
  // EOF marker
  const tail = Array.from(bytes.slice(Math.max(0, bytes.length - 32))).map((b) => String.fromCharCode(b)).join('');
  const hasEof = tail.includes('%%EOF');
  // Check for binary marker (% followed by 4 bytes ≥ 0x80 in first 1KB)
  const head1k = bytes.slice(0, Math.min(1024, bytes.length));
  let hasBinaryMarker = false;
  for (let i = 0; i < head1k.length - 5; i++) {
    if (head1k[i] === 0x25 && head1k[i + 1]! >= 0x80 && head1k[i + 2]! >= 0x80 && head1k[i + 3]! >= 0x80 && head1k[i + 4]! >= 0x80) {
      hasBinaryMarker = true; break;
    }
  }
  // Encryption hint: scan for /Encrypt dictionary in first 4KB
  const head4kStr = Array.from(bytes.slice(0, Math.min(4096, bytes.length))).map((b) => String.fromCharCode(b)).join('');
  const isEncrypted = head4kStr.includes('/Encrypt') && head4kStr.includes('<<');
  return {
    valid: hasMagic && hasEof,
    has_magic_bytes: hasMagic,
    has_eof_marker: hasEof,
    has_binary_marker: hasBinaryMarker,
    version,
    file_size_bytes: bytes.length,
    is_encrypted_hint: isEncrypted,
    header_preview: head,
    summary: hasMagic && hasEof
      ? `Valid PDF ${version ?? ''} (${Math.round(bytes.length / 1024)} KB)${isEncrypted ? ' — encrypted' : ''}`
      : `Not a valid PDF — missing ${!hasMagic ? '%PDF- header' : '%%EOF marker'}`,
  };
}

// ────────────────────────────────────────────────────────────────────────
// Tool dispatch map.
// ────────────────────────────────────────────────────────────────────────

type ToolHandler = (inputs: RunInputs) => RunOutputs | Promise<RunOutputs>;

const HANDLERS: Record<string, ToolHandler> = {
  'encoding_security.base64_encode': base64Encode,
  'encoding_security.base64_decode': base64Decode,
  'encoding_security.url_encode': urlEncode,
  'encoding_security.url_decode': urlDecode,
  // html_entities_encode / html_entities_decode relocated to
  // `string-escape` runner (2026-05-29) per inventory `runner_key`.
  'encoding_security.jwt_decode': jwtDecode,
  // md5_hash / sha1_hash / sha256_hash / sha512_hash relocated to
  // `hash-generator` runner (2026-05-29) per inventory `runner_key`.
  'encoding_security.hmac_generator': hmacGenerator,
  'encoding_security.bcrypt_hash': bcryptHash,
  // uuid_v4_generator relocated to `random-data` runner (2026-05-29) per
  // inventory `runner_key`. uuid_v5 stays here until it gets a runner_key.
  'encoding_security.uuid_v5_generator': uuidV5Generator,
  'encoding_security.ulid_generator': ulidGenerator,
  'encoding_security.password_generator': passwordGenerator,
  'encoding_security.password_strength_checker': passwordStrengthChecker,
  'encoding_security.binary_to_text': binaryToText,
  'encoding_security.hex_encode': hexEncode,
  'encoding_security.hex_decode': hexDecode,
  'encoding_security.ascii_to_hex': asciiToHex,
  'encoding_security.morse_decode': morseDecode,
  'encoding_security.rot13_cipher': rot13Cipher,
  'encoding_security.caesar_cipher': caesarCipher,
  'encoding_security.aes_encrypt': aesEncrypt,
  'encoding_security.aes_decrypt': aesDecrypt,
  'encoding_security.bip39_passphrase': bip39Passphrase,
  'encoding_security.rsa_keypair_generator': rsaKeypairGenerator,
  'encoding_security.otp_generator': otpGenerator,
  'encoding_security.pdf_signature_check': pdfSignatureCheck,
  'encoding_security.hash_generator': hashGenerator,
  'encoding_security.string_escape': stringEscape,
  'encoding_security.base32_encode': base32Encode,
  'encoding_security.base58_encode': base58Encode,
  'encoding_security.xml_entity_encode': xmlEntityEncode,
  'encoding_security.credit_card_validator': creditCardValidator,
};

/** Inventory-drift floor — see also the test in `__tests__/encoding_security-runner.test.ts`. */
export const ENCODING_SECURITY_RUNNER_TOOL_IDS: readonly string[] = Object.freeze(Object.keys(HANDLERS));

// ────────────────────────────────────────────────────────────────────────
// Public dispatch entrypoint.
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

const RUNNER_KEY = 'encoding_security-runner';

/**
 * Execute an encoding_security-category tool. See module header for the
 * telemetry contract. Handlers are sync OR async — await the result so
 * Web Crypto operations integrate uniformly.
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
      errorMessage: `encoding_security-runner does not handle tool '${toolId}'`,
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

export const encodingSecurityRunner: RunnerModule = {
  key: RUNNER_KEY,
  categories: Object.freeze(['encoding_security']),
  run,
};

export default encodingSecurityRunner;
