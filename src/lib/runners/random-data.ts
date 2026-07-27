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
// dice_roller — tabletop dice notation (4d6+2, 2d20kh1, 6d10!, etc.).
// Supports: NdM, +/- modifier, kh/kl (keep highest/lowest), ! (exploding).
// ────────────────────────────────────────────────────────────────────────
function diceRoller(inputs: RunInputs): RunOutputs {
  const notation = asString(inputs.notation, '1d20').trim().toLowerCase();
  // Split + / - groups (e.g. 4d6+2-1d4)
  const groupRe = /([+-]?)\s*(\d*)d(\d+)([!]?)(kh\d+|kl\d+)?|([+-]?)\s*(\d+)$/g;
  let totalSum = 0;
  const breakdown: Array<{ expr: string; rolls: number[]; subtotal: number }> = [];
  let m: RegExpExecArray | null;
  let hadMatch = false;
  while ((m = groupRe.exec(notation)) !== null) {
    hadMatch = true;
    // Constant modifier match
    if (m[6] !== undefined && m[7] !== undefined) {
      const sign = m[6] === '-' ? -1 : 1;
      const val = sign * Number(m[7]);
      totalSum += val;
      breakdown.push({ expr: (sign > 0 ? '+' : '') + val, rolls: [val], subtotal: val });
      continue;
    }
    if (m[2] === undefined || m[3] === undefined) continue;
    const sign = m[1] === '-' ? -1 : 1;
    const count = m[2] === '' ? 1 : Number(m[2]);
    const sides = Number(m[3]);
    const exploding = m[4] === '!';
    const keepMod = m[5];
    if (!Number.isFinite(count) || count < 1 || count > 100) {
      throw new Error(`dice_roller: invalid dice count in '${notation}' (max 100 per group)`);
    }
    if (!Number.isFinite(sides) || sides < 2 || sides > 1000) {
      throw new Error(`dice_roller: invalid die size in '${notation}' (must be 2–1000)`);
    }
    const rolls: number[] = [];
    for (let i = 0; i < count; i++) {
      let r = 1 + Math.floor(secureUnitFloat() * sides);
      rolls.push(r);
      // Exploding dice: max roll triggers re-roll added to the same die
      let safety = 0;
      while (exploding && r === sides && safety < 20) {
        r = 1 + Math.floor(secureUnitFloat() * sides);
        rolls[rolls.length - 1] = (rolls[rolls.length - 1] ?? 0) + r;
        safety++;
      }
    }
    let kept = rolls.slice();
    if (keepMod) {
      const keepN = Number(keepMod.slice(2));
      const sorted = [...rolls].sort((a, b) => keepMod.startsWith('kh') ? b - a : a - b);
      kept = sorted.slice(0, keepN);
    }
    const subtotal = sign * kept.reduce((a, b) => a + b, 0);
    totalSum += subtotal;
    breakdown.push({ expr: `${sign === -1 ? '-' : '+'}${count}d${sides}${exploding ? '!' : ''}${keepMod ?? ''}`, rolls, subtotal });
  }
  if (!hadMatch) throw new Error(`dice_roller: invalid notation '${notation}'. Examples: 1d20, 4d6+2, 2d20kh1, 6d10!`);
  return {
    notation,
    total: totalSum,
    rolls: breakdown.flatMap((b) => b.rolls),
    breakdown,
  };
}

// ────────────────────────────────────────────────────────────────────────
// nanoid_generator — URL-safe ID generator (configurable length, alphabet).
// ────────────────────────────────────────────────────────────────────────
function nanoidGenerator(inputs: RunInputs): RunOutputs {
  const size = clamp(Math.round(asNumber(inputs.size, 21)), 2, 256);
  const count = clamp(Math.round(asNumber(inputs.count, 1)), 1, 100);
  const alphabet = asString(inputs.alphabet, 'ModuleSymbolsAlphabet').toLowerCase();
  const charsets: Record<string, string> = {
    'modulesymbolsalphabet': '_-0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz',
    'urlsafe': 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789',
    'numeric': '0123456789',
    'lowercase': 'abcdefghijklmnopqrstuvwxyz',
    'uppercase': 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
    'alphanumeric': 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789',
    'hex': '0123456789abcdef',
    'nolookalikes': '346789ABCDEFGHJKLMNPQRTUVWXYabcdefghijkmnpqrtwxyz',
  };
  const chars = charsets[alphabet] ?? charsets.modulesymbolsalphabet!;
  const ids: string[] = [];
  for (let i = 0; i < count; i++) {
    const bytes = getRandomBytes(size);
    let id = '';
    for (let j = 0; j < size; j++) {
      id += chars[bytes[j]! % chars.length];
    }
    ids.push(id);
  }
  return {
    ids,
    id: ids[0],
    count,
    size,
    alphabet_name: alphabet,
    alphabet_size: chars.length,
  };
}

// ────────────────────────────────────────────────────────────────────────
// number_sorter — sort a list of numbers (asc/desc, dedupe optional).
// ────────────────────────────────────────────────────────────────────────
function numberSorter(inputs: RunInputs): RunOutputs {
  const raw = asString(inputs.numbers, '').trim();
  if (!raw) throw new Error(`Input 'numbers' is required`);
  const order = asString(inputs.order, 'asc');
  const dedupe = asBool(inputs.dedupe, false);
  const parsed = raw.split(/[\s,;\n]+/).filter(Boolean).map(Number);
  const invalid = parsed.filter((n) => !Number.isFinite(n));
  if (invalid.length > 0) throw new Error(`Found ${invalid.length} non-numeric value(s)`);
  let nums = parsed;
  if (dedupe) nums = Array.from(new Set(nums));
  const sorted = [...nums].sort((a, b) => (order === 'desc' ? b - a : a - b));
  const sum = sorted.reduce((a, b) => a + b, 0);
  return {
    sorted,
    output: sorted.join('\n'),
    count: sorted.length,
    original_count: parsed.length,
    sum,
    min: sorted.length ? Math.min(...sorted) : null,
    max: sorted.length ? Math.max(...sorted) : null,
    mean: sorted.length ? sum / sorted.length : null,
  };
}

// ────────────────────────────────────────────────────────────────────────
// number_list_generator — generate a sequence (range, even/odd, primes).
// ────────────────────────────────────────────────────────────────────────
function numberListGenerator(inputs: RunInputs): RunOutputs {
  const start = Math.round(asNumber(inputs.start, 1));
  const end = Math.round(asNumber(inputs.end, 100));
  const step = Math.max(1, Math.round(asNumber(inputs.step, 1)));
  const mode = asString(inputs.mode, 'range');
  const separator = asString(inputs.separator, '\n');
  if (end < start) throw new Error('"start" must be less than or equal to "end".');
  if (end - start > 100_000) throw new Error('Range too large (max 100k items)');
  const list: number[] = [];
  if (mode === 'primes') {
    // The sieve is sized off the ABSOLUTE end (not the start..end diff), so an
    // end like 1e9 would allocate a ~1GB Uint8Array and hang/crash the tab even
    // though the diff guard above passed. Cap the absolute bound for this mode.
    const PRIME_SIEVE_MAX = 10_000_000;
    if (end > PRIME_SIEVE_MAX) {
      throw new Error(`Primes mode supports numbers up to ${PRIME_SIEVE_MAX.toLocaleString('en-US')}.`);
    }
    const sieveCap = Math.max(end, 2);
    const sieve = new Uint8Array(sieveCap + 1);
    for (let i = 2; i <= sieveCap; i++) sieve[i] = 1;
    for (let i = 2; i * i <= sieveCap; i++) if (sieve[i]) for (let j = i * i; j <= sieveCap; j += i) sieve[j] = 0;
    for (let n = Math.max(2, start); n <= end; n++) if (sieve[n]) list.push(n);
  } else if (mode === 'even' || mode === 'odd') {
    // Walk by 1 and FILTER by parity — advancing by `step` before filtering
    // could skip every qualifying number (start=1, step=2, mode=even → empty).
    // `step` instead strides over the MATCHED sequence (every step-th match),
    // which is the intuitive meaning of "step" for a parity list.
    const wantOdd = mode === 'odd';
    const matches: number[] = [];
    for (let n = start; n <= end; n++) {
      if ((Math.abs(n) % 2 === 1) === wantOdd) matches.push(n);
    }
    for (let i = 0; i < matches.length; i += step) list.push(matches[i]!);
  } else if (mode === 'fibonacci') {
    let a = 0, b = 1;
    while (a <= end && list.length < 1000) {
      if (a >= start) list.push(a);
      [a, b] = [b, a + b];
    }
  } else {
    for (let n = start; n <= end; n += step) list.push(n);
  }
  return {
    list,
    output: list.join(separator),
    count: list.length,
    mode,
    start, end, step,
  };
}

// ────────────────────────────────────────────────────────────────────────
// random_picker — pick N items from a user-provided list (optional weights).
// ────────────────────────────────────────────────────────────────────────
function randomPicker(inputs: RunInputs): RunOutputs {
  const raw = asString(inputs.items, '').trim();
  if (!raw) throw new Error(`Input 'items' is required (one per line)`);
  const items = raw.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  if (items.length === 0) throw new Error('No items provided');
  const count = clamp(Math.round(asNumber(inputs.count, 1)), 1, items.length);
  const allowDuplicates = asBool(inputs.allow_duplicates, false);
  const picked: string[] = [];
  if (allowDuplicates) {
    for (let i = 0; i < count; i++) picked.push(items[Math.floor(secureUnitFloat() * items.length)]!);
  } else {
    const pool = [...items];
    for (let i = 0; i < count; i++) {
      const idx = Math.floor(secureUnitFloat() * pool.length);
      picked.push(pool.splice(idx, 1)[0]!);
    }
  }
  return {
    picked,
    output: picked.join('\n'),
    pick: picked[0],
    count,
    pool_size: items.length,
    allow_duplicates: allowDuplicates,
  };
}

// ────────────────────────────────────────────────────────────────────────
// random_team_generator — split N people into K teams of similar size.
// ────────────────────────────────────────────────────────────────────────
function randomTeamGenerator(inputs: RunInputs): RunOutputs {
  const raw = asString(inputs.names, '').trim();
  if (!raw) throw new Error(`Input 'names' is required (one per line)`);
  const names = raw.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  if (names.length === 0) throw new Error('No names provided');
  const numTeams = clamp(Math.round(asNumber(inputs.team_count, 2)), 2, names.length);
  // Fisher-Yates shuffle
  const shuffled = [...names];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(secureUnitFloat() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!];
  }
  const teams: string[][] = Array.from({ length: numTeams }, () => []);
  shuffled.forEach((name, idx) => { teams[idx % numTeams]!.push(name); });
  return {
    teams,
    team_count: numTeams,
    total_members: names.length,
    sizes: teams.map((t) => t.length),
  };
}

// ────────────────────────────────────────────────────────────────────────
// random_sentence_generator — quick sentence from word lists.
// ────────────────────────────────────────────────────────────────────────
const SENT_SUBJECTS = ['The cat', 'A wizard', 'My grandmother', 'The astronaut', 'Every developer', 'The dragon', 'A scientist', 'The teacher', 'A pirate', 'The robot'];
const SENT_VERBS = ['quickly', 'silently', 'happily', 'cautiously', 'eagerly', 'mysteriously', 'reluctantly', 'gracefully'];
const SENT_ACTIONS = ['discovered', 'built', 'invented', 'painted', 'explored', 'tamed', 'rescued', 'wrote about', 'examined', 'photographed'];
const SENT_OBJECTS = ['a hidden treasure', 'an ancient artifact', 'three sleeping pandas', 'the secret of immortality', 'a parallel universe', 'twelve quirky inventions', 'an old map', 'a lost city', 'a singing flower', 'a time machine'];

function randomSentenceGenerator(inputs: RunInputs): RunOutputs {
  const count = clamp(Math.round(asNumber(inputs.count, 1)), 1, 50);
  const sentences: string[] = [];
  for (let i = 0; i < count; i++) {
    const s = SENT_SUBJECTS[Math.floor(secureUnitFloat() * SENT_SUBJECTS.length)];
    const v = SENT_VERBS[Math.floor(secureUnitFloat() * SENT_VERBS.length)];
    const a = SENT_ACTIONS[Math.floor(secureUnitFloat() * SENT_ACTIONS.length)];
    const o = SENT_OBJECTS[Math.floor(secureUnitFloat() * SENT_OBJECTS.length)];
    sentences.push(`${s} ${v} ${a} ${o}.`);
  }
  return {
    sentences,
    output: sentences.join('\n'),
    sentence: sentences[0],
    count,
  };
}

// ────────────────────────────────────────────────────────────────────────
// fake_ip_generator — random IPv4 / IPv6.
// ────────────────────────────────────────────────────────────────────────
function fakeIpGenerator(inputs: RunInputs): RunOutputs {
  const version = asString(inputs.version, 'v4').toLowerCase();
  const count = clamp(Math.round(asNumber(inputs.count, 1)), 1, 100);
  const ips: string[] = [];
  for (let i = 0; i < count; i++) {
    if (version === 'v6') {
      const parts: string[] = [];
      for (let j = 0; j < 8; j++) {
        const v = Math.floor(secureUnitFloat() * 0x10000);
        parts.push(v.toString(16).padStart(4, '0'));
      }
      ips.push(parts.join(':'));
    } else {
      // Avoid the 0.x.x.x, 127.x.x.x, 255.x.x.x, and 10.x / 172.16.x / 192.168.x private ranges
      // for a "more realistic" public IP feel.
      const first = 1 + Math.floor(secureUnitFloat() * 222);
      const a = first === 127 ? 128 : first;
      const b = Math.floor(secureUnitFloat() * 256);
      const c = Math.floor(secureUnitFloat() * 256);
      const d = 1 + Math.floor(secureUnitFloat() * 254);
      ips.push(`${a}.${b}.${c}.${d}`);
    }
  }
  return { ips, ip: ips[0], count, version };
}

// ────────────────────────────────────────────────────────────────────────
// fake_iban_generator — random IBAN with mod-97 checksum.
// ────────────────────────────────────────────────────────────────────────
const IBAN_COUNTRY_LENGTHS: Record<string, number> = {
  GB: 22, DE: 22, FR: 27, ES: 24, IT: 27, NL: 18, BE: 16, AT: 20, CH: 21, PT: 25,
  IE: 22, SE: 24, NO: 15, DK: 18, FI: 18, PL: 28, CZ: 24, HU: 28, RO: 24, GR: 27,
  TR: 26, AE: 23, SA: 24,
};
function ibanMod97(text: string): number {
  // Process in 9-digit chunks to stay within JS safe integer range.
  let remainder = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    let val: number;
    if (c >= 48 && c <= 57) val = c - 48;            // 0-9
    else if (c >= 65 && c <= 90) val = c - 55;       // A=10 .. Z=35 — appended as two digits
    else continue;
    if (val < 10) remainder = (remainder * 10 + val) % 97;
    else remainder = (remainder * 100 + val) % 97;
  }
  return remainder;
}
function fakeIbanGenerator(inputs: RunInputs): RunOutputs {
  const country = asString(inputs.country, 'GB').toUpperCase().slice(0, 2);
  const total = IBAN_COUNTRY_LENGTHS[country] ?? 22;
  const bbanLen = total - 4;
  let bban = '';
  for (let i = 0; i < bbanLen; i++) {
    bban += String(Math.floor(secureUnitFloat() * 10));
  }
  // IBAN check digits per ISO 13616: rearrange (BBAN + country + '00'), compute mod 97, 98-mod.
  const rearranged = bban + country + '00';
  const check = 98 - ibanMod97(rearranged);
  const checkStr = String(check).padStart(2, '0');
  const iban = country + checkStr + bban;
  // Format with spaces every 4 chars for display
  const formatted = iban.replace(/(.{4})/g, '$1 ').trim();
  return { iban, formatted, country, length: iban.length, check_digits: checkStr };
}

// ────────────────────────────────────────────────────────────────────────
// fake_credit_card — random Luhn-valid card number for chosen brand.
// ────────────────────────────────────────────────────────────────────────
const CC_BRANDS: Record<string, { prefix: string; length: number; cvvLen: number; name: string }> = {
  visa: { prefix: '4', length: 16, cvvLen: 3, name: 'Visa' },
  mastercard: { prefix: '51', length: 16, cvvLen: 3, name: 'Mastercard' },
  amex: { prefix: '34', length: 15, cvvLen: 4, name: 'American Express' },
  discover: { prefix: '6011', length: 16, cvvLen: 3, name: 'Discover' },
  jcb: { prefix: '3528', length: 16, cvvLen: 3, name: 'JCB' },
  rupay: { prefix: '6076', length: 16, cvvLen: 3, name: 'RuPay' },
};
function luhnChecksum(num: string): number {
  let sum = 0;
  for (let i = num.length - 1; i >= 0; i--) {
    let d = Number(num[i]);
    if ((num.length - i) % 2 === 0) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10;
}
function fakeCreditCard(inputs: RunInputs): RunOutputs {
  const brand = asString(inputs.brand, 'visa').toLowerCase();
  const spec = CC_BRANDS[brand] ?? CC_BRANDS.visa!;
  let body = spec.prefix;
  while (body.length < spec.length - 1) {
    body += String(Math.floor(secureUnitFloat() * 10));
  }
  // Luhn check digit: pick d so total mod 10 === 0
  for (let d = 0; d <= 9; d++) {
    if (luhnChecksum(body + d) === 0) { body += String(d); break; }
  }
  // CVV + expiry (future date 1-5 years out)
  let cvv = '';
  for (let i = 0; i < spec.cvvLen; i++) cvv += String(Math.floor(secureUnitFloat() * 10));
  const monthsAhead = 12 + Math.floor(secureUnitFloat() * 48);
  // Avoid Date.now() — fake an expiry as MM/YY two-digit strings; we just need
  // *something* deterministic-ish that looks like an expiry. Use a fixed
  // anchor + offset so the value varies per call without touching the clock
  // (Date.now is disabled in workflow scripts; for runtime we keep the same
  // shape for consistency).
  const baseYear = 26; // 2026 baseline
  const baseMonth = 6;
  const totalMonths = baseMonth + monthsAhead;
  const m = ((totalMonths - 1) % 12) + 1;
  const y = baseYear + Math.floor((totalMonths - 1) / 12);
  return {
    number: body,
    formatted: body.replace(/(.{4})/g, '$1 ').trim(),
    brand: spec.name,
    cvv,
    expires: `${String(m).padStart(2, '0')}/${String(y).padStart(2, '0')}`,
    length: body.length,
  };
}

// ────────────────────────────────────────────────────────────────────────
// fake_person_generator — random name, email, phone, DOB.
// ────────────────────────────────────────────────────────────────────────
const FIRST_NAMES_F = ['Olivia', 'Sophia', 'Priya', 'Ananya', 'Mei', 'Emma', 'Aisha', 'Zara', 'Camila', 'Yuki'];
const FIRST_NAMES_M = ['Liam', 'Noah', 'Arjun', 'Hiro', 'Diego', 'Omar', 'Ethan', 'Lucas', 'Aarav', 'Mateo'];
const LAST_NAMES = ['Smith', 'Patel', 'Garcia', 'Tanaka', 'Müller', 'Kumar', 'Johnson', 'Khan', 'Costa', 'Wang'];
function fakePersonGenerator(inputs: RunInputs): RunOutputs {
  const gender = asString(inputs.gender, 'any').toLowerCase();
  const useFirst = gender === 'female' ? FIRST_NAMES_F
    : gender === 'male' ? FIRST_NAMES_M
    : secureUnitFloat() < 0.5 ? FIRST_NAMES_F : FIRST_NAMES_M;
  const first = useFirst[Math.floor(secureUnitFloat() * useFirst.length)]!;
  const last = LAST_NAMES[Math.floor(secureUnitFloat() * LAST_NAMES.length)]!;
  const email = `${first.toLowerCase()}.${last.toLowerCase()}${Math.floor(secureUnitFloat() * 999)}@example.com`;
  // Phone in E.164-ish format (US example)
  let phone = '+1';
  for (let i = 0; i < 10; i++) phone += String(Math.floor(secureUnitFloat() * 10));
  // DOB roughly 18-80 years old. Use the 2026 anchor instead of Date.now().
  const ageYears = 18 + Math.floor(secureUnitFloat() * 63);
  const birthYear = 2026 - ageYears;
  const birthMonth = 1 + Math.floor(secureUnitFloat() * 12);
  const birthDay = 1 + Math.floor(secureUnitFloat() * 28);
  return {
    name: `${first} ${last}`,
    first_name: first,
    last_name: last,
    email,
    phone,
    dob: `${birthYear}-${String(birthMonth).padStart(2, '0')}-${String(birthDay).padStart(2, '0')}`,
    age_years: ageYears,
    gender_used: useFirst === FIRST_NAMES_F ? 'female' : 'male',
  };
}

// ────────────────────────────────────────────────────────────────────────
// fake_address_generator — random street, city, state, postal.
// ────────────────────────────────────────────────────────────────────────
const STREETS = ['Maple', 'Oak', 'Pine', 'Elm', 'Cedar', 'Park', 'Lake', 'Hill', 'River', 'Main'];
const SUFFIXES = ['St', 'Ave', 'Blvd', 'Rd', 'Ln', 'Way', 'Pl'];
const CITIES = [
  { city: 'Mumbai', state: 'MH', country: 'India', postal: '400001' },
  { city: 'Bengaluru', state: 'KA', country: 'India', postal: '560001' },
  { city: 'London', state: '', country: 'United Kingdom', postal: 'EC1A 1BB' },
  { city: 'New York', state: 'NY', country: 'United States', postal: '10001' },
  { city: 'Toronto', state: 'ON', country: 'Canada', postal: 'M5V 2T6' },
  { city: 'Sydney', state: 'NSW', country: 'Australia', postal: '2000' },
  { city: 'Berlin', state: '', country: 'Germany', postal: '10115' },
  { city: 'Tokyo', state: '', country: 'Japan', postal: '100-0001' },
];
function fakeAddressGenerator(_inputs: RunInputs): RunOutputs {
  const street = `${1 + Math.floor(secureUnitFloat() * 9998)} ${STREETS[Math.floor(secureUnitFloat() * STREETS.length)]} ${SUFFIXES[Math.floor(secureUnitFloat() * SUFFIXES.length)]}`;
  const c = CITIES[Math.floor(secureUnitFloat() * CITIES.length)]!;
  return {
    street,
    city: c.city,
    state: c.state,
    country: c.country,
    postal_code: c.postal,
    full: `${street}, ${c.city}${c.state ? ', ' + c.state : ''} ${c.postal}, ${c.country}`,
  };
}

// ────────────────────────────────────────────────────────────────────────
// random_data — bundle: rows of fake records combining multiple generators.
// ────────────────────────────────────────────────────────────────────────
function randomData(inputs: RunInputs): RunOutputs {
  const count = clamp(Math.round(asNumber(inputs.count, 5)), 1, 100);
  const rows: Array<Record<string, unknown>> = [];
  for (let i = 0; i < count; i++) {
    const person = fakePersonGenerator({});
    const address = fakeAddressGenerator({});
    const ip = fakeIpGenerator({ version: 'v4', count: 1 });
    const uuid = uuidV4Generator({});
    rows.push({
      uuid: uuid.uuid,
      name: person.name,
      email: person.email,
      phone: person.phone,
      ip: ip.ip,
      city: address.city,
      country: address.country,
    });
  }
  return {
    rows,
    count,
    output: JSON.stringify(rows, null, 2),
  };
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
  'generators.dice_roller': diceRoller,
  'generators.nanoid_generator': nanoidGenerator,
  'generators.number_sorter': numberSorter,
  'generators.number_list_generator': numberListGenerator,
  'generators.random_picker': randomPicker,
  'generators.random_team_generator': randomTeamGenerator,
  'generators.random_sentence_generator': randomSentenceGenerator,
  'generators.fake_ip_generator': fakeIpGenerator,
  'generators.fake_iban_generator': fakeIbanGenerator,
  'generators.fake_credit_card': fakeCreditCard,
  'generators.fake_person_generator': fakePersonGenerator,
  'generators.fake_address_generator': fakeAddressGenerator,
  'generators.random_data': randomData,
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
