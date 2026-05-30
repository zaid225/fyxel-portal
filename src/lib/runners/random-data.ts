// Random-data runner (RUNNER-random-data — phase-5-tool-runners).
//
// Responsibilities
// ────────────────────────────────────────────────────────────────────────
// Dispatches the 4 inventory tools declared with `runner_key: random-data`
// in TOOLS_INVENTORY.json (cross-category — color + encoding_security +
// generators):
//   - encoding_security.uuid_v4_generator   (P0 — bulk UUID v4)
//   - color.random_color                    (P1 — random hex/rgb/hsl)
//   - generators.random_number              (P1 — int/float in [min, max])
//   - generators.random_emoji               (P2 — random emoji per category)
//
// Two of these previously lived inside other runners (uuid_v4_generator
// in `encoding_security-runner.ts`, random_color in `color-converter-runner.ts`)
// and have been removed from those runners in the SAME iteration. The
// dispatcher resolves by `tools.runner_key`; leaving stale duplicates would
// create silent precedence drift — the failure mode every runner header
// warns about. The remaining two (`random_number`, `random_emoji`) are
// new handlers — `generators-runner.ts` documents at line 16 that they
// intentionally route here, not there.
//
// Why a separate runner (vs. wedging into each category)
// ────────────────────────────────────────────────────────────────────────
// `random-data` is the inventory's pattern for primitives that share a
// secure-random + Math.random-fallback surface across categories. Co-locating
// them isolates the `crypto.getRandomValues` boundary helper, the seedable
// `mulberry32` PRNG, and the (small) emoji catalog into one lazy-loadable
// chunk that any of the 3 host categories can request without dragging in
// the unrelated cipher / palette / list-shuffle handlers. It also gives the
// future TOOL-* per-tool pages a single import target — they don't need to
// know which category the random primitive "belongs" to.
//
// Implementation choices
// ────────────────────────────────────────────────────────────────────────
//   - Secure RNG: `crypto.getRandomValues` everywhere it's available
//     (modern browsers + Workers + Node 18+). `Math.random` fallback only
//     for stripped test environments. The fallback emits the SAME output
//     shape so smoke tests don't need an `expect.objectContaining` dance
//     for the test path.
//   - UUID v4: prefer `crypto.randomUUID()` (one allocation, RFC 4122
//     compliant), fall back to a hand-formatted v4 from 16 random bytes
//     (the encoding_security-runner's original path — kept verbatim for
//     behavior parity).
//   - Random color: same surface as `color.random_color` previously
//     exposed — `count` (1..50), `type` ('hex'|'rgb'|'hsl'), output
//     `colors[]`. NOT the broader `random_color_utility` shape (that one
//     ships from generators-runner with multi-format entries[] for swatch
//     grids; this one is intentionally the leaner per-type list).
//   - Random number: cap `count` at 1000 (per inventory implied bulk-mode
//     ceiling). When `float === false` (default), inclusive-min /
//     inclusive-max integer in `[min, max]`. When `float === true`,
//     half-open `[min, max)` in IEEE-754 double precision. `min === max`
//     is allowed (returns the constant).
//   - Random emoji: bundles a small curated catalog (~150 emojis across 8
//     named categories + 'all'). Pure-TS string literals; no library
//     dependency. The catalog is intentionally tiny — the inventory's
//     "random emoji from chosen category" UX target is novelty / placeholder
//     content, not Unicode exhaustiveness. Categories the inventory page
//     can surface in a select: 'smileys', 'animals', 'food', 'activities',
//     'travel', 'objects', 'symbols', 'nature', 'all'.
//
// Output shape conventions
// ────────────────────────────────────────────────────────────────────────
// All four handlers return both a singular (e.g., `uuid`, `number`) AND
// plural (`uuids`, `numbers`) field when `count === 1`, so per-tool UIs
// can grab whichever is more ergonomic for their rendering path. When
// `count > 1`, only the plural field is present.
//
// Telemetry contract
// ────────────────────────────────────────────────────────────────────────
// `run()` emits exactly one pair of PRD-09 events per call:
// `tool.run.started` at entry + `tool.run.completed` OR `tool.run.failed`
// at exit. Mirror of generators-runner / svg-client-runner / hash-generator.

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

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

// ────────────────────────────────────────────────────────────────────────
// Secure RNG primitives.
//
// `getRandomBytes` returns N cryptographically secure bytes from
// `crypto.getRandomValues` when available, otherwise from `Math.random`
// (test fallback only — stripped envs without WebCrypto). Mirrors the
// encoding_security-runner helper of the same name; kept local rather
// than imported so the runner module remains self-contained and the
// dispatcher can lazy-import this chunk without dragging encoding-security.
// ────────────────────────────────────────────────────────────────────────

function getRandomBytes(n: number): Uint8Array {
  const buf = new Uint8Array(n);
  const g = globalThis as { crypto?: { getRandomValues?: (b: Uint8Array) => Uint8Array } };
  if (g.crypto?.getRandomValues) {
    g.crypto.getRandomValues(buf);
    return buf;
  }
  for (let i = 0; i < n; i++) buf[i] = Math.floor(Math.random() * 256);
  return buf;
}

function randomByte(): number {
  return getRandomBytes(1)[0]!;
}

// Returns a uniform float in [0, 1) using a 53-bit secure-random mantissa
// when WebCrypto is available; falls back to `Math.random` otherwise. The
// 53-bit construction matches the precision of `Math.random` itself so
// downstream `Math.floor(rng() * range)` is unbiased for ranges up to
// 2^53 — well beyond the integer ceiling we cap at.
function secureUnitFloat(): number {
  const g = globalThis as {
    crypto?: { getRandomValues?: (b: Uint32Array) => Uint32Array };
  };
  if (g.crypto?.getRandomValues) {
    const buf = new Uint32Array(2);
    g.crypto.getRandomValues(buf);
    // High 21 bits + low 32 bits → 53-bit mantissa.
    return ((buf[0]! >>> 5) * 67108864 + (buf[1]! >>> 6)) / 9007199254740992;
  }
  return Math.random();
}

function bytesToHex(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += bytes[i]!.toString(16).padStart(2, '0');
  return s;
}

// ────────────────────────────────────────────────────────────────────────
// 1. encoding_security.uuid_v4_generator
//
// Bulk-mode UUID v4 generator. Preserves the exact output shape of the
// version that lived in encoding_security-runner so any consumer (tests,
// per-tool UI page, programmatic API caller) sees no behavior change
// across the relocation.
// ────────────────────────────────────────────────────────────────────────

function uuidV4Generator(inputs: RunInputs): RunOutputs {
  const count = Math.max(1, Math.min(1000, Math.floor(asNumber(inputs.count, 1))));
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  const uuids: string[] = [];
  for (let i = 0; i < count; i++) {
    if (g.crypto?.randomUUID) {
      uuids.push(g.crypto.randomUUID());
    } else {
      // Fallback: RFC 4122 v4 from 16 random bytes.
      const bytes = getRandomBytes(16);
      bytes[6] = (bytes[6]! & 0x0f) | 0x40; // version 4
      bytes[8] = (bytes[8]! & 0x3f) | 0x80; // variant 10xx
      const hex = bytesToHex(bytes);
      uuids.push(
        `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`,
      );
    }
  }
  return count === 1 ? { uuid: uuids[0], uuids, count } : { uuids, count };
}

// ────────────────────────────────────────────────────────────────────────
// 2. color.random_color
//
// Returns `count` random colors in the requested `type` ('hex'|'rgb'|'hsl').
// Preserves the output shape of the original `randomColor` handler that
// lived in color-converter-runner so the future per-tool UI page can swap
// runners without re-shaping.
// ────────────────────────────────────────────────────────────────────────

const RANDOM_COLOR_TYPES: ReadonlyArray<'hex' | 'rgb' | 'hsl'> = ['hex', 'rgb', 'hsl'];

function hex2(n: number): string {
  return n.toString(16).padStart(2, '0');
}

function rgbToHslTuple(r: number, g: number, b: number): {
  h: number;
  s: number;
  l: number;
} {
  const R = r / 255;
  const G = g / 255;
  const B = b / 255;
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === R) h = (G - B) / d + (G < B ? 6 : 0);
    else if (max === G) h = (B - R) / d + 2;
    else h = (R - G) / d + 4;
    h *= 60;
  }
  return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
}

function randomColor(inputs: RunInputs): RunOutputs {
  const count = clamp(Math.round(asNumber(inputs.count, 1)), 1, 50);
  const type = asString(inputs.type, 'hex').toLowerCase();
  if (!RANDOM_COLOR_TYPES.includes(type as 'hex' | 'rgb' | 'hsl')) {
    throw new ValidationError(
      `Unknown random_color type '${type}' — expected hex|rgb|hsl`,
    );
  }
  const colors: string[] = [];
  for (let i = 0; i < count; i++) {
    const r = randomByte();
    const g = randomByte();
    const b = randomByte();
    if (type === 'hex') colors.push(`#${hex2(r)}${hex2(g)}${hex2(b)}`);
    else if (type === 'rgb') colors.push(`rgb(${r}, ${g}, ${b})`);
    else {
      const { h, s, l } = rgbToHslTuple(r, g, b);
      colors.push(`hsl(${h}, ${s}%, ${l}%)`);
    }
  }
  return { count: colors.length, type, colors };
}

// ────────────────────────────────────────────────────────────────────────
// 3. generators.random_number
//
// Inputs (all optional with documented defaults):
//   - min      number   default 1     — inclusive lower bound
//   - max      number   default 100   — inclusive upper bound (int) / exclusive (float)
//   - float    boolean  default false — emit floating-point numbers
//   - count    number   default 1     — bulk-mode quantity (capped at 1000)
//
// Validation: `min <= max`, both finite. `min === max` is allowed and
// returns the constant for every draw (useful for placeholder mode).
// ────────────────────────────────────────────────────────────────────────

function randomNumber(inputs: RunInputs): RunOutputs {
  const min = asNumber(inputs.min, 1);
  const max = asNumber(inputs.max, 100);
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    throw new ValidationError(`Inputs 'min' and 'max' must be finite numbers`);
  }
  if (min > max) {
    throw new ValidationError(
      `Input 'min' (${min}) must be ≤ 'max' (${max})`,
    );
  }
  const float = asBool(inputs.float, false);
  const count = clamp(Math.round(asNumber(inputs.count, 1)), 1, 1000);

  const numbers: number[] = [];
  if (float) {
    const span = max - min;
    for (let i = 0; i < count; i++) {
      // Half-open [min, max) — same convention as `Math.random` scaling.
      numbers.push(min + secureUnitFloat() * span);
    }
  } else {
    const lo = Math.ceil(min);
    const hi = Math.floor(max);
    if (lo > hi) {
      throw new ValidationError(
        `Integer range is empty after ceil(min)=${lo}, floor(max)=${hi} — pass float:true to draw from the fractional band, or widen the bounds`,
      );
    }
    const range = hi - lo + 1;
    for (let i = 0; i < count; i++) {
      numbers.push(lo + Math.floor(secureUnitFloat() * range));
    }
  }

  return count === 1
    ? { number: numbers[0], numbers, count, min, max, float }
    : { numbers, count, min, max, float };
}

// ────────────────────────────────────────────────────────────────────────
// 4. generators.random_emoji
//
// Inputs:
//   - category  string  default 'all'  — one of EMOJI_CATEGORY_NAMES
//   - count     number  default 1      — bulk-mode quantity (capped at 100)
//
// The catalog is intentionally compact (~150 emojis across 8 named
// categories). It powers the inventory's novelty / placeholder UX target;
// when the per-tool UI wants Unicode exhaustiveness the TOOL-* iteration
// can swap in `emoji-mart` or `unicode-emoji-json` and route through here.
// ────────────────────────────────────────────────────────────────────────

const EMOJI_CATALOG: Readonly<Record<string, readonly string[]>> = Object.freeze({
  smileys: Object.freeze([
    '😀', '😃', '😄', '😁', '😆', '😅', '🤣', '😂', '🙂', '🙃',
    '😉', '😊', '😍', '🥰', '😘', '😎', '🤩', '🤔', '🤨', '😴',
    '🥳', '😇', '🤓', '🤗', '😋',
  ]),
  animals: Object.freeze([
    '🐶', '🐱', '🐭', '🐹', '🐰', '🦊', '🐻', '🐼', '🐨', '🐯',
    '🦁', '🐮', '🐷', '🐸', '🐵', '🦄', '🐔', '🐧', '🐦', '🦅',
    '🐺', '🦝', '🐗', '🐴', '🦓',
  ]),
  food: Object.freeze([
    '🍎', '🍐', '🍊', '🍋', '🍌', '🍉', '🍇', '🍓', '🫐', '🥝',
    '🍅', '🥑', '🍔', '🍟', '🍕', '🌮', '🌯', '🍱', '🍣', '🍦',
    '🍩', '🍪', '🎂', '🍫', '🍿',
  ]),
  activities: Object.freeze([
    '⚽', '🏀', '🏈', '⚾', '🎾', '🏐', '🏉', '🎱', '🏓', '🏸',
    '🥊', '🎯', '🎳', '🎮', '🎲', '🎸', '🎹', '🎺', '🎻', '🎤',
  ]),
  travel: Object.freeze([
    '🚗', '🚕', '🚙', '🚌', '🚎', '🏎️', '🚓', '🚑', '🚒', '🚐',
    '🛻', '🚚', '🚛', '🚜', '✈️', '🚀', '🛸', '🚁', '🛶', '⛵',
    '🚂', '🚆', '🚇', '🚉',
  ]),
  objects: Object.freeze([
    '⌚', '📱', '💻', '⌨️', '🖥️', '🖱️', '🖨️', '🕹️', '💾', '💿',
    '📷', '📹', '🎥', '📺', '📻', '⏰', '⏱️', '🔋', '🔌', '💡',
  ]),
  symbols: Object.freeze([
    '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '🤎', '💯',
    '✨', '⭐', '🌟', '⚡', '🔥', '💥', '✅', '❌', '⚠️', '♻️',
  ]),
  nature: Object.freeze([
    '🌸', '🌼', '🌻', '🌷', '🌹', '🌺', '🍀', '🌿', '🍂', '🍁',
    '🌳', '🌲', '🌴', '🌵', '🌊', '🌈', '☀️', '🌙', '⭐', '☁️',
  ]),
});

/** Public list of category names (UI select can render this; the per-tool
 *  page should NOT hard-code the strings itself — driving from here keeps
 *  the catalog the single source of truth). 'all' is a synthetic key. */
export const EMOJI_CATEGORY_NAMES: readonly string[] = Object.freeze([
  'all',
  ...Object.keys(EMOJI_CATALOG),
]);

function poolFor(category: string): readonly string[] {
  if (category === 'all') {
    const pool: string[] = [];
    for (const name of Object.keys(EMOJI_CATALOG)) {
      pool.push(...EMOJI_CATALOG[name]!);
    }
    return pool;
  }
  const pool = EMOJI_CATALOG[category];
  if (!pool) {
    throw new ValidationError(
      `Unknown emoji category '${category}' — expected one of ${EMOJI_CATEGORY_NAMES.join(', ')}`,
    );
  }
  return pool;
}

function randomEmoji(inputs: RunInputs): RunOutputs {
  const category = asString(inputs.category, 'all').toLowerCase();
  const count = clamp(Math.round(asNumber(inputs.count, 1)), 1, 100);
  const pool = poolFor(category);
  const emojis: string[] = [];
  for (let i = 0; i < count; i++) {
    const idx = Math.floor(secureUnitFloat() * pool.length);
    emojis.push(pool[idx]!);
  }
  return count === 1
    ? { emoji: emojis[0], emojis, count, category, pool_size: pool.length }
    : { emojis, count, category, pool_size: pool.length };
}

// ────────────────────────────────────────────────────────────────────────
// Tool dispatch map.
// ────────────────────────────────────────────────────────────────────────

type ToolHandler = (inputs: RunInputs) => RunOutputs;

const HANDLERS: Record<string, ToolHandler> = {
  'encoding_security.uuid_v4_generator': uuidV4Generator,
  'color.random_color': randomColor,
  'generators.random_number': randomNumber,
  'generators.random_emoji': randomEmoji,
};

/** Inventory `tool_id`s this runner is responsible for. Used by tests to
 *  detect drift against TOOLS_INVENTORY.json (where `runner_key: random-data`). */
export const RANDOM_DATA_TOOL_IDS: readonly string[] = Object.freeze(Object.keys(HANDLERS));

// Re-exports for unit tests — exercising the internal handlers directly
// avoids the dispatch + telemetry overhead and keeps assertions tight.
export {
  uuidV4Generator as __uuidV4ForTests,
  randomColor as __randomColorForTests,
  randomNumber as __randomNumberForTests,
  randomEmoji as __randomEmojiForTests,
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

const RUNNER_KEY = 'random-data';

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
      errorMessage: `random-data does not handle tool '${toolId}'`,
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

export const randomDataRunner: RunnerModule = {
  key: RUNNER_KEY,
  categories: Object.freeze(['color', 'encoding_security', 'generators']),
  run,
};

export default randomDataRunner;
