// Color category runner (RUNNER-color-converter-runner — phase-5-tool-runners).
//
// Responsibilities
// ────────────────────────────────────────────────────────────────────────
// Implements the 14 color-category tools listed in
// `planning/TOOLS_INVENTORY.json#tools[?category_id=='color']`. Every tool
// dispatches to a pure-JS handler in this module — no network calls, no
// external library imports. Color-space math (RGB ↔ HSL ↔ HSV ↔ CMYK ↔
// OKLCH) is well-documented; WCAG contrast is a simple ratio; color-blindness
// matrix transforms are the canonical Brettel/Vienot daltonization tables.
// Server-side counterparts (if a backend variant ever lands) MUST stay
// byte-equivalent in behaviour so a future hybrid-mode dispatcher (PRD-29)
// doesn't surface user-visible drift between client and server output.
//
// Library-gated tools
// ────────────────────────────────────────────────────────────────────────
// NONE. Every color tool ships LIVE in this iteration:
//   - The 4 explicit converters (rgb↔hex, hsl↔hex) are dedicated helpers
//     over the same primitives used by the generic `color_converter`.
//   - `font_pair_finder` is "color-adjacent" per the inventory but is really
//     a typography curated-list lookup; a small inline pair table (~25 rows)
//     is shipped so the per-tool TOOL-* page can render results without
//     a follow-up dep. Future expansion (full Google Fonts API integration)
//     is owned by the per-tool task — not the runner.
//   - `tailwind_color_picker` ships an inline Tailwind v4 default palette
//     (22 hues × 11 shades = 242 rows). The data is static and tiny gzipped;
//     pulling `tailwindcss` as a runtime dep would balloon the runner chunk
//     for no functional gain.
//
// Why all 14 in one file
// ────────────────────────────────────────────────────────────────────────
// Same rationale as text-runner / json_data-runner / encoding_security-runner:
// one Vite chunk per runner keeps the dispatcher's lazy-import boundary
// surface flat.
//
// Telemetry contract
// ────────────────────────────────────────────────────────────────────────
// `run()` always emits ONE pair of events: `tool.run.started` at entry
// and either `tool.run.completed` or `tool.run.failed` at exit. Never
// emits both terminal events. Handler exceptions are caught and surface
// as `tool.run.failed` with `errorCode='HANDLER_THREW'` so the dashboard
// never sees a started-without-terminal orphan.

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

function requireString(inputs: RunInputs, key: string): string {
  const v = inputs[key];
  if (typeof v !== 'string' || v.length === 0) {
    throw new ValidationError(`Required input '${key}' must be a non-empty string`);
  }
  return v;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

function round(n: number, places = 0): number {
  const p = Math.pow(10, places);
  return Math.round(n * p) / p;
}

// ────────────────────────────────────────────────────────────────────────
// Core color-space parser + converters.
//
// A `RGBA` triple uses 0–255 for r/g/b and 0–1 for `a`. All converters fan
// out from `parseColor()` which accepts hex, `rgb()`, `rgba()`, `hsl()`,
// `hsla()`, `hsv()`, `hsva()`, or a CSS named color (subset of common ones).
// Throws `ValidationError` for unparseable input.
// ────────────────────────────────────────────────────────────────────────

interface RGBA {
  r: number;
  g: number;
  b: number;
  a: number;
}

// A small CSS named-color subset — covers the names tool descriptions
// reference most often without bloating the runner chunk.
const NAMED_COLORS: Record<string, string> = {
  black: '#000000',
  white: '#ffffff',
  red: '#ff0000',
  lime: '#00ff00',
  green: '#008000',
  blue: '#0000ff',
  yellow: '#ffff00',
  cyan: '#00ffff',
  magenta: '#ff00ff',
  silver: '#c0c0c0',
  gray: '#808080',
  grey: '#808080',
  maroon: '#800000',
  olive: '#808000',
  purple: '#800080',
  teal: '#008080',
  navy: '#000080',
  orange: '#ffa500',
  pink: '#ffc0cb',
  brown: '#a52a2a',
  transparent: '#00000000',
};

function parseColor(input: string): RGBA {
  const raw = input.trim();
  if (raw.length === 0) throw new ValidationError('Empty color string');

  const lower = raw.toLowerCase();
  if (NAMED_COLORS[lower]) return parseHex(NAMED_COLORS[lower]!);

  if (raw.startsWith('#')) return parseHex(raw);

  const fnMatch = /^([a-z]+)\(([^)]+)\)$/i.exec(raw);
  if (fnMatch) {
    const fn = fnMatch[1]!.toLowerCase();
    const parts = fnMatch[2]!
      .split(/[\s,/]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (fn === 'rgb' || fn === 'rgba') return parseRgbFn(parts);
    if (fn === 'hsl' || fn === 'hsla') return parseHslFn(parts);
    if (fn === 'hsv' || fn === 'hsva') return parseHsvFn(parts);
    if (fn === 'oklch') return parseOklchFn(parts);
    if (fn === 'oklab') return parseOklabFn(parts);
  }

  // Bare hex (no `#` prefix) — accept 3/4/6/8 digit forms.
  if (/^[0-9a-f]{3,8}$/i.test(raw) && (raw.length === 3 || raw.length === 4 || raw.length === 6 || raw.length === 8)) {
    return parseHex('#' + raw);
  }

  throw new ValidationError(`Unparseable color: '${input}'`);
}

function parseHex(hex: string): RGBA {
  let h = hex.startsWith('#') ? hex.slice(1) : hex;
  if (!/^[0-9a-f]+$/i.test(h)) throw new ValidationError(`Invalid hex color: '${hex}'`);
  if (h.length === 3) h = h[0]! + h[0]! + h[1]! + h[1]! + h[2]! + h[2]!;
  else if (h.length === 4) h = h[0]! + h[0]! + h[1]! + h[1]! + h[2]! + h[2]! + h[3]! + h[3]!;
  if (h.length !== 6 && h.length !== 8) throw new ValidationError(`Invalid hex length: '${hex}'`);
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
  return { r, g, b, a };
}

function parsePercent(token: string, max: number): number {
  if (token.endsWith('%')) return clamp((parseFloat(token) / 100) * max, 0, max);
  return clamp(parseFloat(token), 0, max);
}

function parseAlpha(token: string | undefined): number {
  if (token === undefined) return 1;
  if (token.endsWith('%')) return clamp(parseFloat(token) / 100, 0, 1);
  return clamp(parseFloat(token), 0, 1);
}

function parseRgbFn(parts: string[]): RGBA {
  if (parts.length < 3) throw new ValidationError(`rgb() needs 3+ components`);
  return {
    r: round(parsePercent(parts[0]!, 255)),
    g: round(parsePercent(parts[1]!, 255)),
    b: round(parsePercent(parts[2]!, 255)),
    a: parseAlpha(parts[3]),
  };
}

function parseHslFn(parts: string[]): RGBA {
  if (parts.length < 3) throw new ValidationError(`hsl() needs 3+ components`);
  const h = ((parseFloat(parts[0]!) % 360) + 360) % 360;
  const s = parsePercent(parts[1]!, 100) / 100;
  const l = parsePercent(parts[2]!, 100) / 100;
  const rgb = hslToRgb(h, s, l);
  return { ...rgb, a: parseAlpha(parts[3]) };
}

function parseHsvFn(parts: string[]): RGBA {
  if (parts.length < 3) throw new ValidationError(`hsv() needs 3+ components`);
  const h = ((parseFloat(parts[0]!) % 360) + 360) % 360;
  const s = parsePercent(parts[1]!, 100) / 100;
  const v = parsePercent(parts[2]!, 100) / 100;
  const rgb = hsvToRgb(h, s, v);
  return { ...rgb, a: parseAlpha(parts[3]) };
}

function formatHex({ r, g, b, a }: RGBA, opts: { upper?: boolean; alpha?: boolean } = {}): string {
  const toHex = (n: number) => clamp(round(n), 0, 255).toString(16).padStart(2, '0');
  const includeAlpha = opts.alpha ?? a < 1;
  const hex = `#${toHex(r)}${toHex(g)}${toHex(b)}${includeAlpha ? toHex(a * 255) : ''}`;
  return opts.upper ? hex.toUpperCase() : hex;
}

function formatRgb({ r, g, b, a }: RGBA): string {
  return a < 1
    ? `rgba(${round(r)}, ${round(g)}, ${round(b)}, ${round(a, 3)})`
    : `rgb(${round(r)}, ${round(g)}, ${round(b)})`;
}

function formatHsl({ h, s, l, a }: { h: number; s: number; l: number; a: number }): string {
  const hh = round(h);
  const ss = round(s * 100);
  const ll = round(l * 100);
  return a < 1 ? `hsla(${hh}, ${ss}%, ${ll}%, ${round(a, 3)})` : `hsl(${hh}, ${ss}%, ${ll}%)`;
}

function formatHsv({ h, s, v, a }: { h: number; s: number; v: number; a: number }): string {
  const hh = round(h);
  const ss = round(s * 100);
  const vv = round(v * 100);
  return a < 1 ? `hsva(${hh}, ${ss}%, ${vv}%, ${round(a, 3)})` : `hsv(${hh}, ${ss}%, ${vv}%)`;
}

// Standard sRGB → HSL conversion (Wikipedia HSL formula).
function rgbToHsl(rgb: RGBA): { h: number; s: number; l: number; a: number } {
  const r = rgb.r / 255;
  const g = rgb.g / 255;
  const b = rgb.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    else if (max === g) h = ((b - r) / d + 2) * 60;
    else h = ((r - g) / d + 4) * 60;
  }
  return { h, s, l, a: rgb.a };
}

function hslToRgb(h: number, s: number, l: number): { r: number; g: number; b: number } {
  if (s === 0) {
    const v = round(l * 255);
    return { r: v, g: v, b: v };
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const k = h / 360;
  const toComp = (t: number): number => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return {
    r: round(toComp(k + 1 / 3) * 255),
    g: round(toComp(k) * 255),
    b: round(toComp(k - 1 / 3) * 255),
  };
}

function rgbToHsv(rgb: RGBA): { h: number; s: number; v: number; a: number } {
  const r = rgb.r / 255;
  const g = rgb.g / 255;
  const b = rgb.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  const s = max === 0 ? 0 : d / max;
  const v = max;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    else if (max === g) h = ((b - r) / d + 2) * 60;
    else h = ((r - g) / d + 4) * 60;
  }
  return { h, s, v, a: rgb.a };
}

function hsvToRgb(h: number, s: number, v: number): { r: number; g: number; b: number } {
  const i = Math.floor(h / 60) % 6;
  const f = h / 60 - Math.floor(h / 60);
  const p = v * (1 - s);
  const q = v * (1 - f * s);
  const t = v * (1 - (1 - f) * s);
  let r = 0,
    g = 0,
    b = 0;
  if (i === 0) [r, g, b] = [v, t, p];
  else if (i === 1) [r, g, b] = [q, v, p];
  else if (i === 2) [r, g, b] = [p, v, t];
  else if (i === 3) [r, g, b] = [p, q, v];
  else if (i === 4) [r, g, b] = [t, p, v];
  else [r, g, b] = [v, p, q];
  return { r: round(r * 255), g: round(g * 255), b: round(b * 255) };
}

function rgbToCmyk(rgb: RGBA): { c: number; m: number; y: number; k: number } {
  const r = rgb.r / 255;
  const g = rgb.g / 255;
  const b = rgb.b / 255;
  const k = 1 - Math.max(r, g, b);
  if (k === 1) return { c: 0, m: 0, y: 0, k: 100 };
  const c = (1 - r - k) / (1 - k);
  const m = (1 - g - k) / (1 - k);
  const y = (1 - b - k) / (1 - k);
  return { c: round(c * 100), m: round(m * 100), y: round(y * 100), k: round(k * 100) };
}

// sRGB → linear sRGB (gamma decode), used for WCAG luminance + OKLab.
function srgbToLinear(c: number): number {
  const x = c / 255;
  return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
}

function linearToSrgb(c: number): number {
  const x = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  return clamp(round(x * 255), 0, 255);
}

// OKLab → linear RGB (Björn Ottosson 2020).
function rgbToOklch(rgb: RGBA): { l: number; c: number; h: number } {
  const r = srgbToLinear(rgb.r);
  const g = srgbToLinear(rgb.g);
  const b = srgbToLinear(rgb.b);
  const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
  const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;
  const lp = Math.cbrt(l);
  const mp = Math.cbrt(m);
  const sp = Math.cbrt(s);
  const okL = 0.2104542553 * lp + 0.793617785 * mp - 0.0040720468 * sp;
  const okA = 1.9779984951 * lp - 2.428592205 * mp + 0.4505937099 * sp;
  const okB = 0.0259040371 * lp + 0.7827717662 * mp - 0.808675766 * sp;
  const chroma = Math.sqrt(okA * okA + okB * okB);
  let hue = (Math.atan2(okB, okA) * 180) / Math.PI;
  if (hue < 0) hue += 360;
  return { l: okL, c: chroma, h: hue };
}

function formatOklch({ l, c, h }: { l: number; c: number; h: number }): string {
  return `oklch(${round(l * 100, 2)}% ${round(c, 4)} ${round(h, 2)})`;
}

// OKLab → sRGB (inverse of the matrices in rgbToOklch; Ottosson 2020).
function oklabToRgb(okL: number, okA: number, okB: number): { r: number; g: number; b: number } {
  const lp = okL + 0.3963377774 * okA + 0.2158037573 * okB;
  const mp = okL - 0.1055613458 * okA - 0.0638541728 * okB;
  const sp = okL - 0.0894841775 * okA - 1.2914855480 * okB;
  const l = lp ** 3;
  const m = mp ** 3;
  const s = sp ** 3;
  const r = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const b = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;
  return { r: linearToSrgb(r), g: linearToSrgb(g), b: linearToSrgb(b) };
}

// Parse a CSS lightness token: "70%" → 0.7, "0.7" → 0.7.
function parseLightness(token: string): number {
  const t = token.trim();
  return t.endsWith('%') ? Number(t.slice(0, -1)) / 100 : Number(t);
}
function parseHueDeg(token: string): number {
  const t = token.trim().toLowerCase().replace(/deg$/, '');
  return t === 'none' ? 0 : Number(t);
}

function parseOklchFn(parts: string[]): RGBA {
  if (parts.length < 3) throw new ValidationError('oklch() needs L, C and H, e.g. oklch(70% 0.1 200)');
  const l = parseLightness(parts[0]!);
  const c = Number(parts[1]);
  const h = parseHueDeg(parts[2]!);
  if (![l, c, h].every(Number.isFinite)) throw new ValidationError(`Unparseable oklch components: ${parts.join(' ')}`);
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const rgb = oklabToRgb(l, a, b);
  return { ...rgb, a: parseAlpha(parts[3]) };
}
function parseOklabFn(parts: string[]): RGBA {
  if (parts.length < 3) throw new ValidationError('oklab() needs L, a and b, e.g. oklab(70% 0.05 -0.1)');
  const l = parseLightness(parts[0]!);
  const a = Number(parts[1]);
  const b = Number(parts[2]);
  if (![l, a, b].every(Number.isFinite)) throw new ValidationError(`Unparseable oklab components: ${parts.join(' ')}`);
  const rgb = oklabToRgb(l, a, b);
  return { ...rgb, a: parseAlpha(parts[3]) };
}

// WCAG 2.1 relative luminance.
function relativeLuminance(rgb: RGBA): number {
  const r = srgbToLinear(rgb.r);
  const g = srgbToLinear(rgb.g);
  const b = srgbToLinear(rgb.b);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(a: RGBA, b: RGBA): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

// ────────────────────────────────────────────────────────────────────────
// Shared "describe a color" output block — returned by `color_picker`,
// `color_converter`, and several other tools so the per-tool UI can render
// all canonical formats from a single result.
// ────────────────────────────────────────────────────────────────────────

function describeColor(rgb: RGBA): RunOutputs {
  const hsl = rgbToHsl(rgb);
  const hsv = rgbToHsv(rgb);
  const cmyk = rgbToCmyk(rgb);
  const oklch = rgbToOklch(rgb);
  return {
    hex: formatHex(rgb),
    hex_upper: formatHex(rgb, { upper: true }),
    rgb: formatRgb(rgb),
    rgb_object: { r: round(rgb.r), g: round(rgb.g), b: round(rgb.b), a: round(rgb.a, 3) },
    hsl: formatHsl(hsl),
    hsl_object: { h: round(hsl.h), s: round(hsl.s * 100), l: round(hsl.l * 100), a: round(hsl.a, 3) },
    hsv: formatHsv(hsv),
    hsv_object: { h: round(hsv.h), s: round(hsv.s * 100), v: round(hsv.v * 100), a: round(hsv.a, 3) },
    cmyk_object: cmyk,
    oklch: formatOklch(oklch),
    luminance: round(relativeLuminance(rgb), 4),
  };
}

// ────────────────────────────────────────────────────────────────────────
// Per-tool handlers.
// ────────────────────────────────────────────────────────────────────────

// color.color_picker — returns the canonical multi-format describe block.
// `color` is optional; when omitted, returns a sensible default (#3b82f6).
function colorPicker(inputs: RunInputs): RunOutputs {
  const colorStr = asString(inputs.color, '#3b82f6');
  const rgb = parseColor(colorStr);
  return describeColor(rgb);
}

// color.color_converter — same shape as picker but `color` is required.
function colorConverter(inputs: RunInputs): RunOutputs {
  const colorStr = requireString(inputs, 'color');
  const rgb = parseColor(colorStr);
  return describeColor(rgb);
}

// color.color_palette — schemes derived from hue rotations on HSL.
function colorPalette(inputs: RunInputs): RunOutputs {
  const colorStr = requireString(inputs, 'color');
  const scheme = asString(inputs.scheme, 'complementary');
  const count = clamp(round(asNumber(inputs.count, 5)), 2, 12);
  const base = parseColor(colorStr);
  const baseHsl = rgbToHsl(base);
  // Monochromatic is one hue at different LIGHTNESSES — not a hue rotation.
  // (Previously it returned `count` zero-degree rotations → the same color
  // repeated `count` times, a non-functional scheme.)
  if (scheme === 'monochromatic') {
    const palette = Array.from({ length: count }, (_, i) => {
      const l = count === 1 ? baseHsl.l : 0.15 + (0.7 * i) / (count - 1);
      const rgb = hslToRgb(baseHsl.h, baseHsl.s, clamp(l, 0, 1));
      return formatHex({ ...rgb, a: 1 });
    });
    return { scheme, palette, base: formatHex(base) };
  }
  const rotations = paletteRotations(scheme, count);
  const palette = rotations.map((deg) => {
    const h = ((baseHsl.h + deg) % 360 + 360) % 360;
    const rgb = hslToRgb(h, baseHsl.s, baseHsl.l);
    return formatHex({ ...rgb, a: 1 });
  });
  return { scheme, palette, base: formatHex(base) };
}

function paletteRotations(scheme: string, count: number): number[] {
  switch (scheme) {
    case 'complementary':
      return [0, 180].slice(0, count);
    case 'analogous': {
      const step = 30;
      const out: number[] = [];
      for (let i = -Math.floor(count / 2); out.length < count; i++) out.push(i * step);
      return out;
    }
    case 'triadic':
      return [0, 120, 240].slice(0, count);
    case 'tetradic':
    case 'square':
      return [0, 90, 180, 270].slice(0, count);
    case 'split-complementary':
      return [0, 150, 210].slice(0, count);
    case 'monochromatic':
      // No hue rotation — lightness shifts handled by caller (treat as 0s).
      return new Array(count).fill(0);
    default:
      throw new ValidationError(`Unknown palette scheme '${scheme}'`);
  }
}

// color.color_shade_generator — shades (dark), tints (light), or tones (gray).
function colorShadeGenerator(inputs: RunInputs): RunOutputs {
  const colorStr = requireString(inputs, 'color');
  const mode = asString(inputs.mode, 'shades');
  const steps = clamp(round(asNumber(inputs.steps, 10)), 3, 20);
  const base = parseColor(colorStr);
  const baseHsl = rgbToHsl(base);
  const colors: string[] = [];
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    let l = baseHsl.l;
    let s = baseHsl.s;
    if (mode === 'shades') l = baseHsl.l * (1 - t);
    else if (mode === 'tints') l = baseHsl.l + (1 - baseHsl.l) * t;
    else if (mode === 'tones') s = baseHsl.s * (1 - t);
    else throw new ValidationError(`Unknown shade mode '${mode}' — expected shades|tints|tones`);
    const rgb = hslToRgb(baseHsl.h, clamp(s, 0, 1), clamp(l, 0, 1));
    colors.push(formatHex({ ...rgb, a: 1 }));
  }
  return { mode, base: formatHex(base), colors };
}

// color.color_mixer — linear mix between two colors in RGB or HSL space.
function colorMixer(inputs: RunInputs): RunOutputs {
  const c1Str = requireString(inputs, 'color1');
  const c2Str = requireString(inputs, 'color2');
  const ratio = clamp(asNumber(inputs.ratio, 0.5), 0, 1);
  const mode = asString(inputs.mode, 'rgb');
  const c1 = parseColor(c1Str);
  const c2 = parseColor(c2Str);
  let mixed: RGBA;
  if (mode === 'rgb') {
    mixed = {
      r: c1.r * (1 - ratio) + c2.r * ratio,
      g: c1.g * (1 - ratio) + c2.g * ratio,
      b: c1.b * (1 - ratio) + c2.b * ratio,
      a: c1.a * (1 - ratio) + c2.a * ratio,
    };
  } else if (mode === 'hsl') {
    const h1 = rgbToHsl(c1);
    const h2 = rgbToHsl(c2);
    // Interpolate hue along the SHORTER arc around the wheel — linear averaging
    // sent 350°+10° the long way to 180° (cyan) instead of through 0° (red).
    let dh = h2.h - h1.h;
    if (dh > 180) dh -= 360;
    else if (dh < -180) dh += 360;
    const h = ((h1.h + dh * ratio) % 360 + 360) % 360;
    const s = h1.s * (1 - ratio) + h2.s * ratio;
    const l = h1.l * (1 - ratio) + h2.l * ratio;
    const rgb = hslToRgb(h, s, l);
    mixed = { ...rgb, a: c1.a * (1 - ratio) + c2.a * ratio };
  } else {
    throw new ValidationError(`Unknown mixer mode '${mode}' — expected rgb|hsl`);
  }
  return { mode, ratio, ...describeColor(mixed) };
}

// color.contrast_checker — WCAG 2.1 contrast ratio + pass/fail tiers.
function contrastChecker(inputs: RunInputs): RunOutputs {
  const fgStr = requireString(inputs, 'foreground');
  const bgStr = requireString(inputs, 'background');
  const fg = parseColor(fgStr);
  const bg = parseColor(bgStr);
  const ratio = contrastRatio(fg, bg);
  return {
    ratio: round(ratio, 2),
    foreground: formatHex(fg),
    background: formatHex(bg),
    wcag_aa_normal: ratio >= 4.5,
    wcag_aa_large: ratio >= 3,
    wcag_aaa_normal: ratio >= 7,
    wcag_aaa_large: ratio >= 4.5,
    wcag_ui: ratio >= 3,
  };
}

// color.color_blindness_sim — matrix transform per Brettel/Vienot.
// Matrices are the standard CVD simulation set (LMS-space transform compressed
// to a 3×3 sRGB-to-sRGB approximation — sufficient for visual sim, not
// research-grade). Trichromacy types share the matrix with their dichromacy
// equivalent and blend with the original at 50% to approximate the milder form.
const CVD_MATRICES: Record<string, number[]> = {
  protanopia:    [0.567, 0.433, 0,     0.558, 0.442, 0,     0,     0.242, 0.758],
  deuteranopia:  [0.625, 0.375, 0,     0.7,   0.3,   0,     0,     0.3,   0.7],
  tritanopia:    [0.95,  0.05,  0,     0,     0.433, 0.567, 0,     0.475, 0.525],
  achromatopsia: [0.299, 0.587, 0.114, 0.299, 0.587, 0.114, 0.299, 0.587, 0.114],
  protanomaly:   [0.817, 0.183, 0,     0.333, 0.667, 0,     0,     0.125, 0.875],
  deuteranomaly: [0.8,   0.2,   0,     0.258, 0.742, 0,     0,     0.142, 0.858],
  tritanomaly:   [0.967, 0.033, 0,     0,     0.733, 0.267, 0,     0.183, 0.817],
};

function colorBlindnessSim(inputs: RunInputs): RunOutputs {
  const colorStr = requireString(inputs, 'color');
  const type = asString(inputs.type, 'deuteranopia');
  const matrix = CVD_MATRICES[type];
  if (!matrix) {
    throw new ValidationError(
      `Unknown color-blindness type '${type}' — expected protanopia|deuteranopia|tritanopia|achromatopsia|protanomaly|deuteranomaly|tritanomaly`,
    );
  }
  const rgb = parseColor(colorStr);
  const r2 = clamp(round(matrix[0]! * rgb.r + matrix[1]! * rgb.g + matrix[2]! * rgb.b), 0, 255);
  const g2 = clamp(round(matrix[3]! * rgb.r + matrix[4]! * rgb.g + matrix[5]! * rgb.b), 0, 255);
  const b2 = clamp(round(matrix[6]! * rgb.r + matrix[7]! * rgb.g + matrix[8]! * rgb.b), 0, 255);
  const simulated: RGBA = { r: r2, g: g2, b: b2, a: rgb.a };
  return {
    type,
    original: formatHex(rgb),
    simulated: formatHex(simulated),
    rgb_object: { r: r2, g: g2, b: b2, a: round(simulated.a, 3) },
  };
}

// color.rgb_to_hex — accepts either {r, g, b, a?} or {rgb: 'rgb(...)' | 'r,g,b'}.
function rgbToHex(inputs: RunInputs): RunOutputs {
  let rgb: RGBA;
  if (typeof inputs.rgb === 'string') {
    const s = inputs.rgb.trim();
    if (s.startsWith('rgb')) rgb = parseColor(s);
    else {
      const parts = s.split(/[,\s]+/).map((t) => parseFloat(t));
      if (parts.length < 3 || parts.some((n) => !Number.isFinite(n))) {
        throw new ValidationError(`Unparseable rgb string '${s}'`);
      }
      rgb = {
        r: clamp(round(parts[0]!), 0, 255),
        g: clamp(round(parts[1]!), 0, 255),
        b: clamp(round(parts[2]!), 0, 255),
        a: parts.length >= 4 ? clamp(parts[3]!, 0, 1) : 1,
      };
    }
  } else {
    const r = asNumber(inputs.r, NaN);
    const g = asNumber(inputs.g, NaN);
    const b = asNumber(inputs.b, NaN);
    if (![r, g, b].every(Number.isFinite)) {
      throw new ValidationError('rgb_to_hex requires either { rgb: string } or { r, g, b }');
    }
    rgb = {
      r: clamp(round(r), 0, 255),
      g: clamp(round(g), 0, 255),
      b: clamp(round(b), 0, 255),
      a: clamp(asNumber(inputs.a, 1), 0, 1),
    };
  }
  return {
    hex: formatHex(rgb),
    hex_upper: formatHex(rgb, { upper: true }),
    hex_with_alpha: formatHex(rgb, { alpha: true }),
  };
}

// color.hex_to_rgb — inverse of rgb_to_hex.
function hexToRgb(inputs: RunInputs): RunOutputs {
  const hexStr = requireString(inputs, 'hex');
  const rgb = parseHex(hexStr);
  return {
    r: round(rgb.r),
    g: round(rgb.g),
    b: round(rgb.b),
    a: round(rgb.a, 3),
    rgb: formatRgb(rgb),
  };
}

// color.hsl_to_hex — accepts either {h, s, l, a?} or {hsl: string}.
function hslToHex(inputs: RunInputs): RunOutputs {
  let h: number, s: number, l: number, a: number;
  if (typeof inputs.hsl === 'string') {
    const rgb = parseColor(inputs.hsl);
    const hslObj = rgbToHsl(rgb);
    h = hslObj.h;
    s = hslObj.s;
    l = hslObj.l;
    a = hslObj.a;
  } else {
    h = asNumber(inputs.h, NaN);
    const sRaw = asNumber(inputs.s, NaN);
    const lRaw = asNumber(inputs.l, NaN);
    if (![h, sRaw, lRaw].every(Number.isFinite)) {
      throw new ValidationError('hsl_to_hex requires either { hsl: string } or { h, s, l } where s/l are 0-100');
    }
    h = ((h % 360) + 360) % 360;
    s = clamp(sRaw, 0, 100) / 100;
    l = clamp(lRaw, 0, 100) / 100;
    a = clamp(asNumber(inputs.a, 1), 0, 1);
  }
  const rgb = hslToRgb(h, s, l);
  const fullRgb: RGBA = { ...rgb, a };
  return {
    hex: formatHex(fullRgb),
    hex_upper: formatHex(fullRgb, { upper: true }),
    hex_with_alpha: formatHex(fullRgb, { alpha: true }),
  };
}

// color.hex_to_hsl — inverse of hsl_to_hex.
function hexToHsl(inputs: RunInputs): RunOutputs {
  const hexStr = requireString(inputs, 'hex');
  const rgb = parseHex(hexStr);
  const hsl = rgbToHsl(rgb);
  return {
    h: round(hsl.h),
    s: round(hsl.s * 100),
    l: round(hsl.l * 100),
    a: round(hsl.a, 3),
    hsl: formatHsl(hsl),
  };
}

// color.font_pair_finder — curated Google Fonts pair table, filterable by
// `style` (the heading family's character) and seedable by `font`. Inline
// data (25 hand-picked pairs covering the common style buckets) — the
// per-tool TOOL-* iteration can swap in a fuller dataset if needed.
const FONT_PAIRS: ReadonlyArray<{
  heading: string;
  body: string;
  style: 'serif' | 'sans' | 'display' | 'mono';
  vibe: string;
}> = Object.freeze([
  { heading: 'Playfair Display', body: 'Source Sans Pro',    style: 'serif',   vibe: 'editorial' },
  { heading: 'Lora',             body: 'Source Sans Pro',    style: 'serif',   vibe: 'editorial' },
  { heading: 'Merriweather',     body: 'Open Sans',          style: 'serif',   vibe: 'editorial' },
  { heading: 'PT Serif',         body: 'PT Sans',            style: 'serif',   vibe: 'editorial' },
  { heading: 'Cormorant Garamond', body: 'Proza Libre',      style: 'serif',   vibe: 'luxurious' },
  { heading: 'Libre Baskerville', body: 'Libre Franklin',    style: 'serif',   vibe: 'editorial' },
  { heading: 'Crimson Text',     body: 'Work Sans',          style: 'serif',   vibe: 'editorial' },
  { heading: 'EB Garamond',      body: 'Inter',              style: 'serif',   vibe: 'editorial' },
  { heading: 'Inter',            body: 'Inter',              style: 'sans',    vibe: 'modern' },
  { heading: 'Manrope',          body: 'Inter',              style: 'sans',    vibe: 'modern' },
  { heading: 'Poppins',          body: 'Roboto',             style: 'sans',    vibe: 'modern' },
  { heading: 'Montserrat',       body: 'Open Sans',          style: 'sans',    vibe: 'modern' },
  { heading: 'Work Sans',        body: 'Source Sans Pro',    style: 'sans',    vibe: 'modern' },
  { heading: 'DM Sans',          body: 'DM Sans',            style: 'sans',    vibe: 'minimal' },
  { heading: 'Space Grotesk',    body: 'Inter',              style: 'sans',    vibe: 'techy' },
  { heading: 'Outfit',           body: 'Inter',              style: 'sans',    vibe: 'minimal' },
  { heading: 'Plus Jakarta Sans', body: 'Inter',             style: 'sans',    vibe: 'modern' },
  { heading: 'Bebas Neue',       body: 'Montserrat',         style: 'display', vibe: 'bold' },
  { heading: 'Oswald',           body: 'PT Sans',            style: 'display', vibe: 'bold' },
  { heading: 'Abril Fatface',    body: 'Lato',               style: 'display', vibe: 'editorial' },
  { heading: 'Archivo Black',    body: 'Roboto',             style: 'display', vibe: 'bold' },
  { heading: 'Anton',            body: 'Roboto',             style: 'display', vibe: 'bold' },
  { heading: 'JetBrains Mono',   body: 'Inter',              style: 'mono',    vibe: 'techy' },
  { heading: 'Fira Code',        body: 'Source Sans Pro',    style: 'mono',    vibe: 'techy' },
  { heading: 'IBM Plex Mono',    body: 'IBM Plex Sans',      style: 'mono',    vibe: 'techy' },
]);

function fontPairFinder(inputs: RunInputs): RunOutputs {
  const styleFilter = asString(inputs.style, '').toLowerCase();
  const fontFilter = asString(inputs.font, '').toLowerCase();
  let pairs: typeof FONT_PAIRS = FONT_PAIRS;
  if (styleFilter) {
    pairs = pairs.filter((p) => p.style === styleFilter);
    if (pairs.length === 0) {
      throw new ValidationError(`Unknown style '${styleFilter}' — expected serif|sans|display|mono`);
    }
  }
  if (fontFilter) {
    pairs = pairs.filter((p) => p.heading.toLowerCase().includes(fontFilter) || p.body.toLowerCase().includes(fontFilter));
  }
  return { count: pairs.length, pairs: pairs.map((p) => ({ ...p })) };
}

// color.tailwind_color_picker — inline default v4 palette + nearest-color
// lookup. Returns either the exact (name, shade) row or the nearest by RGB
// distance when only a `color` is supplied.
//
// Data source: Tailwind CSS v4 default theme (https://tailwindcss.com/docs/colors).
// Encoded inline so the runner has no runtime dep on `tailwindcss`.
const TAILWIND_PALETTE: ReadonlyArray<{ name: string; shades: Record<string, string> }> = Object.freeze([
  { name: 'slate',   shades: { 50: '#f8fafc', 100: '#f1f5f9', 200: '#e2e8f0', 300: '#cbd5e1', 400: '#94a3b8', 500: '#64748b', 600: '#475569', 700: '#334155', 800: '#1e293b', 900: '#0f172a', 950: '#020617' } },
  { name: 'gray',    shades: { 50: '#f9fafb', 100: '#f3f4f6', 200: '#e5e7eb', 300: '#d1d5db', 400: '#9ca3af', 500: '#6b7280', 600: '#4b5563', 700: '#374151', 800: '#1f2937', 900: '#111827', 950: '#030712' } },
  { name: 'zinc',    shades: { 50: '#fafafa', 100: '#f4f4f5', 200: '#e4e4e7', 300: '#d4d4d8', 400: '#a1a1aa', 500: '#71717a', 600: '#52525b', 700: '#3f3f46', 800: '#27272a', 900: '#18181b', 950: '#09090b' } },
  { name: 'neutral', shades: { 50: '#fafafa', 100: '#f5f5f5', 200: '#e5e5e5', 300: '#d4d4d4', 400: '#a3a3a3', 500: '#737373', 600: '#525252', 700: '#404040', 800: '#262626', 900: '#171717', 950: '#0a0a0a' } },
  { name: 'stone',   shades: { 50: '#fafaf9', 100: '#f5f5f4', 200: '#e7e5e4', 300: '#d6d3d1', 400: '#a8a29e', 500: '#78716c', 600: '#57534e', 700: '#44403c', 800: '#292524', 900: '#1c1917', 950: '#0c0a09' } },
  { name: 'red',     shades: { 50: '#fef2f2', 100: '#fee2e2', 200: '#fecaca', 300: '#fca5a5', 400: '#f87171', 500: '#ef4444', 600: '#dc2626', 700: '#b91c1c', 800: '#991b1b', 900: '#7f1d1d', 950: '#450a0a' } },
  { name: 'orange',  shades: { 50: '#fff7ed', 100: '#ffedd5', 200: '#fed7aa', 300: '#fdba74', 400: '#fb923c', 500: '#f97316', 600: '#ea580c', 700: '#c2410c', 800: '#9a3412', 900: '#7c2d12', 950: '#431407' } },
  { name: 'amber',   shades: { 50: '#fffbeb', 100: '#fef3c7', 200: '#fde68a', 300: '#fcd34d', 400: '#fbbf24', 500: '#f59e0b', 600: '#d97706', 700: '#b45309', 800: '#92400e', 900: '#78350f', 950: '#451a03' } },
  { name: 'yellow',  shades: { 50: '#fefce8', 100: '#fef9c3', 200: '#fef08a', 300: '#fde047', 400: '#facc15', 500: '#eab308', 600: '#ca8a04', 700: '#a16207', 800: '#854d0e', 900: '#713f12', 950: '#422006' } },
  { name: 'lime',    shades: { 50: '#f7fee7', 100: '#ecfccb', 200: '#d9f99d', 300: '#bef264', 400: '#a3e635', 500: '#84cc16', 600: '#65a30d', 700: '#4d7c0f', 800: '#3f6212', 900: '#365314', 950: '#1a2e05' } },
  { name: 'green',   shades: { 50: '#f0fdf4', 100: '#dcfce7', 200: '#bbf7d0', 300: '#86efac', 400: '#4ade80', 500: '#22c55e', 600: '#16a34a', 700: '#15803d', 800: '#166534', 900: '#14532d', 950: '#052e16' } },
  { name: 'emerald', shades: { 50: '#ecfdf5', 100: '#d1fae5', 200: '#a7f3d0', 300: '#6ee7b7', 400: '#34d399', 500: '#10b981', 600: '#059669', 700: '#047857', 800: '#065f46', 900: '#064e3b', 950: '#022c22' } },
  { name: 'teal',    shades: { 50: '#f0fdfa', 100: '#ccfbf1', 200: '#99f6e4', 300: '#5eead4', 400: '#2dd4bf', 500: '#14b8a6', 600: '#0d9488', 700: '#0f766e', 800: '#115e59', 900: '#134e4a', 950: '#042f2e' } },
  { name: 'cyan',    shades: { 50: '#ecfeff', 100: '#cffafe', 200: '#a5f3fc', 300: '#67e8f9', 400: '#22d3ee', 500: '#06b6d4', 600: '#0891b2', 700: '#0e7490', 800: '#155e75', 900: '#164e63', 950: '#083344' } },
  { name: 'sky',     shades: { 50: '#f0f9ff', 100: '#e0f2fe', 200: '#bae6fd', 300: '#7dd3fc', 400: '#38bdf8', 500: '#0ea5e9', 600: '#0284c7', 700: '#0369a1', 800: '#075985', 900: '#0c4a6e', 950: '#082f49' } },
  { name: 'blue',    shades: { 50: '#eff6ff', 100: '#dbeafe', 200: '#bfdbfe', 300: '#93c5fd', 400: '#60a5fa', 500: '#3b82f6', 600: '#2563eb', 700: '#1d4ed8', 800: '#1e40af', 900: '#1e3a8a', 950: '#172554' } },
  { name: 'indigo',  shades: { 50: '#eef2ff', 100: '#e0e7ff', 200: '#c7d2fe', 300: '#a5b4fc', 400: '#818cf8', 500: '#6366f1', 600: '#4f46e5', 700: '#4338ca', 800: '#3730a3', 900: '#312e81', 950: '#1e1b4b' } },
  { name: 'violet',  shades: { 50: '#f5f3ff', 100: '#ede9fe', 200: '#ddd6fe', 300: '#c4b5fd', 400: '#a78bfa', 500: '#8b5cf6', 600: '#7c3aed', 700: '#6d28d9', 800: '#5b21b6', 900: '#4c1d95', 950: '#2e1065' } },
  { name: 'purple',  shades: { 50: '#faf5ff', 100: '#f3e8ff', 200: '#e9d5ff', 300: '#d8b4fe', 400: '#c084fc', 500: '#a855f7', 600: '#9333ea', 700: '#7e22ce', 800: '#6b21a8', 900: '#581c87', 950: '#3b0764' } },
  { name: 'fuchsia', shades: { 50: '#fdf4ff', 100: '#fae8ff', 200: '#f5d0fe', 300: '#f0abfc', 400: '#e879f9', 500: '#d946ef', 600: '#c026d3', 700: '#a21caf', 800: '#86198f', 900: '#701a75', 950: '#4a044e' } },
  { name: 'pink',    shades: { 50: '#fdf2f8', 100: '#fce7f3', 200: '#fbcfe8', 300: '#f9a8d4', 400: '#f472b6', 500: '#ec4899', 600: '#db2777', 700: '#be185d', 800: '#9d174d', 900: '#831843', 950: '#500724' } },
  { name: 'rose',    shades: { 50: '#fff1f2', 100: '#ffe4e6', 200: '#fecdd3', 300: '#fda4af', 400: '#fb7185', 500: '#f43f5e', 600: '#e11d48', 700: '#be123c', 800: '#9f1239', 900: '#881337', 950: '#4c0519' } },
]);

function nearestTailwind(rgb: RGBA): { name: string; shade: number; hex: string; distance: number } {
  let best: { name: string; shade: number; hex: string; distance: number } | null = null;
  for (const row of TAILWIND_PALETTE) {
    for (const [shade, hex] of Object.entries(row.shades)) {
      const cand = parseHex(hex);
      const dr = cand.r - rgb.r;
      const dg = cand.g - rgb.g;
      const db = cand.b - rgb.b;
      const d = dr * dr + dg * dg + db * db;
      if (!best || d < best.distance) best = { name: row.name, shade: parseInt(shade, 10), hex, distance: d };
    }
  }
  if (!best) throw new ValidationError('Empty Tailwind palette — unreachable');
  return best;
}

function tailwindColorPicker(inputs: RunInputs): RunOutputs {
  const nameRaw = asString(inputs.name, '').toLowerCase();
  const shadeRaw = asNumber(inputs.shade, NaN);
  const colorRaw = asString(inputs.color, '');

  if (nameRaw) {
    const row = TAILWIND_PALETTE.find((r) => r.name === nameRaw);
    if (!row) {
      throw new ValidationError(
        `Unknown Tailwind color '${nameRaw}' — expected one of: ${TAILWIND_PALETTE.map((r) => r.name).join(', ')}`,
      );
    }
    if (!Number.isFinite(shadeRaw)) {
      // Return the full row.
      return { name: row.name, shades: row.shades };
    }
    const shadeStr = String(round(shadeRaw));
    const hex = row.shades[shadeStr];
    if (!hex) {
      throw new ValidationError(
        `Unknown shade '${shadeStr}' for color '${nameRaw}' — expected one of: ${Object.keys(row.shades).join(', ')}`,
      );
    }
    const rgb = parseHex(hex);
    return { name: row.name, shade: parseInt(shadeStr, 10), hex, rgb: formatRgb(rgb), hsl: formatHsl(rgbToHsl(rgb)) };
  }

  if (colorRaw) {
    const rgb = parseColor(colorRaw);
    const nearest = nearestTailwind(rgb);
    return {
      input: formatHex(rgb),
      nearest: {
        name: nearest.name,
        shade: nearest.shade,
        hex: nearest.hex,
        distance: round(Math.sqrt(nearest.distance), 2),
      },
    };
  }

  // No filter: return all hue families with their 500-shade swatch.
  return {
    palette: TAILWIND_PALETTE.map((r) => ({ name: r.name, hex_500: r.shades['500'] ?? null })),
  };
}

// `color.random_color` previously lived here. As of 2026-05-29 it was
// relocated to `fyxel-portal/src/lib/runners/random-data.ts` because the
// inventory now declares `runner_key: random-data` on that entry. The
// dispatcher resolves by `tools.runner_key`, so leaving a duplicate
// definition here would create silent precedence drift between two
// candidate handlers for the same `tool_id`. The new home shares its
// `crypto.getRandomValues` boundary with the other random-data tools
// (uuid_v4_generator, random_number, random_emoji) across 3 categories.
//
// The `randomByte()` helper that backed this handler was removed at the
// same time — it had no other in-file consumer. The shared color helpers
// (`formatHex` / `formatRgb` / `formatHsl` / `rgbToHsl`) stay; many other
// handlers in this runner still use them.

// Unused but exported for the future hybrid-mode dispatcher's sRGB linear
// helper imports. Keeping the symbol live prevents tree-shake-driven
// regression when the dispatcher lands. (Internally unused — silencing
// `noUnusedLocals` via an explicit re-export gate.)
export { srgbToLinear as __linearize_for_dispatcher__, linearToSrgb as __unlinearize_for_dispatcher__ };

// ────────────────────────────────────────────────────────────────────────
// Tool dispatch map.
// ────────────────────────────────────────────────────────────────────────

type ToolHandler = (inputs: RunInputs) => RunOutputs;

const HANDLERS: Record<string, ToolHandler> = {
  'color.color_picker': colorPicker,
  'color.color_converter': colorConverter,
  'color.color_palette': colorPalette,
  'color.color_shade_generator': colorShadeGenerator,
  'color.color_mixer': colorMixer,
  'color.contrast_checker': contrastChecker,
  'color.color_blindness_sim': colorBlindnessSim,
  'color.rgb_to_hex': rgbToHex,
  'color.hex_to_rgb': hexToRgb,
  'color.hsl_to_hex': hslToHex,
  'color.hex_to_hsl': hexToHsl,
  'color.font_pair_finder': fontPairFinder,
  'color.tailwind_color_picker': tailwindColorPicker,
};

/** Inventory `tool_id`s this runner is responsible for. Used by tests
 *  + the registry to detect drift against TOOLS_INVENTORY.json. */
export const COLOR_RUNNER_TOOL_IDS: readonly string[] = Object.freeze(Object.keys(HANDLERS));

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

const RUNNER_KEY = 'color-converter-runner';

/**
 * Execute a color-category tool. See module header for telemetry contract.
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
      errorMessage: `color-converter-runner does not handle tool '${toolId}'`,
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
    const errorCode = err instanceof ValidationError ? 'VALIDATION_FAILED' : 'HANDLER_THREW';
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

export const colorConverterRunner: RunnerModule = {
  key: RUNNER_KEY,
  categories: Object.freeze(['color']),
  run,
};

export default colorConverterRunner;
