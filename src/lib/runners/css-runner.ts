// CSS & Design category runner (RUNNER-css-runner — phase-5-tool-runners).
//
// Responsibilities
// ────────────────────────────────────────────────────────────────────────
// Implements all 15 css-category tools listed in
// `planning/TOOLS_INVENTORY.json#tools[?category_id=='css']`. Every tool
// dispatches to a pure-TS handler in this module — no network calls and
// no runtime library imports. The handlers produce CSS code strings (and
// in a few cases preview-helper outputs like Tailwind-class equivalents
// or numeric matrices) — they intentionally do NOT render to the DOM.
// The per-tool TOOL-* page is responsible for the `<style>`/`<iframe>`
// preview surface; the runner only owns the input → CSS-string
// transformation so the same module shape works in Vitest (jsdom) and in
// the future server-side hybrid dispatcher (PRD-29).
//
// Library-gated tool (NOT_IMPLEMENTED on entry)
// ────────────────────────────────────────────────────────────────────────
//   - `css.preprocessor_converter`  — true LESS/SCSS/SASS/Stylus parsing
//                                     needs `less` + `sass` + `stylus`
//                                     (each ~200 KB+). A naive regex
//                                     rewrite would silently misbehave on
//                                     nested rules / mixins / functions
//                                     and ship broken CSS — worse than
//                                     refusing the run. The per-tool task
//                                     `TOOL-css.preprocessor_converter`
//                                     will wire `less` + `sass` (Stylus is
//                                     deprecated upstream — Q owed) when
//                                     the page lands. CSS→CSS pass-through
//                                     is supported as a happy-path
//                                     short-circuit so the smoke test can
//                                     exercise the dispatch contract.
//
// Live tools (no library deps)
// ────────────────────────────────────────────────────────────────────────
// 14 tools ship LIVE: gradient_generator (linear/radial/conic with N
// color stops), box_shadow_generator (outset/inset stacks with custom
// blur/spread/color), border_radius_playground (per-corner % + px),
// glassmorphism (backdrop-filter blur + rgba + border + shadow),
// triangle_generator (border trick — 4 directions × 2 sizes), clippath
// (presets + custom polygon), cubic_bezier (CSS string + curve sample
// points for preview), loader_generator (8 spinner variants), checkbox
// + switch + glitch_generator (CSS effect generators), pattern_generator
// (5 background patterns), flexbox/grid_generator (visual layout CSS
// builders).
//
// Why all 15 in one file
// ────────────────────────────────────────────────────────────────────────
// Same rationale as text-runner / json_data-runner / encoding_security-runner
// / code-runner / color-converter-runner: one Vite chunk per runner
// keeps the dispatcher's lazy-import boundary surface flat. Median
// handler is <30 LoC of pure CSS-string assembly; the longest is the
// pattern + loader handlers which each carry small preset libraries.
//
// Telemetry contract
// ────────────────────────────────────────────────────────────────────────
// `run()` always emits ONE pair of events: `tool.run.started` at entry
// and either `tool.run.completed` or `tool.run.failed` at exit. Never
// emits both terminal events. Handler exceptions are caught and surface
// as `tool.run.failed` with the canonical error codes
// (`UNKNOWN_TOOL` / `VALIDATION_FAILED` / `NOT_IMPLEMENTED` /
// `HANDLER_THREW`). Mirror of color-converter-runner's contract.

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

class NotImplementedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NotImplementedError';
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

function asBoolean(v: unknown, fallback = false): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string') {
    if (v === 'true' || v === '1') return true;
    if (v === 'false' || v === '0') return false;
  }
  return fallback;
}

function asArray(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

function round(n: number, places = 2): number {
  const p = Math.pow(10, places);
  return Math.round(n * p) / p;
}

function validHex(s: string): boolean {
  return /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(s);
}

function validColor(s: string): boolean {
  // Accept hex, rgb/rgba(), hsl/hsla(), and a small named subset so the
  // generators can take any reasonable CSS color literal without dragging
  // in a full color parser (TOOL-color-* owns that).
  if (validHex(s)) return true;
  if (/^(rgb|rgba|hsl|hsla|hsv|hsva)\(/i.test(s)) return true;
  if (/^(black|white|red|green|blue|yellow|cyan|magenta|gray|grey|transparent|currentColor|inherit|none)$/i.test(s)) {
    return true;
  }
  return false;
}

function requireColor(inputs: RunInputs, key: string, fallback?: string): string {
  const raw = inputs[key];
  if (raw === undefined || raw === null || raw === '') {
    if (fallback !== undefined) return fallback;
    throw new ValidationError(`Required input '${key}' must be a CSS color`);
  }
  if (typeof raw !== 'string') {
    throw new ValidationError(`Input '${key}' must be a string CSS color`);
  }
  if (!validColor(raw)) {
    throw new ValidationError(`Input '${key}' is not a valid CSS color: '${raw}'`);
  }
  return raw;
}

// ────────────────────────────────────────────────────────────────────────
// 1. css.gradient_generator
// ────────────────────────────────────────────────────────────────────────
//
// Inputs (inventory):
//   - type      'linear' | 'radial' | 'conic'   default 'linear'
//   - colors    array of { color: string, stop?: number (0-100) }
//                OR array of string (auto-distributed stops)
//   - angle     number (deg) — linear only, default 90
//   - shape     'circle' | 'ellipse' — radial only, default 'ellipse'
//   - position  string — radial/conic, default 'center'
//
// Outputs:
//   - css       full `background-image: ...gradient(...);` declaration
//   - value     just the `...gradient(...)` value (without `background-image:`)

interface GradientStop {
  color: string;
  stop?: number;
}

function normalizeStops(raw: unknown): GradientStop[] {
  const arr = asArray(raw);
  if (arr.length === 0) {
    throw new ValidationError("Input 'colors' must be a non-empty array");
  }
  const stops: GradientStop[] = [];
  for (const entry of arr) {
    if (typeof entry === 'string') {
      if (!validColor(entry)) {
        throw new ValidationError(`Invalid color stop: '${entry}'`);
      }
      stops.push({ color: entry });
      continue;
    }
    if (entry && typeof entry === 'object') {
      const obj = entry as { color?: unknown; stop?: unknown };
      const color = typeof obj.color === 'string' ? obj.color : '';
      if (!validColor(color)) {
        throw new ValidationError(`Invalid color stop: '${color}'`);
      }
      const stopVal = obj.stop;
      if (stopVal === undefined || stopVal === null) {
        stops.push({ color });
      } else {
        const n = asNumber(stopVal, NaN);
        if (!Number.isFinite(n)) {
          throw new ValidationError(`Color stop position must be a number: '${String(stopVal)}'`);
        }
        stops.push({ color, stop: clamp(n, 0, 100) });
      }
      continue;
    }
    throw new ValidationError(`Color stop must be a string or { color, stop? } object`);
  }
  return stops;
}

function formatStops(stops: GradientStop[]): string {
  return stops
    .map((s) => (s.stop === undefined ? s.color : `${s.color} ${round(s.stop, 2)}%`))
    .join(', ');
}

function gradientGenerator(inputs: RunInputs): RunOutputs {
  const type = asString(inputs.type, 'linear');
  if (type !== 'linear' && type !== 'radial' && type !== 'conic') {
    throw new ValidationError(`Gradient type must be linear/radial/conic; got '${type}'`);
  }
  const stops = normalizeStops(inputs.colors);
  const stopStr = formatStops(stops);

  let value: string;
  if (type === 'linear') {
    const angle = asNumber(inputs.angle, 90);
    value = `linear-gradient(${round(angle, 2)}deg, ${stopStr})`;
  } else if (type === 'radial') {
    const shape = asString(inputs.shape, 'ellipse');
    if (shape !== 'circle' && shape !== 'ellipse') {
      throw new ValidationError(`Radial shape must be circle/ellipse; got '${shape}'`);
    }
    const position = asString(inputs.position, 'center');
    value = `radial-gradient(${shape} at ${position}, ${stopStr})`;
  } else {
    // conic
    const angle = asNumber(inputs.angle, 0);
    const position = asString(inputs.position, 'center');
    value = `conic-gradient(from ${round(angle, 2)}deg at ${position}, ${stopStr})`;
  }

  return {
    css: `background-image: ${value};`,
    value,
    type,
    stop_count: stops.length,
  };
}

// ────────────────────────────────────────────────────────────────────────
// 2. css.box_shadow_generator
// ────────────────────────────────────────────────────────────────────────
//
// Inputs:
//   - shadows   array of { x?, y?, blur?, spread?, color?, inset? }
//                OR single object with same fields (single-shadow shorthand)
//   - x         number (px) — single-shadow shorthand, default 0
//   - y         number (px) — single-shadow shorthand, default 4
//   - blur      number (px) — single-shadow shorthand, default 8
//   - spread    number (px) — single-shadow shorthand, default 0
//   - color     CSS color — single-shadow shorthand, default rgba(0,0,0,0.25)
//   - inset     boolean — single-shadow shorthand, default false
//
// Outputs:
//   - css       `box-shadow: ...;` declaration
//   - value     just the value
//   - layer_count   number of stacked shadows

interface ShadowLayer {
  x: number;
  y: number;
  blur: number;
  spread: number;
  color: string;
  inset: boolean;
}

function normalizeShadow(obj: Record<string, unknown>): ShadowLayer {
  const colorRaw = typeof obj.color === 'string' && obj.color.length > 0 ? obj.color : 'rgba(0, 0, 0, 0.25)';
  if (!validColor(colorRaw)) {
    throw new ValidationError(`Shadow color is not a valid CSS color: '${colorRaw}'`);
  }
  return {
    x: asNumber(obj.x, 0),
    y: asNumber(obj.y, 4),
    blur: Math.max(0, asNumber(obj.blur, 8)),
    spread: asNumber(obj.spread, 0),
    color: colorRaw,
    inset: asBoolean(obj.inset, false),
  };
}

function formatShadow(s: ShadowLayer): string {
  const prefix = s.inset ? 'inset ' : '';
  return `${prefix}${round(s.x, 2)}px ${round(s.y, 2)}px ${round(s.blur, 2)}px ${round(s.spread, 2)}px ${s.color}`;
}

function boxShadowGenerator(inputs: RunInputs): RunOutputs {
  let layers: ShadowLayer[];
  if (Array.isArray(inputs.shadows)) {
    if (inputs.shadows.length === 0) {
      throw new ValidationError("Input 'shadows' must be a non-empty array");
    }
    layers = inputs.shadows.map((entry) => {
      if (!entry || typeof entry !== 'object') {
        throw new ValidationError(`Each shadow must be an object`);
      }
      return normalizeShadow(entry as Record<string, unknown>);
    });
  } else {
    layers = [normalizeShadow(inputs as Record<string, unknown>)];
  }
  const value = layers.map(formatShadow).join(', ');
  return {
    css: `box-shadow: ${value};`,
    value,
    layer_count: layers.length,
  };
}

// ────────────────────────────────────────────────────────────────────────
// 3. css.border_radius_playground
// ────────────────────────────────────────────────────────────────────────
//
// Inputs:
//   - mode      'uniform' | 'corners' | 'elliptical'   default 'uniform'
//   - radius    number — uniform mode, default 8
//   - unit      'px' | '%' | 'rem'      default 'px'
//   - top_left, top_right, bottom_right, bottom_left — number, corners mode
//   - h_*, v_*  pairs for elliptical mode
//
// Outputs:
//   - css       `border-radius: ...;` declaration
//   - value     value only
//   - mode      echoed mode for the UI

function borderRadiusPlayground(inputs: RunInputs): RunOutputs {
  const mode = asString(inputs.mode, 'uniform');
  const unit = asString(inputs.unit, 'px');
  if (!['px', '%', 'rem', 'em'].includes(unit)) {
    throw new ValidationError(`Unit must be one of px/%/rem/em; got '${unit}'`);
  }
  let value: string;
  if (mode === 'uniform') {
    const r = Math.max(0, asNumber(inputs.radius, 8));
    value = `${round(r, 2)}${unit}`;
  } else if (mode === 'corners') {
    const tl = Math.max(0, asNumber(inputs.top_left, 0));
    const tr = Math.max(0, asNumber(inputs.top_right, 0));
    const br = Math.max(0, asNumber(inputs.bottom_right, 0));
    const bl = Math.max(0, asNumber(inputs.bottom_left, 0));
    value = `${round(tl, 2)}${unit} ${round(tr, 2)}${unit} ${round(br, 2)}${unit} ${round(bl, 2)}${unit}`;
  } else if (mode === 'elliptical') {
    const h_tl = Math.max(0, asNumber(inputs.h_top_left, 0));
    const h_tr = Math.max(0, asNumber(inputs.h_top_right, 0));
    const h_br = Math.max(0, asNumber(inputs.h_bottom_right, 0));
    const h_bl = Math.max(0, asNumber(inputs.h_bottom_left, 0));
    const v_tl = Math.max(0, asNumber(inputs.v_top_left, 0));
    const v_tr = Math.max(0, asNumber(inputs.v_top_right, 0));
    const v_br = Math.max(0, asNumber(inputs.v_bottom_right, 0));
    const v_bl = Math.max(0, asNumber(inputs.v_bottom_left, 0));
    value =
      `${round(h_tl, 2)}${unit} ${round(h_tr, 2)}${unit} ${round(h_br, 2)}${unit} ${round(h_bl, 2)}${unit} / ` +
      `${round(v_tl, 2)}${unit} ${round(v_tr, 2)}${unit} ${round(v_br, 2)}${unit} ${round(v_bl, 2)}${unit}`;
  } else {
    throw new ValidationError(`Mode must be uniform/corners/elliptical; got '${mode}'`);
  }
  return {
    css: `border-radius: ${value};`,
    value,
    mode,
  };
}

// ────────────────────────────────────────────────────────────────────────
// 4. css.glassmorphism
// ────────────────────────────────────────────────────────────────────────
//
// Inputs:
//   - blur       number (px)              default 10
//   - opacity    number (0-1)             default 0.2
//   - tint       CSS color (base for rgba) default '#ffffff'
//   - border     boolean                  default true
//   - border_color  CSS color             default 'rgba(255,255,255,0.18)'
//   - radius     number (px)              default 16
//   - shadow     boolean                  default true

function glassmorphism(inputs: RunInputs): RunOutputs {
  const blur = Math.max(0, asNumber(inputs.blur, 10));
  const opacity = clamp(asNumber(inputs.opacity, 0.2), 0, 1);
  const tint = inputs.tint ? requireColor(inputs, 'tint') : '#ffffff';
  const showBorder = asBoolean(inputs.border, true);
  const borderColor = inputs.border_color
    ? requireColor(inputs, 'border_color')
    : 'rgba(255, 255, 255, 0.18)';
  const radius = Math.max(0, asNumber(inputs.radius, 16));
  const withShadow = asBoolean(inputs.shadow, true);

  // Compose rgba(...) from a hex tint when possible; otherwise wrap the
  // color literal in a tint-aware comment so the user can replace it.
  let bg: string;
  const hexMatch = /^#([0-9a-f]{6})$/i.exec(tint);
  if (hexMatch) {
    const r = parseInt(hexMatch[1]!.slice(0, 2), 16);
    const g = parseInt(hexMatch[1]!.slice(2, 4), 16);
    const b = parseInt(hexMatch[1]!.slice(4, 6), 16);
    bg = `rgba(${r}, ${g}, ${b}, ${round(opacity, 2)})`;
  } else {
    bg = `color-mix(in srgb, ${tint} ${round(opacity * 100, 0)}%, transparent)`;
  }

  const lines: string[] = [
    `background: ${bg};`,
    `backdrop-filter: blur(${round(blur, 2)}px);`,
    `-webkit-backdrop-filter: blur(${round(blur, 2)}px);`,
    `border-radius: ${round(radius, 2)}px;`,
  ];
  if (showBorder) lines.push(`border: 1px solid ${borderColor};`);
  if (withShadow) lines.push(`box-shadow: 0 8px 32px 0 rgba(31, 38, 135, 0.37);`);

  const css = lines.join('\n');
  return {
    css,
    background: bg,
    backdrop_filter: `blur(${round(blur, 2)}px)`,
    line_count: lines.length,
  };
}

// ────────────────────────────────────────────────────────────────────────
// 5. css.triangle_generator
// ────────────────────────────────────────────────────────────────────────
//
// Inputs:
//   - direction  'up' | 'down' | 'left' | 'right'   default 'up'
//   - size       number (px)                          default 20
//   - color      CSS color                            default '#3b82f6'

function triangleGenerator(inputs: RunInputs): RunOutputs {
  const direction = asString(inputs.direction, 'up');
  if (!['up', 'down', 'left', 'right'].includes(direction)) {
    throw new ValidationError(`Direction must be up/down/left/right; got '${direction}'`);
  }
  const size = Math.max(1, asNumber(inputs.size, 20));
  const color = inputs.color ? requireColor(inputs, 'color') : '#3b82f6';
  const s = round(size, 2);

  // Border-trick: zero-size box with 3 transparent borders + 1 colored.
  let borders: string;
  switch (direction) {
    case 'up':
      borders =
        `border-left: ${s}px solid transparent;\n` +
        `border-right: ${s}px solid transparent;\n` +
        `border-bottom: ${s}px solid ${color};`;
      break;
    case 'down':
      borders =
        `border-left: ${s}px solid transparent;\n` +
        `border-right: ${s}px solid transparent;\n` +
        `border-top: ${s}px solid ${color};`;
      break;
    case 'left':
      borders =
        `border-top: ${s}px solid transparent;\n` +
        `border-bottom: ${s}px solid transparent;\n` +
        `border-right: ${s}px solid ${color};`;
      break;
    case 'right':
    default:
      borders =
        `border-top: ${s}px solid transparent;\n` +
        `border-bottom: ${s}px solid transparent;\n` +
        `border-left: ${s}px solid ${color};`;
      break;
  }
  const css = `width: 0;\nheight: 0;\n${borders}`;
  return { css, direction, size: s, color };
}

// ────────────────────────────────────────────────────────────────────────
// 6. css.clippath_generator
// ────────────────────────────────────────────────────────────────────────
//
// Inputs:
//   - preset    string — name of a preset clip-path (optional)
//   - points    array of [x, y] in percent — custom polygon
//
// Outputs:
//   - css       `clip-path: polygon(...);`
//   - value     value only
//   - preset    echoed
//   - points    normalized point list

const CLIPPATH_PRESETS: Record<string, ReadonlyArray<readonly [number, number]>> = {
  triangle: [[50, 0], [0, 100], [100, 100]],
  trapezoid: [[20, 0], [80, 0], [100, 100], [0, 100]],
  parallelogram: [[25, 0], [100, 0], [75, 100], [0, 100]],
  rhombus: [[50, 0], [100, 50], [50, 100], [0, 50]],
  pentagon: [[50, 0], [100, 38], [82, 100], [18, 100], [0, 38]],
  hexagon: [[25, 0], [75, 0], [100, 50], [75, 100], [25, 100], [0, 50]],
  star: [
    [50, 0], [61, 35], [98, 35], [68, 57], [79, 91],
    [50, 70], [21, 91], [32, 57], [2, 35], [39, 35],
  ],
  arrow: [[0, 20], [60, 20], [60, 0], [100, 50], [60, 100], [60, 80], [0, 80]],
  speech_bubble: [[0, 0], [100, 0], [100, 75], [75, 75], [75, 100], [50, 75], [0, 75]],
  zigzag: [[0, 0], [100, 0], [100, 75], [80, 90], [60, 75], [40, 90], [20, 75], [0, 90]],
} as const;

function clippathGenerator(inputs: RunInputs): RunOutputs {
  const preset = asString(inputs.preset, '');
  let points: ReadonlyArray<readonly [number, number]>;

  if (preset) {
    const found = CLIPPATH_PRESETS[preset];
    if (!found) {
      throw new ValidationError(
        `Unknown clip-path preset '${preset}'. Valid: ${Object.keys(CLIPPATH_PRESETS).join(', ')}`,
      );
    }
    points = found;
  } else if (Array.isArray(inputs.points)) {
    const arr = inputs.points;
    if (arr.length < 3) {
      throw new ValidationError(`A polygon needs at least 3 points; got ${arr.length}`);
    }
    points = arr.map((pt, i) => {
      if (!Array.isArray(pt) || pt.length < 2) {
        throw new ValidationError(`Point #${i} must be a [x, y] tuple`);
      }
      const x = asNumber(pt[0], NaN);
      const y = asNumber(pt[1], NaN);
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        throw new ValidationError(`Point #${i} contains non-numeric coordinates`);
      }
      return [clamp(x, 0, 100), clamp(y, 0, 100)] as const;
    });
  } else {
    throw new ValidationError(`Must provide either 'preset' or 'points'`);
  }

  const value = `polygon(${points.map((p) => `${round(p[0], 2)}% ${round(p[1], 2)}%`).join(', ')})`;
  return {
    css: `clip-path: ${value};`,
    value,
    preset: preset || null,
    points: points.map((p) => [p[0], p[1]]),
  };
}

// ────────────────────────────────────────────────────────────────────────
// 7. css.cubic_bezier
// ────────────────────────────────────────────────────────────────────────
//
// Inputs:
//   - p1x, p1y, p2x, p2y   numbers — control points (x ∈ [0,1])
//   - preset               string — overrides p* if given (ease-in-out, etc)
//   - sample_count         number — number of curve samples (for preview)
//
// Outputs:
//   - css                  `transition-timing-function: cubic-bezier(...);`
//   - value                value only
//   - samples              [[t, y], ...]   N+1 samples for graphing

const BEZIER_PRESETS: Record<string, [number, number, number, number]> = {
  linear: [0, 0, 1, 1],
  ease: [0.25, 0.1, 0.25, 1],
  'ease-in': [0.42, 0, 1, 1],
  'ease-out': [0, 0, 0.58, 1],
  'ease-in-out': [0.42, 0, 0.58, 1],
  'ease-in-quad': [0.55, 0.085, 0.68, 0.53],
  'ease-out-quad': [0.25, 0.46, 0.45, 0.94],
  'ease-in-out-quad': [0.455, 0.03, 0.515, 0.955],
  'ease-in-cubic': [0.55, 0.055, 0.675, 0.19],
  'ease-out-cubic': [0.215, 0.61, 0.355, 1],
  'ease-in-out-cubic': [0.645, 0.045, 0.355, 1],
};

function sampleBezier(p1x: number, p1y: number, p2x: number, p2y: number, steps: number): [number, number][] {
  // Sample the curve parametrically — x and y are both cubic polynomials
  // of t. This is exactly what the CSS spec evaluates internally, so the
  // samples match real-world animation curves.
  const samples: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const ct = 1 - t;
    // Bezier: B(t) = 3(1-t)²t·P1 + 3(1-t)t²·P2 + t³·P3 (P0 = (0,0), P3 = (1,1))
    const x = 3 * ct * ct * t * p1x + 3 * ct * t * t * p2x + t * t * t;
    const y = 3 * ct * ct * t * p1y + 3 * ct * t * t * p2y + t * t * t;
    samples.push([round(x, 4), round(y, 4)]);
  }
  return samples;
}

function cubicBezier(inputs: RunInputs): RunOutputs {
  const preset = asString(inputs.preset, '');
  let p1x: number, p1y: number, p2x: number, p2y: number;
  if (preset) {
    const found = BEZIER_PRESETS[preset];
    if (!found) {
      throw new ValidationError(
        `Unknown bezier preset '${preset}'. Valid: ${Object.keys(BEZIER_PRESETS).join(', ')}`,
      );
    }
    [p1x, p1y, p2x, p2y] = found;
  } else {
    p1x = clamp(asNumber(inputs.p1x, 0.42), 0, 1);
    p1y = asNumber(inputs.p1y, 0);
    p2x = clamp(asNumber(inputs.p2x, 0.58), 0, 1);
    p2y = asNumber(inputs.p2y, 1);
  }
  const sampleCount = clamp(Math.floor(asNumber(inputs.sample_count, 20)), 2, 1000);
  const samples = sampleBezier(p1x, p1y, p2x, p2y, sampleCount);
  const value = `cubic-bezier(${round(p1x, 3)}, ${round(p1y, 3)}, ${round(p2x, 3)}, ${round(p2y, 3)})`;
  return {
    css: `transition-timing-function: ${value};`,
    value,
    p1x: round(p1x, 3),
    p1y: round(p1y, 3),
    p2x: round(p2x, 3),
    p2y: round(p2y, 3),
    samples,
  };
}

// ────────────────────────────────────────────────────────────────────────
// 8. css.loader_generator
// ────────────────────────────────────────────────────────────────────────
//
// Inputs:
//   - variant   'spinner' | 'dual_ring' | 'dots_bounce' | 'pulse' |
//                'bars' | 'ripple' | 'ellipsis' | 'fading_circle'
//   - size      number (px)   default 40
//   - color     CSS color     default '#3b82f6'
//   - duration  number (s)    default 1.2

const LOADER_VARIANTS = [
  'spinner',
  'dual_ring',
  'dots_bounce',
  'pulse',
  'bars',
  'ripple',
  'ellipsis',
  'fading_circle',
] as const;

function loaderGenerator(inputs: RunInputs): RunOutputs {
  const variant = asString(inputs.variant, 'spinner');
  if (!(LOADER_VARIANTS as readonly string[]).includes(variant)) {
    throw new ValidationError(
      `Loader variant must be one of ${LOADER_VARIANTS.join(', ')}; got '${variant}'`,
    );
  }
  const size = Math.max(8, asNumber(inputs.size, 40));
  const color = inputs.color ? requireColor(inputs, 'color') : '#3b82f6';
  const duration = Math.max(0.1, asNumber(inputs.duration, 1.2));
  const s = round(size, 0);
  const d = round(duration, 2);

  let css = '';
  switch (variant) {
    case 'spinner':
      css =
        `.loader {\n  width: ${s}px;\n  height: ${s}px;\n  border: ${Math.max(2, Math.round(size / 10))}px solid #e5e7eb;\n` +
        `  border-top-color: ${color};\n  border-radius: 50%;\n  animation: loader-spin ${d}s linear infinite;\n}\n` +
        `@keyframes loader-spin { to { transform: rotate(360deg); } }`;
      break;
    case 'dual_ring':
      css =
        `.loader { width: ${s}px; height: ${s}px; }\n` +
        `.loader::after {\n  content: ' ';\n  display: block;\n  width: ${s}px;\n  height: ${s}px;\n` +
        `  border-radius: 50%;\n  border: ${Math.max(2, Math.round(size / 12))}px solid ${color};\n` +
        `  border-color: ${color} transparent ${color} transparent;\n` +
        `  animation: loader-dual ${d}s linear infinite;\n}\n` +
        `@keyframes loader-dual { to { transform: rotate(360deg); } }`;
      break;
    case 'dots_bounce':
      css =
        `.loader { display: inline-flex; gap: ${Math.round(size / 8)}px; }\n` +
        `.loader span {\n  width: ${Math.round(size / 4)}px;\n  height: ${Math.round(size / 4)}px;\n` +
        `  background: ${color};\n  border-radius: 50%;\n  animation: loader-bounce ${d}s infinite ease-in-out;\n}\n` +
        `.loader span:nth-child(2) { animation-delay: ${round(d / 6, 2)}s; }\n` +
        `.loader span:nth-child(3) { animation-delay: ${round(d / 3, 2)}s; }\n` +
        `@keyframes loader-bounce { 0%, 80%, 100% { transform: scale(0); } 40% { transform: scale(1); } }`;
      break;
    case 'pulse':
      css =
        `.loader {\n  width: ${s}px;\n  height: ${s}px;\n  background: ${color};\n  border-radius: 50%;\n` +
        `  animation: loader-pulse ${d}s ease-in-out infinite;\n}\n` +
        `@keyframes loader-pulse { 0%, 100% { transform: scale(0.4); opacity: 0.5; } 50% { transform: scale(1); opacity: 1; } }`;
      break;
    case 'bars':
      css =
        `.loader { display: inline-flex; align-items: center; gap: ${Math.round(size / 12)}px; height: ${s}px; }\n` +
        `.loader span { display: inline-block; width: ${Math.round(size / 8)}px; height: 100%;\n` +
        `  background: ${color}; animation: loader-bars ${d}s ease-in-out infinite; }\n` +
        `.loader span:nth-child(2) { animation-delay: ${round(d / 8, 2)}s; }\n` +
        `.loader span:nth-child(3) { animation-delay: ${round(d / 4, 2)}s; }\n` +
        `.loader span:nth-child(4) { animation-delay: ${round((3 * d) / 8, 2)}s; }\n` +
        `@keyframes loader-bars { 0%, 40%, 100% { transform: scaleY(0.4); } 20% { transform: scaleY(1); } }`;
      break;
    case 'ripple':
      css =
        `.loader { position: relative; width: ${s}px; height: ${s}px; }\n` +
        `.loader::before, .loader::after {\n  content: ''; position: absolute; inset: 0;\n` +
        `  border: ${Math.max(2, Math.round(size / 16))}px solid ${color}; border-radius: 50%;\n` +
        `  animation: loader-ripple ${d}s cubic-bezier(0,0.2,0.8,1) infinite;\n}\n` +
        `.loader::after { animation-delay: ${round(d / 2, 2)}s; }\n` +
        `@keyframes loader-ripple { 0% { transform: scale(0); opacity: 1; } 100% { transform: scale(1); opacity: 0; } }`;
      break;
    case 'ellipsis':
      css =
        `.loader { display: inline-flex; gap: ${Math.round(size / 10)}px; }\n` +
        `.loader span { width: ${Math.round(size / 5)}px; height: ${Math.round(size / 5)}px; border-radius: 50%; background: ${color}; }\n` +
        `.loader span:nth-child(1) { animation: loader-ellipsis-grow ${d}s infinite; }\n` +
        `.loader span:nth-child(2) { animation: loader-ellipsis-move ${d}s infinite; }\n` +
        `.loader span:nth-child(3) { animation: loader-ellipsis-move ${d}s infinite; animation-delay: ${round(d / 6, 2)}s; }\n` +
        `.loader span:nth-child(4) { animation: loader-ellipsis-shrink ${d}s infinite; }\n` +
        `@keyframes loader-ellipsis-grow { 0% { transform: scale(0); } 100% { transform: scale(1); } }\n` +
        `@keyframes loader-ellipsis-shrink { 0% { transform: scale(1); } 100% { transform: scale(0); } }\n` +
        `@keyframes loader-ellipsis-move { 0% { transform: translate(0); } 100% { transform: translate(${Math.round(size / 4)}px); } }`;
      break;
    case 'fading_circle':
    default:
      css =
        `.loader { position: relative; width: ${s}px; height: ${s}px; }\n` +
        `.loader span { position: absolute; inset: 0; }\n` +
        `.loader span::before {\n  content: ''; display: block; margin: 0 auto;\n` +
        `  width: ${Math.round(size / 8)}px; height: ${Math.round(size / 4)}px;\n` +
        `  background: ${color}; border-radius: 999px;\n` +
        `  animation: loader-fade ${d}s linear infinite;\n}\n` +
        `@keyframes loader-fade { 0%, 39%, 100% { opacity: 0; } 40% { opacity: 1; } }`;
      break;
  }

  return { css, variant, size: s, color, duration: d };
}

// ────────────────────────────────────────────────────────────────────────
// 9. css.checkbox_generator
// ────────────────────────────────────────────────────────────────────────
//
// Inputs:
//   - size       number (px)        default 20
//   - color      CSS color (checked default '#3b82f6')
//   - radius     number (px)        default 4
//   - border_color  CSS color        default '#d1d5db'

function checkboxGenerator(inputs: RunInputs): RunOutputs {
  const size = Math.max(8, asNumber(inputs.size, 20));
  const color = inputs.color ? requireColor(inputs, 'color') : '#3b82f6';
  const radius = Math.max(0, asNumber(inputs.radius, 4));
  const borderColor = inputs.border_color ? requireColor(inputs, 'border_color') : '#d1d5db';
  const s = round(size, 0);

  const css =
    `.custom-checkbox {\n` +
    `  appearance: none;\n  -webkit-appearance: none;\n` +
    `  width: ${s}px;\n  height: ${s}px;\n` +
    `  border: 2px solid ${borderColor};\n  border-radius: ${round(radius, 2)}px;\n` +
    `  background: #ffffff;\n  cursor: pointer;\n  position: relative;\n` +
    `  transition: background 120ms ease, border-color 120ms ease;\n}\n` +
    `.custom-checkbox:checked {\n  background: ${color};\n  border-color: ${color};\n}\n` +
    `.custom-checkbox:checked::after {\n  content: '';\n  position: absolute;\n` +
    `  left: ${round(s * 0.3, 1)}px;\n  top: ${round(s * 0.1, 1)}px;\n` +
    `  width: ${round(s * 0.25, 1)}px;\n  height: ${round(s * 0.5, 1)}px;\n` +
    `  border: solid #ffffff;\n  border-width: 0 2px 2px 0;\n  transform: rotate(45deg);\n}`;

  return { css, size: s, color, radius: round(radius, 2) };
}

// ────────────────────────────────────────────────────────────────────────
// 10. css.switch_generator
// ────────────────────────────────────────────────────────────────────────
//
// Inputs:
//   - width      number (px)   default 44
//   - height     number (px)   default 24
//   - color_on   CSS color     default '#3b82f6'
//   - color_off  CSS color     default '#d1d5db'

function switchGenerator(inputs: RunInputs): RunOutputs {
  const width = Math.max(16, asNumber(inputs.width, 44));
  const height = Math.max(8, asNumber(inputs.height, 24));
  const colorOn = inputs.color_on ? requireColor(inputs, 'color_on') : '#3b82f6';
  const colorOff = inputs.color_off ? requireColor(inputs, 'color_off') : '#d1d5db';
  const w = round(width, 0);
  const h = round(height, 0);
  const knob = round(height - 4, 0);
  const travel = round(width - height, 0);

  const css =
    `.custom-switch {\n  appearance: none;\n  -webkit-appearance: none;\n` +
    `  width: ${w}px;\n  height: ${h}px;\n  border-radius: ${Math.round(h / 2)}px;\n` +
    `  background: ${colorOff};\n  position: relative;\n  cursor: pointer;\n` +
    `  transition: background 200ms ease;\n}\n` +
    `.custom-switch::before {\n  content: '';\n  position: absolute;\n  top: 2px;\n  left: 2px;\n` +
    `  width: ${knob}px;\n  height: ${knob}px;\n  border-radius: 50%;\n` +
    `  background: #ffffff;\n  box-shadow: 0 1px 2px rgba(0,0,0,0.2);\n` +
    `  transition: transform 200ms ease;\n}\n` +
    `.custom-switch:checked {\n  background: ${colorOn};\n}\n` +
    `.custom-switch:checked::before {\n  transform: translateX(${travel}px);\n}`;

  return { css, width: w, height: h, color_on: colorOn, color_off: colorOff };
}

// ────────────────────────────────────────────────────────────────────────
// 11. css.glitch_generator
// ────────────────────────────────────────────────────────────────────────
//
// Inputs:
//   - text       string             default 'GLITCH'
//   - color_a    CSS color           default '#ff00ff'
//   - color_b    CSS color           default '#00ffff'
//   - duration   number (s)          default 1.5

function glitchGenerator(inputs: RunInputs): RunOutputs {
  const text = asString(inputs.text, 'GLITCH');
  const colorA = inputs.color_a ? requireColor(inputs, 'color_a') : '#ff00ff';
  const colorB = inputs.color_b ? requireColor(inputs, 'color_b') : '#00ffff';
  const duration = Math.max(0.2, asNumber(inputs.duration, 1.5));
  const d = round(duration, 2);
  // Escape any single-quotes in text for safe embedding in CSS `content`.
  const escaped = text.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

  const css =
    `.glitch {\n  position: relative;\n  font-weight: 700;\n  color: #ffffff;\n` +
    `  animation: glitch-skew ${round(d * 4, 2)}s infinite linear alternate-reverse;\n}\n` +
    `.glitch::before, .glitch::after {\n  content: '${escaped}';\n` +
    `  position: absolute;\n  top: 0; left: 0;\n  width: 100%;\n  overflow: hidden;\n}\n` +
    `.glitch::before {\n  color: ${colorA};\n  animation: glitch-anim-1 ${d}s infinite linear alternate-reverse;\n` +
    `  clip-path: polygon(0 0, 100% 0, 100% 33%, 0 33%);\n}\n` +
    `.glitch::after {\n  color: ${colorB};\n  animation: glitch-anim-2 ${d}s infinite linear alternate-reverse;\n` +
    `  clip-path: polygon(0 67%, 100% 67%, 100% 100%, 0 100%);\n}\n` +
    `@keyframes glitch-anim-1 { 0% { transform: translate(0); } 100% { transform: translate(-3px, 1px); } }\n` +
    `@keyframes glitch-anim-2 { 0% { transform: translate(0); } 100% { transform: translate(3px, -1px); } }\n` +
    `@keyframes glitch-skew { 0% { transform: skew(0deg); } 50% { transform: skew(2deg); } 100% { transform: skew(-1deg); } }`;

  const html = `<span class="glitch">${escaped}</span>`;
  return { css, html, text, color_a: colorA, color_b: colorB, duration: d };
}

// ────────────────────────────────────────────────────────────────────────
// 12. css.pattern_generator
// ────────────────────────────────────────────────────────────────────────
//
// Inputs:
//   - pattern    'stripes' | 'dots' | 'checkerboard' | 'grid' | 'diagonal_lines'
//   - color_a    CSS color   default '#f3f4f6'
//   - color_b    CSS color   default '#9ca3af'
//   - size       number (px)  default 20

const PATTERN_VARIANTS = ['stripes', 'dots', 'checkerboard', 'grid', 'diagonal_lines'] as const;

function patternGenerator(inputs: RunInputs): RunOutputs {
  const pattern = asString(inputs.pattern, 'stripes');
  if (!(PATTERN_VARIANTS as readonly string[]).includes(pattern)) {
    throw new ValidationError(
      `Pattern must be one of ${PATTERN_VARIANTS.join(', ')}; got '${pattern}'`,
    );
  }
  const colorA = inputs.color_a ? requireColor(inputs, 'color_a') : '#f3f4f6';
  const colorB = inputs.color_b ? requireColor(inputs, 'color_b') : '#9ca3af';
  const size = Math.max(2, asNumber(inputs.size, 20));
  const s = round(size, 0);
  const half = round(size / 2, 0);

  let bgImage = '';
  let bgSize = '';
  switch (pattern) {
    case 'stripes':
      bgImage = `repeating-linear-gradient(45deg, ${colorA} 0, ${colorA} ${s}px, ${colorB} ${s}px, ${colorB} ${s * 2}px)`;
      bgSize = `${s * 2}px ${s * 2}px`;
      break;
    case 'dots':
      bgImage = `radial-gradient(circle, ${colorB} 25%, transparent 26%)`;
      bgSize = `${s}px ${s}px`;
      break;
    case 'checkerboard':
      bgImage =
        `linear-gradient(45deg, ${colorB} 25%, transparent 25%), ` +
        `linear-gradient(-45deg, ${colorB} 25%, transparent 25%), ` +
        `linear-gradient(45deg, transparent 75%, ${colorB} 75%), ` +
        `linear-gradient(-45deg, transparent 75%, ${colorB} 75%)`;
      bgSize = `${s}px ${s}px`;
      break;
    case 'grid':
      bgImage =
        `linear-gradient(${colorB} 1px, transparent 1px), ` +
        `linear-gradient(90deg, ${colorB} 1px, transparent 1px)`;
      bgSize = `${s}px ${s}px`;
      break;
    case 'diagonal_lines':
    default:
      bgImage = `repeating-linear-gradient(45deg, transparent 0, transparent ${half}px, ${colorB} ${half}px, ${colorB} ${half + 2}px)`;
      bgSize = `auto`;
      break;
  }

  const lines: string[] = [
    `background-color: ${colorA};`,
    `background-image: ${bgImage};`,
  ];
  if (bgSize !== 'auto') lines.push(`background-size: ${bgSize};`);
  const css = lines.join('\n');

  return { css, pattern, color_a: colorA, color_b: colorB, size: s };
}

// ────────────────────────────────────────────────────────────────────────
// 13. css.flexbox_generator
// ────────────────────────────────────────────────────────────────────────
//
// Inputs:
//   - direction       'row' | 'row-reverse' | 'column' | 'column-reverse'
//   - wrap            'nowrap' | 'wrap' | 'wrap-reverse'
//   - justify_content flex justify keyword
//   - align_items     flex align keyword
//   - align_content   flex align-content keyword
//   - gap             number (px)   default 0

const FLEX_DIRECTIONS = ['row', 'row-reverse', 'column', 'column-reverse'] as const;
const FLEX_WRAPS = ['nowrap', 'wrap', 'wrap-reverse'] as const;
const FLEX_JUSTIFY = [
  'flex-start', 'flex-end', 'center', 'space-between', 'space-around', 'space-evenly', 'start', 'end',
] as const;
const FLEX_ALIGN = ['stretch', 'flex-start', 'flex-end', 'center', 'baseline', 'start', 'end'] as const;
const FLEX_ALIGN_CONTENT = [
  'normal', 'flex-start', 'flex-end', 'center', 'space-between', 'space-around', 'space-evenly', 'stretch',
] as const;

function flexboxGenerator(inputs: RunInputs): RunOutputs {
  const direction = asString(inputs.direction, 'row');
  if (!(FLEX_DIRECTIONS as readonly string[]).includes(direction)) {
    throw new ValidationError(`flex-direction must be one of ${FLEX_DIRECTIONS.join(', ')}`);
  }
  const wrap = asString(inputs.wrap, 'nowrap');
  if (!(FLEX_WRAPS as readonly string[]).includes(wrap)) {
    throw new ValidationError(`flex-wrap must be one of ${FLEX_WRAPS.join(', ')}`);
  }
  const justify = asString(inputs.justify_content, 'flex-start');
  if (!(FLEX_JUSTIFY as readonly string[]).includes(justify)) {
    throw new ValidationError(`justify-content must be one of ${FLEX_JUSTIFY.join(', ')}`);
  }
  const align = asString(inputs.align_items, 'stretch');
  if (!(FLEX_ALIGN as readonly string[]).includes(align)) {
    throw new ValidationError(`align-items must be one of ${FLEX_ALIGN.join(', ')}`);
  }
  const alignContent = asString(inputs.align_content, 'normal');
  if (!(FLEX_ALIGN_CONTENT as readonly string[]).includes(alignContent)) {
    throw new ValidationError(`align-content must be one of ${FLEX_ALIGN_CONTENT.join(', ')}`);
  }
  const gap = Math.max(0, asNumber(inputs.gap, 0));

  const lines = [
    `display: flex;`,
    `flex-direction: ${direction};`,
    `flex-wrap: ${wrap};`,
    `justify-content: ${justify};`,
    `align-items: ${align};`,
    `align-content: ${alignContent};`,
    `gap: ${round(gap, 2)}px;`,
  ];
  const css = lines.join('\n');
  return {
    css,
    direction,
    wrap,
    justify_content: justify,
    align_items: align,
    align_content: alignContent,
    gap: round(gap, 2),
  };
}

// ────────────────────────────────────────────────────────────────────────
// 14. css.grid_generator
// ────────────────────────────────────────────────────────────────────────
//
// Inputs:
//   - columns         number — count          default 3
//   - rows            number — count          default 0 (auto)
//   - column_gap      number (px)             default 16
//   - row_gap         number (px)             default 16
//   - justify_items   grid keyword            default 'stretch'
//   - align_items     grid keyword            default 'stretch'
//   - template_columns  string — if present, overrides 'columns' count
//   - template_rows     string — if present, overrides 'rows' count

const GRID_ALIGN = ['start', 'end', 'center', 'stretch'] as const;

function gridGenerator(inputs: RunInputs): RunOutputs {
  const columns = Math.max(1, Math.floor(asNumber(inputs.columns, 3)));
  const rows = Math.max(0, Math.floor(asNumber(inputs.rows, 0)));
  const colGap = Math.max(0, asNumber(inputs.column_gap, 16));
  const rowGap = Math.max(0, asNumber(inputs.row_gap, 16));
  const justifyItems = asString(inputs.justify_items, 'stretch');
  const alignItems = asString(inputs.align_items, 'stretch');
  if (!(GRID_ALIGN as readonly string[]).includes(justifyItems)) {
    throw new ValidationError(`justify-items must be one of ${GRID_ALIGN.join(', ')}`);
  }
  if (!(GRID_ALIGN as readonly string[]).includes(alignItems)) {
    throw new ValidationError(`align-items must be one of ${GRID_ALIGN.join(', ')}`);
  }
  const templateColumns =
    asString(inputs.template_columns, '') || `repeat(${columns}, minmax(0, 1fr))`;
  const templateRows =
    asString(inputs.template_rows, '') || (rows > 0 ? `repeat(${rows}, minmax(0, 1fr))` : '');

  const lines: string[] = [
    `display: grid;`,
    `grid-template-columns: ${templateColumns};`,
  ];
  if (templateRows) lines.push(`grid-template-rows: ${templateRows};`);
  lines.push(`column-gap: ${round(colGap, 2)}px;`);
  lines.push(`row-gap: ${round(rowGap, 2)}px;`);
  lines.push(`justify-items: ${justifyItems};`);
  lines.push(`align-items: ${alignItems};`);

  const css = lines.join('\n');
  return {
    css,
    columns,
    rows,
    column_gap: round(colGap, 2),
    row_gap: round(rowGap, 2),
    grid_template_columns: templateColumns,
    grid_template_rows: templateRows || null,
  };
}

// css.preprocessor_converter — implemented below near dispatch (heuristic transforms).

// ────────────────────────────────────────────────────────────────────────
// Tool dispatch map.
// ────────────────────────────────────────────────────────────────────────

// ────────────────────────────────────────────────────────────────────────
// preprocessor_converter — heuristic transforms between SCSS / SASS / LESS.
// css↔preprocessor and stylus require a real compiler — they throw
// NotImplementedError. Only same-family conversions (scss↔less, scss↔sass)
// are supported via token rewriting.
// ────────────────────────────────────────────────────────────────────────
function preprocessorConverter(inputs: RunInputs): RunOutputs {
  const text = asString(inputs.input, '') || asString(inputs.text, '') || asString(inputs.code, '');
  const from = asString(inputs.from, 'scss').toLowerCase();
  const to = asString(inputs.to, 'less').toLowerCase();
  const VALID = ['css', 'less', 'scss', 'sass', 'stylus'];
  if (!VALID.includes(from)) throw new ValidationError(`'from' must be one of ${VALID.join(', ')}; got '${from}'`);
  if (!VALID.includes(to)) throw new ValidationError(`'to' must be one of ${VALID.join(', ')}; got '${to}'`);
  if (from === to) return { code: text, output: text, from, to, byte_size: text.length };
  if (from === 'css' || to === 'css' || from === 'stylus' || to === 'stylus') {
    throw new NotImplementedError(
      `css.preprocessor_converter ${from} → ${to} requires a real sass/less compiler. Same-family conversions (scss↔less, scss↔sass) are supported client-side.`,
    );
  }
  let s = text;
  // SCSS <-> LESS: $ <-> @ for variables.
  // Both use {} blocks and ; — only the prefix differs for variables.
  if (from === 'scss' && to === 'less') {
    // Convert $var to @var (variable refs + declarations)
    s = s.replace(/\$([a-zA-Z_][a-zA-Z0-9_-]*)/g, '@$1');
    // @import for SCSS partials -> LESS equivalent (no change needed; both use @import)
    // SCSS @if/@else have no LESS equivalent — leave as-is with a comment
    if (/@if\s/.test(s) || /@for\s/.test(s) || /@each\s/.test(s)) {
      s = `// NOTE: SCSS control flow (@if/@for/@each) does not have a direct LESS equivalent.\n${s}`;
    }
  } else if (from === 'less' && to === 'scss') {
    // Convert @var to $var BUT preserve @import / @media / @keyframes
    s = s.replace(/@([a-zA-Z_][a-zA-Z0-9_-]*)/g, (full, name) => {
      if (['import', 'media', 'keyframes', 'charset', 'page', 'supports', 'document', 'font-face', 'namespace'].includes(name)) {
        return full;
      }
      return `$${name}`;
    });
    // LESS .mixin(args); -> @mixin in SCSS = different syntax. Comment.
    if (/\.[a-zA-Z_][a-zA-Z0-9_-]*\s*\([^)]*\)\s*;/.test(s)) {
      s = `// NOTE: LESS mixin calls (.name();) translated 1:1. SCSS @include syntax may be preferred.\n${s}`;
    }
  } else if (from === 'scss' && to === 'sass') {
    // SCSS -> SASS (indented): strip braces/semicolons. Replace { with newline + indent, } with dedent.
    let depth = 0;
    let out = '';
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c === '{') { depth++; out += '\n'; continue; }
      if (c === '}') { depth--; continue; }
      if (c === ';') { out += '\n'; continue; }
      if (c === '\n') {
        const next = s[i + 1] ?? '';
        if (next === '\n' || next === '') out += '\n';
        else out += '\n' + '  '.repeat(depth);
        continue;
      }
      out += c;
    }
    s = out.split('\n').map((l) => l.replace(/^\s+$/, '')).join('\n').replace(/\n{3,}/g, '\n\n');
  } else if (from === 'sass' && to === 'scss') {
    // SASS -> SCSS: add braces/semicolons by indentation.
    const lines = s.split('\n');
    const stack: number[] = [];
    let out = '';
    for (const line of lines) {
      const ind = line.search(/\S/);
      if (ind === -1) { out += '\n'; continue; }
      const content = line.trim();
      // Close braces for outdents
      while (stack.length > 0 && ind <= stack[stack.length - 1]!) {
        stack.pop();
        out += '  '.repeat(stack.length) + '}\n';
      }
      // Is this a selector/rule-block (no colon outside :hover, or ends without value) or a declaration?
      const isBlock = !content.includes(':') || /[\s,>+~]/.test(content.replace(/:[a-z-]+/g, ''));
      if (isBlock && lines.indexOf(line) < lines.length - 1) {
        const nextIdx = lines.findIndex((l, j) => j > lines.indexOf(line) && l.search(/\S/) > ind);
        if (nextIdx !== -1) {
          out += '  '.repeat(stack.length) + content + ' {\n';
          stack.push(ind);
          continue;
        }
      }
      out += '  '.repeat(stack.length) + content + ';\n';
    }
    while (stack.length > 0) {
      stack.pop();
      out += '  '.repeat(stack.length) + '}\n';
    }
    s = out;
  }
  return { output: s, from, to };
}

type ToolHandler = (inputs: RunInputs) => RunOutputs;

const HANDLERS: Record<string, ToolHandler> = {
  'css.preprocessor_converter': preprocessorConverter,
  'css.gradient_generator': gradientGenerator,
  'css.box_shadow_generator': boxShadowGenerator,
  'css.border_radius_playground': borderRadiusPlayground,
  'css.glassmorphism': glassmorphism,
  'css.triangle_generator': triangleGenerator,
  'css.clippath_generator': clippathGenerator,
  'css.cubic_bezier': cubicBezier,
  'css.loader_generator': loaderGenerator,
  'css.checkbox_generator': checkboxGenerator,
  'css.switch_generator': switchGenerator,
  'css.glitch_generator': glitchGenerator,
  'css.pattern_generator': patternGenerator,
  'css.flexbox_generator': flexboxGenerator,
  'css.grid_generator': gridGenerator,
};

/** Inventory `tool_id`s this runner is responsible for. Used by tests to
 *  detect drift against TOOLS_INVENTORY.json. */
export const CSS_RUNNER_TOOL_IDS: readonly string[] = Object.freeze(Object.keys(HANDLERS));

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

const RUNNER_KEY = 'css-runner';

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
      errorMessage: `css-runner does not handle tool '${toolId}'`,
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

export const cssRunner: RunnerModule = {
  key: RUNNER_KEY,
  categories: Object.freeze(['css']),
  run,
};

export default cssRunner;
