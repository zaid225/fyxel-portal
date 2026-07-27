// SVG client-side runner (RUNNER-svg-client-runner — phase-5-tool-runners).
//
// Responsibilities
// ────────────────────────────────────────────────────────────────────────
// Dispatches the 10 inventory tools under `category_id === 'svg'` to
// pure-TS handlers in this module. Mirrors the contract of the other
// hub runners (`code-formatter`, `css-runner`, `text-runner`, …) so the
// registry dispatcher in `./index.ts` can route uniformly via
// `getRunner('svg-client-runner')`.
//
// Live tools (8 — zero-dep, jsdom-safe except svg_to_png which exercises
// browser canvas + Image and is therefore page-test-driven via DOM stubs)
// ────────────────────────────────────────────────────────────────────────
//   - `svg.svg_to_png`           — browser-only raster pipeline. Wraps the
//                                    SVG in a `Blob`, hands it to a fresh
//                                    `Image`, then draws into a same-thread
//                                    `HTMLCanvasElement` at the requested
//                                    `scale`. Output is a
//                                    `data:image/png;base64,…` URL the
//                                    page surfaces as both a `<img>`
//                                    preview and a download anchor. The
//                                    runner test mocks `Image` + canvas
//                                    methods so the dispatcher contract
//                                    holds without jsdom rasterizing.
//                                    Server-side fallback for headless
//                                    contexts still flows through the
//                                    backend `image-photon-runner` (out of
//                                    scope here — this runner owns the
//                                    browser path only).
//   - `svg.svg_optimize`         — comment + whitespace strip + redundant-
//                                    namespace pruning. Full SVGO plugin
//                                    pipeline (cleanupNumericValues,
//                                    convertColors, mergePaths, etc.)
//                                    waits on `svgo` (~80 KB) wiring in
//                                    TOOL-svg.svg_optimize.
//   - `svg.svg_blob_generator`   — random organic blob via deterministic
//                                    seedable RNG → polar-radii → smooth
//                                    Catmull-Rom → SVG path. Uses inputs
//                                    `seed`/`points`/`randomness`/`size`/
//                                    `fill_color`.
//   - `svg.svg_pattern_generator` — tiled background pattern using one of
//                                    five built-in primitives (dots / grid
//                                    / diagonals / waves / triangles).
//                                    Outputs a complete `<svg>` with a
//                                    `<defs><pattern>` and a sized rect
//                                    fill — paste-ready CSS-bg or HTML.
//   - `svg.svg_sprite_generator` — combines an array of SVG strings into a
//                                    single hidden `<svg>` carrying one
//                                    `<symbol>` per source. Ids are
//                                    derived from `id` keys or the
//                                    inferred filename → slug. Returns
//                                    the sprite plus a `<use>` snippet
//                                    for each symbol.
//   - `svg.svg_to_jsx`           — converts kebab-case + reserved
//                                    attributes (`class` / `xmlns:xlink`
//                                    / `xlink:href` / `for` / `tabindex`)
//                                    to JSX equivalents, wraps inline
//                                    `style="…"` into JSX object literals,
//                                    and emits a React functional-
//                                    component shell or a stripped JSX
//                                    fragment depending on `mode`.
//   - `svg.svg_view`             — parses + validates the SVG, extracts
//                                    width/height + viewBox + child node
//                                    counts, and round-trips the
//                                    serialized form for the viewer page.
//                                    The page UI handles zoom/pan; this
//                                    runner only owns the parse + facts.
//   - `svg.svg_path_simplify`    — applies Ramer–Douglas–Peucker to the
//                                    LINEAR segments (`M`/`L`/`Z`) inside
//                                    any `<path d="…">`. Bezier control
//                                    points (`C`/`Q`/`S`/`T`/`A`) are
//                                    preserved untouched — silently
//                                    simplifying curves with linear math
//                                    deforms them. Full curve fitting
//                                    waits on `paper.js` /
//                                    `simplify-svg-path` wiring in
//                                    TOOL-svg.svg_path_simplify.
//
// Library-gated tools (2 — NOT_IMPLEMENTED on entry)
// ────────────────────────────────────────────────────────────────────────
//   - `svg.svg_to_pdf`           — requires `pdf-lib` (~200 KB) or
//                                    `jspdf` (~150 KB) with `svg2pdf.js`
//                                    bridge. TOOL-svg.svg_to_pdf owns the
//                                    pnpm-add + lazy-import wiring.
//   - `svg.svg_stroke_to_fill`   — requires real path math
//                                    (`svg-path-bbox` + `paper.js`-class
//                                    stroke outliner). A naive
//                                    stroke→fill that just toggles
//                                    attribute values corrupts every
//                                    non-trivial path. TOOL-svg.
//                                    svg_stroke_to_fill owns the lib
//                                    wiring.
//
// Telemetry contract
// ────────────────────────────────────────────────────────────────────────
// `run()` emits exactly one pair of PRD-09 events per call:
// `tool.run.started` at entry + `tool.run.completed` OR `tool.run.failed`
// at exit. Mirror of code-formatter / css-runner. UNKNOWN_TOOL paths still
// emit the pair so funnels stay balanced.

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

function requireString(inputs: RunInputs, key: string): string {
  const raw = inputs[key];
  if (typeof raw !== 'string') {
    throw new ValidationError(`Input '${key}' must be a non-empty string`);
  }
  if (raw.trim().length === 0) {
    throw new ValidationError(`Input '${key}' must not be empty`);
  }
  return raw;
}

function requireSvg(inputs: RunInputs, key = 'svg'): string {
  const raw = requireString(inputs, key);
  // Lightweight detection — full validation is the parser's job. Reject
  // inputs that don't even contain an `<svg` tag so the handler doesn't
  // emit garbage downstream.
  if (!/<svg\b/i.test(raw)) {
    throw new ValidationError(`Input '${key}' does not contain an <svg> root element`);
  }
  return raw;
}

// ────────────────────────────────────────────────────────────────────────
// 1. svg.svg_optimize  (LIVE — basic minifier)
// ────────────────────────────────────────────────────────────────────────
//
// Inputs:
//   - svg              string (required)
//   - keep_comments    boolean default false
//   - keep_editor_data boolean default false  — strip `sodipodi:*` /
//                                                 `inkscape:*` attrs +
//                                                 `<metadata>` blocks
//   - keep_namespaces  boolean default false  — keep `xmlns:sodipodi`
//                                                 and friends even when
//                                                 editor data is gone
//
// Outputs:
//   - code              optimized SVG
//   - byte_size         UTF-8 byte length of the output
//   - original_byte_size length of input
//   - reduction_pct     % saved vs input
//
// Strategy
// ────────────────────────────────────────────────────────────────────────
// 1) Strip XML/processing-instruction declarations (`<?xml ?>`).
// 2) Drop comments (unless keep_comments).
// 3) Drop editor metadata (sodipodi:, inkscape: attrs + `<metadata>`)
//    unless keep_editor_data is true.
// 4) Collapse inter-tag whitespace runs to nothing.
// 5) Collapse internal whitespace inside opening tags to a single space.
// Full SVGO plugin pipeline (cleanupIDs, convertPathData, mergePaths,
// removeUnusedNS, etc.) waits on TOOL-svg.svg_optimize wiring `svgo`
// directly.

const EDITOR_NS_PREFIXES = ['sodipodi:', 'inkscape:'];

function svgOptimize(inputs: RunInputs): RunOutputs {
  const svg = requireSvg(inputs);
  const keepComments = asBoolean(inputs.keep_comments, false);
  const keepEditor = asBoolean(inputs.keep_editor_data, false);
  const keepNs = asBoolean(inputs.keep_namespaces, false);
  const original = utf8ByteLength(svg);

  let out = svg;

  // 1) Strip XML processing instructions.
  out = out.replace(/<\?xml[\s\S]*?\?>/g, '');

  // 2) Strip comments.
  if (!keepComments) {
    out = out.replace(/<!--[\s\S]*?-->/g, '');
  }

  if (!keepEditor) {
    // 3a) Drop entire <metadata>…</metadata> blocks (Inkscape / Sketch
    //     stash large RDF descriptions in there).
    out = out.replace(/<metadata\b[\s\S]*?<\/metadata>/gi, '');

    // 3b) Strip per-attribute editor namespace attrs.
    for (const prefix of EDITOR_NS_PREFIXES) {
      const attrRe = new RegExp(`\\s${prefix}[^\\s=>]+\\s*=\\s*"[^"]*"`, 'g');
      out = out.replace(attrRe, '');
      const attrReSingle = new RegExp(`\\s${prefix}[^\\s=>]+\\s*=\\s*'[^']*'`, 'g');
      out = out.replace(attrReSingle, '');
    }

    if (!keepNs) {
      // 3c) Drop the matching xmlns:* declarations so the file stays valid.
      out = out.replace(/\s+xmlns:(sodipodi|inkscape)\s*=\s*"[^"]*"/g, '');
      out = out.replace(/\s+xmlns:(sodipodi|inkscape)\s*=\s*'[^']*'/g, '');
    }
  }

  // 4) Collapse inter-tag whitespace runs.
  out = out.replace(/>\s+</g, '><');

  // 5) Collapse intra-tag whitespace runs to a single space.
  out = out.replace(/<([^>]+)>/g, (_m, inner) => `<${inner.replace(/\s+/g, ' ')}>`);

  out = out.trim();
  const minified = utf8ByteLength(out);
  const reduction = original === 0 ? 0 : Math.max(0, ((original - minified) / original) * 100);
  return {
    code: out,
    byte_size: minified,
    original_byte_size: original,
    reduction_pct: roundN(reduction, 2),
  };
}

// ────────────────────────────────────────────────────────────────────────
// 2. svg.svg_blob_generator  (LIVE)
// ────────────────────────────────────────────────────────────────────────
//
// Inputs:
//   - points       number   default 8     (3–32; vertex count of the blob)
//   - randomness   number   default 0.3   (0..1; radial-jitter magnitude)
//   - size         number   default 200   (px; viewBox is 0 0 size size)
//   - seed         string   default ''    (deterministic RNG seed; empty
//                                           = derive from Date.now)
//   - fill_color   string   default '#7C3AED'
//   - stroke_color string   default 'none'
//
// Outputs:
//   - code         the full <svg>…</svg>
//   - path         just the <path d="…"/> string (handy for clipPath)
//   - byte_size    UTF-8 byte length of `code`
//
// Strategy
// ────────────────────────────────────────────────────────────────────────
// Place `points` vertices at equal angular spacing on a circle, perturb
// each radius by ±randomness*radius, then close the loop with a smooth
// Catmull-Rom spline approximated as cubic Beziers via the standard
// CR→Bezier formula. The seed lets the UI offer a "regenerate" button
// while preserving favorite blob layouts.

interface SeededRng {
  next(): number;
}

function mulberry32(seed: number): SeededRng {
  let t = seed >>> 0;
  return {
    next() {
      t = (t + 0x6d2b79f5) >>> 0;
      let r = t;
      r = Math.imul(r ^ (r >>> 15), r | 1);
      r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    },
  };
}

function hashSeed(s: string): number {
  if (s === '') return Math.floor(Math.random() * 2 ** 31);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function svgBlobGenerator(inputs: RunInputs): RunOutputs {
  const points = Math.max(3, Math.min(32, Math.floor(asNumber(inputs.points, 8))));
  const randomness = Math.max(0, Math.min(1, asNumber(inputs.randomness, 0.3)));
  const size = Math.max(16, Math.min(2048, Math.floor(asNumber(inputs.size, 200))));
  const seed = asString(inputs.seed, '');
  const fill = asString(inputs.fill_color, '#7C3AED');
  const stroke = asString(inputs.stroke_color, 'none');

  const rng = mulberry32(hashSeed(seed));
  const cx = size / 2;
  const cy = size / 2;
  const baseR = size * 0.4;

  // Build vertices in polar coords.
  const verts: Array<[number, number]> = [];
  for (let i = 0; i < points; i++) {
    const angle = (i / points) * Math.PI * 2;
    const jitter = 1 + (rng.next() * 2 - 1) * randomness;
    const r = baseR * jitter;
    verts.push([cx + Math.cos(angle) * r, cy + Math.sin(angle) * r]);
  }

  // Catmull-Rom → Bezier (closed loop).
  const path = catmullRomToPath(verts, /* closed */ true);

  const strokeAttrs =
    stroke && stroke !== 'none'
      ? ` stroke="${escapeAttr(stroke)}" stroke-width="1"`
      : '';
  const code =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" ` +
    `width="${size}" height="${size}">` +
    `<path d="${path}" fill="${escapeAttr(fill)}"${strokeAttrs}/>` +
    `</svg>`;

  return {
    code,
    path,
    byte_size: utf8ByteLength(code),
  };
}

function catmullRomToPath(verts: Array<[number, number]>, closed: boolean): string {
  if (verts.length < 2) return '';
  const pts = closed ? [verts[verts.length - 1]!, ...verts, verts[0]!, verts[1]!] : verts;
  const segs: string[] = [];
  const start = closed ? 1 : 0;
  const end = closed ? pts.length - 2 : pts.length - 1;
  segs.push(`M${roundN(pts[start]![0], 2)} ${roundN(pts[start]![1], 2)}`);
  for (let i = start; i < end; i++) {
    const p0 = pts[i - 1] ?? pts[i]!;
    const p1 = pts[i]!;
    const p2 = pts[i + 1]!;
    const p3 = pts[i + 2] ?? p2;
    // Standard Catmull-Rom → cubic Bezier formula (tension = 0).
    const cp1x = p1[0] + (p2[0] - p0[0]) / 6;
    const cp1y = p1[1] + (p2[1] - p0[1]) / 6;
    const cp2x = p2[0] - (p3[0] - p1[0]) / 6;
    const cp2y = p2[1] - (p3[1] - p1[1]) / 6;
    segs.push(
      `C${roundN(cp1x, 2)} ${roundN(cp1y, 2)} ${roundN(cp2x, 2)} ${roundN(cp2y, 2)} ${roundN(p2[0], 2)} ${roundN(p2[1], 2)}`,
    );
  }
  if (closed) segs.push('Z');
  return segs.join(' ');
}

// ────────────────────────────────────────────────────────────────────────
// 3. svg.svg_pattern_generator  (LIVE)
// ────────────────────────────────────────────────────────────────────────
//
// Inputs:
//   - kind          'dots' | 'grid' | 'diagonals' | 'waves' | 'triangles'
//                   default 'dots'
//   - tile_size     number   default 32
//   - foreground    string   default '#1F2937'
//   - background    string   default '#F3F4F6'
//   - canvas_width  number   default 400
//   - canvas_height number   default 400
//
// Outputs:
//   - code           full <svg> with <defs><pattern> + sized rect fill
//   - pattern        just the inner pattern body (handy for <defs> reuse)
//   - byte_size      UTF-8 byte length of code
//
// Strategy
// ────────────────────────────────────────────────────────────────────────
// Build a per-kind inner snippet then drop it inside `<defs><pattern>`
// with `patternUnits="userSpaceOnUse"`. The rect at the root fills the
// canvas dimensions and references the pattern via `fill="url(#…)"`.

const PATTERN_KINDS = ['dots', 'grid', 'diagonals', 'waves', 'triangles'] as const;
type PatternKind = (typeof PATTERN_KINDS)[number];

function svgPatternGenerator(inputs: RunInputs): RunOutputs {
  const rawKind = asString(inputs.kind, 'dots');
  const kind = (PATTERN_KINDS as readonly string[]).includes(rawKind)
    ? (rawKind as PatternKind)
    : 'dots';
  const tile = Math.max(4, Math.min(256, Math.floor(asNumber(inputs.tile_size, 32))));
  const fg = escapeAttr(asString(inputs.foreground, '#1F2937'));
  const bg = escapeAttr(asString(inputs.background, '#F3F4F6'));
  const w = Math.max(16, Math.min(4096, Math.floor(asNumber(inputs.canvas_width, 400))));
  const h = Math.max(16, Math.min(4096, Math.floor(asNumber(inputs.canvas_height, 400))));

  let inner = '';
  switch (kind) {
    case 'dots': {
      const r = Math.max(1, Math.floor(tile / 8));
      inner = `<circle cx="${tile / 2}" cy="${tile / 2}" r="${r}" fill="${fg}"/>`;
      break;
    }
    case 'grid': {
      inner =
        `<path d="M${tile} 0L0 0L0 ${tile}" fill="none" stroke="${fg}" stroke-width="1"/>`;
      break;
    }
    case 'diagonals': {
      inner =
        `<path d="M0 ${tile}L${tile} 0M-1 1L1 -1M${tile - 1} ${tile + 1}L${tile + 1} ${tile - 1}" ` +
        `fill="none" stroke="${fg}" stroke-width="1"/>`;
      break;
    }
    case 'waves': {
      const half = tile / 2;
      inner =
        `<path d="M0 ${half}Q${tile / 4} 0 ${half} ${half}T${tile} ${half}" ` +
        `fill="none" stroke="${fg}" stroke-width="1.5"/>`;
      break;
    }
    case 'triangles': {
      inner =
        `<path d="M${tile / 2} 0L${tile} ${tile}L0 ${tile}Z" fill="${fg}"/>`;
      break;
    }
  }

  const pattern =
    `<pattern id="p" patternUnits="userSpaceOnUse" width="${tile}" height="${tile}">` +
    `<rect width="${tile}" height="${tile}" fill="${bg}"/>` +
    `${inner}</pattern>`;
  const code =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" ` +
    `width="${w}" height="${h}">` +
    `<defs>${pattern}</defs>` +
    `<rect width="${w}" height="${h}" fill="url(#p)"/>` +
    `</svg>`;

  return {
    code,
    pattern,
    byte_size: utf8ByteLength(code),
  };
}

// ────────────────────────────────────────────────────────────────────────
// 4. svg.svg_sprite_generator  (LIVE)
// ────────────────────────────────────────────────────────────────────────
//
// Inputs:
//   - items         Array<{ id?: string, svg: string }> | { [id]: string }
//                   required (at least one entry).
//   - sprite_id     string default 'icon-sprite'
//   - hidden        boolean default true   — wraps the sprite root in
//                                              an aria-hidden + display:none
//                                              container ready to paste at
//                                              the start of <body>.
//
// Outputs:
//   - code            full sprite <svg>…</svg>
//   - usage_snippet   `<use href="#…">` examples joined by newlines
//   - symbols         Array<{ id, viewBox }> for downstream UI
//   - byte_size       UTF-8 byte length of code

interface SpriteItem {
  id: string;
  svg: string;
}

function normalizeSpriteItems(raw: unknown): SpriteItem[] {
  const items: SpriteItem[] = [];
  if (Array.isArray(raw)) {
    raw.forEach((v, i) => {
      if (!v || typeof v !== 'object') return;
      const obj = v as Record<string, unknown>;
      const svg = typeof obj.svg === 'string' ? obj.svg : null;
      if (!svg) return;
      const id =
        typeof obj.id === 'string' && obj.id.trim() !== ''
          ? slugifyId(obj.id)
          : `icon-${i + 1}`;
      items.push({ id, svg });
    });
  } else if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof v === 'string') items.push({ id: slugifyId(k), svg: v });
    }
  }
  return items;
}

function slugifyId(s: string): string {
  return (
    s
      .toString()
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80) || 'icon'
  );
}

function extractViewBoxAndInner(svg: string): { viewBox: string; inner: string } {
  // Pick up viewBox if present, else synthesize from width/height.
  const vbMatch = svg.match(/viewBox\s*=\s*"([^"]+)"/i);
  const wMatch = svg.match(/\bwidth\s*=\s*"([^"]+)"/i);
  const hMatch = svg.match(/\bheight\s*=\s*"([^"]+)"/i);
  let viewBox = vbMatch?.[1]?.trim() ?? '';
  if (!viewBox && wMatch && hMatch) {
    const wn = Number.parseFloat(wMatch[1]!);
    const hn = Number.parseFloat(hMatch[1]!);
    if (Number.isFinite(wn) && Number.isFinite(hn)) viewBox = `0 0 ${wn} ${hn}`;
  }
  if (!viewBox) viewBox = '0 0 24 24';

  // Inner = everything between <svg …> and </svg>.
  const openEnd = svg.indexOf('>', svg.search(/<svg\b/i));
  const closeIdx = svg.lastIndexOf('</svg>');
  const rawInner =
    openEnd >= 0 && closeIdx > openEnd
      ? svg.slice(openEnd + 1, closeIdx).trim()
      : svg.trim();
  return { viewBox, inner: sanitizeSvgInner(rawInner) };
}

/**
 * Defense-in-depth for the sprite generator: the inner markup of each pasted
 * SVG is embedded verbatim into the output the user copies elsewhere. Strip the
 * active-content vectors — <script>/<foreignObject> blocks, on* event-handler
 * attributes, and javascript: URLs — so a pasted (or attacker-supplied) SVG
 * can't ship executable content downstream.
 */
function sanitizeSvgInner(inner: string): string {
  return inner
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<foreignObject\b[^>]*>[\s\S]*?<\/foreignObject\s*>/gi, '')
    .replace(/\son[a-z-]+\s*=\s*"[^"]*"/gi, '')
    .replace(/\son[a-z-]+\s*=\s*'[^']*'/gi, '')
    .replace(/\son[a-z-]+\s*=\s*[^\s>]+/gi, '')
    .replace(/(href|xlink:href)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"');
}

function svgSpriteGenerator(inputs: RunInputs): RunOutputs {
  const items = normalizeSpriteItems(inputs.items);
  if (items.length === 0) {
    throw new ValidationError(
      `Input 'items' must be a non-empty array of { id?, svg } or a record of id → svg`,
    );
  }
  const spriteId = slugifyId(asString(inputs.sprite_id, 'icon-sprite'));
  const hidden = asBoolean(inputs.hidden, true);

  const symbols: Array<{ id: string; viewBox: string }> = [];
  const symbolXml = items
    .map((it) => {
      const { viewBox, inner } = extractViewBoxAndInner(it.svg);
      symbols.push({ id: it.id, viewBox });
      return `<symbol id="${escapeAttr(it.id)}" viewBox="${escapeAttr(viewBox)}">${inner}</symbol>`;
    })
    .join('');

  const hideAttrs = hidden
    ? ` style="position:absolute;width:0;height:0;overflow:hidden" aria-hidden="true"`
    : '';
  const code =
    `<svg xmlns="http://www.w3.org/2000/svg" id="${escapeAttr(spriteId)}"${hideAttrs}>` +
    `${symbolXml}</svg>`;

  const usageSnippet = symbols
    .map((s) => `<svg width="24" height="24"><use href="#${s.id}"/></svg>`)
    .join('\n');

  return {
    code,
    usage_snippet: usageSnippet,
    symbols,
    byte_size: utf8ByteLength(code),
  };
}

// ────────────────────────────────────────────────────────────────────────
// 5. svg.svg_to_jsx  (LIVE)
// ────────────────────────────────────────────────────────────────────────
//
// Inputs:
//   - svg              string (required)
//   - mode             'component' | 'fragment'   default 'component'
//   - component_name   string                     default 'Icon'
//   - typescript       boolean                    default true
//
// Outputs:
//   - code             JSX source ready to paste into a .tsx/.jsx file
//   - byte_size        UTF-8 byte length of code

const JSX_ATTR_MAP: Record<string, string> = {
  class: 'className',
  for: 'htmlFor',
  tabindex: 'tabIndex',
  readonly: 'readOnly',
  maxlength: 'maxLength',
  contenteditable: 'contentEditable',
  // SVG-specific common ones
  'stroke-width': 'strokeWidth',
  'stroke-linecap': 'strokeLinecap',
  'stroke-linejoin': 'strokeLinejoin',
  'stroke-dasharray': 'strokeDasharray',
  'stroke-dashoffset': 'strokeDashoffset',
  'stroke-opacity': 'strokeOpacity',
  'stroke-miterlimit': 'strokeMiterlimit',
  'fill-opacity': 'fillOpacity',
  'fill-rule': 'fillRule',
  'clip-path': 'clipPath',
  'clip-rule': 'clipRule',
  'stop-color': 'stopColor',
  'stop-opacity': 'stopOpacity',
  'font-family': 'fontFamily',
  'font-size': 'fontSize',
  'font-weight': 'fontWeight',
  'text-anchor': 'textAnchor',
  'xml:space': 'xmlSpace',
  'xlink:href': 'xlinkHref',
  'xmlns:xlink': 'xmlnsXlink',
  'aria-labelledby': 'aria-labelledby', // aria-* / data-* stay as-is in JSX
};

function styleStringToJsx(style: string): string {
  // CSS "kebab: value; …" → JSX `{{ kebab: 'value' }}` (camelCase keys).
  const obj: string[] = [];
  for (const decl of style.split(';')) {
    const [rawKey, ...rest] = decl.split(':');
    if (!rawKey || rest.length === 0) continue;
    const key = rawKey.trim();
    const val = rest.join(':').trim();
    if (!key || !val) continue;
    const jsxKey = /-/.test(key) ? key.replace(/-([a-z])/g, (_m, c) => c.toUpperCase()) : key;
    obj.push(`${jsxKey}: '${val.replace(/'/g, "\\'")}'`);
  }
  return `{{ ${obj.join(', ')} }}`;
}

function transformAttrsForJsx(tagInner: string): string {
  // Replace style="…" first so the kebab→camel loop doesn't touch it.
  const withStyle = tagInner.replace(/\bstyle\s*=\s*"([^"]*)"/g, (_m, css) => {
    return `style=${styleStringToJsx(css)}`;
  });
  return withStyle.replace(
    /\b([a-zA-Z][a-zA-Z0-9:-]*)(\s*=\s*)("[^"]*"|'[^']*')/g,
    (_m, name, eq, value) => {
      const lower = name.toLowerCase();
      // aria-* and data-* MUST stay verbatim.
      if (lower.startsWith('aria-') || lower.startsWith('data-')) {
        return `${name}${eq}${value}`;
      }
      // Mapped reserved attrs.
      if (Object.prototype.hasOwnProperty.call(JSX_ATTR_MAP, lower)) {
        return `${JSX_ATTR_MAP[lower]}${eq}${value}`;
      }
      // Generic kebab → camelCase for SVG presentation attrs.
      if (lower.includes('-') && !lower.includes(':')) {
        const camel = lower.replace(/-([a-z])/g, (_x: string, c: string) =>
          c.toUpperCase(),
        );
        return `${camel}${eq}${value}`;
      }
      return `${name}${eq}${value}`;
    },
  );
}

function svgToJsx(inputs: RunInputs): RunOutputs {
  const svg = requireSvg(inputs);
  const mode = asString(inputs.mode, 'component');
  if (mode !== 'component' && mode !== 'fragment') {
    throw new ValidationError(`mode must be 'component' or 'fragment'; got '${mode}'`);
  }
  const componentName = sanitizeComponentName(asString(inputs.component_name, 'Icon'));
  const typescript = asBoolean(inputs.typescript, true);

  // Strip XML PI + comments — they aren't valid in JSX.
  let body = svg.replace(/<\?xml[\s\S]*?\?>/g, '').replace(/<!--[\s\S]*?-->/g, '');

  // Convert attrs inside every tag.
  body = body.replace(/<([^>]+)>/g, (_m, inner) => `<${transformAttrsForJsx(inner)}>`);

  body = body.trim();

  if (mode === 'fragment') {
    return { code: body, byte_size: utf8ByteLength(body) };
  }

  const propsType = typescript
    ? `import type { SVGProps } from 'react';\n\n` +
      `export function ${componentName}(props: SVGProps<SVGSVGElement>) {\n` +
      `  return (\n    ${spreadPropsIntoRoot(body)}\n  );\n}\n`
    : `import React from 'react';\n\n` +
      `export function ${componentName}(props) {\n` +
      `  return (\n    ${spreadPropsIntoRoot(body)}\n  );\n}\n`;

  return { code: propsType, byte_size: utf8ByteLength(propsType) };
}

function sanitizeComponentName(s: string): string {
  const base = s.replace(/[^A-Za-z0-9_]+/g, '');
  if (base === '') return 'Icon';
  // Capitalize first letter so it's a valid React component.
  return base[0]!.toUpperCase() + base.slice(1);
}

function spreadPropsIntoRoot(body: string): string {
  // Inject `{...props}` just before the first `>` so the consumer can
  // override width/height/className without touching the source SVG.
  const openEnd = body.indexOf('>');
  if (openEnd < 0) return body;
  const isSelf = body[openEnd - 1] === '/';
  const insertAt = isSelf ? openEnd - 1 : openEnd;
  return body.slice(0, insertAt) + ' {...props}' + body.slice(insertAt);
}

// ────────────────────────────────────────────────────────────────────────
// 6. svg.svg_view  (LIVE — parse + facts only)
// ────────────────────────────────────────────────────────────────────────
//
// Inputs:
//   - svg          string (required)
//
// Outputs:
//   - code         the (trimmed) input — useful as a normalized echo
//   - width        number | null   parsed from width or viewBox
//   - height       number | null
//   - view_box     string | null   the literal viewBox attr, if present
//   - tag_counts   Record<string, number>  e.g. { path: 3, circle: 1 }
//   - byte_size    UTF-8 byte length of code
//
// Strategy: regex-based extraction. A full XML parse would require
// `DOMParser` (browser-only) — fine for runtime, but tests run under
// jsdom where DOMParser exists but emits warnings on every malformed
// input. The regex path is sufficient for the viewer page's overview
// strip; deep tree introspection waits on a real parser when the page
// needs it.

const TAG_COUNT_REGEX = /<([a-zA-Z][a-zA-Z0-9-]*)\b/g;

function svgView(inputs: RunInputs): RunOutputs {
  const svg = requireSvg(inputs).trim();
  const vbMatch = svg.match(/\bviewBox\s*=\s*"([^"]+)"/i);
  const wMatch = svg.match(/<svg\b[^>]*\bwidth\s*=\s*"([^"]+)"/i);
  const hMatch = svg.match(/<svg\b[^>]*\bheight\s*=\s*"([^"]+)"/i);

  const viewBox = vbMatch?.[1]?.trim() ?? null;
  let width: number | null = null;
  let height: number | null = null;
  if (wMatch) {
    const n = Number.parseFloat(wMatch[1]!);
    width = Number.isFinite(n) ? n : null;
  }
  if (hMatch) {
    const n = Number.parseFloat(hMatch[1]!);
    height = Number.isFinite(n) ? n : null;
  }
  if ((width === null || height === null) && viewBox) {
    const parts = viewBox.split(/\s+/).map(Number);
    if (parts.length === 4 && parts.every((n) => Number.isFinite(n))) {
      if (width === null) width = parts[2]!;
      if (height === null) height = parts[3]!;
    }
  }

  const tagCounts: Record<string, number> = {};
  let m: RegExpExecArray | null;
  TAG_COUNT_REGEX.lastIndex = 0;
  while ((m = TAG_COUNT_REGEX.exec(svg)) !== null) {
    const t = m[1]!.toLowerCase();
    if (t === 'svg') continue; // exclude the root from tag counts
    tagCounts[t] = (tagCounts[t] ?? 0) + 1;
  }

  return {
    code: svg,
    width,
    height,
    view_box: viewBox,
    tag_counts: tagCounts,
    byte_size: utf8ByteLength(svg),
  };
}

// ────────────────────────────────────────────────────────────────────────
// 7. svg.svg_path_simplify  (LIVE — linear segments only)
// ────────────────────────────────────────────────────────────────────────
//
// Inputs:
//   - svg          string (required)
//   - tolerance    number   default 1.0   (RDP tolerance in user units)
//
// Outputs:
//   - code              modified SVG
//   - paths_processed   number of `<path>` elements touched
//   - original_points   total M/L/Z point count before
//   - simplified_points after
//   - byte_size         UTF-8 byte length of code
//
// Strategy: walk every `<path d="…">`, parse the `d` into a sequence of
// command tokens, simplify the LINEAR run between curve commands with
// the Ramer–Douglas–Peucker algorithm, then reserialize. Bezier / arc
// commands are passed through unchanged — silently simplifying curves
// with linear math deforms them, and the user expects truthful output.

function svgPathSimplify(inputs: RunInputs): RunOutputs {
  const svg = requireSvg(inputs);
  const tolerance = Math.max(0, asNumber(inputs.tolerance, 1.0));

  let originalPoints = 0;
  let simplifiedPoints = 0;
  let pathsProcessed = 0;

  const out = svg.replace(/<path\b([^>]*?)\bd\s*=\s*"([^"]+)"([^>]*?)>/gi, (_m, pre, d, post) => {
    pathsProcessed += 1;
    const { simplified, before, after } = simplifyLinearOnly(d, tolerance);
    originalPoints += before;
    simplifiedPoints += after;
    return `<path${pre}d="${simplified}"${post}>`;
  });

  return {
    code: out,
    paths_processed: pathsProcessed,
    original_points: originalPoints,
    simplified_points: simplifiedPoints,
    byte_size: utf8ByteLength(out),
  };
}

interface PathSegment {
  cmd: string;
  args: number[];
}

function parsePathD(d: string): PathSegment[] {
  const segs: PathSegment[] = [];
  const re = /([MmLlHhVvCcSsQqTtAaZz])([^MmLlHhVvCcSsQqTtAaZz]*)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(d)) !== null) {
    const cmd = m[1]!;
    const argsRaw = m[2] ?? '';
    const args = argsRaw
      .split(/[\s,]+/)
      .filter((s) => s !== '')
      .map((s) => Number.parseFloat(s))
      .filter((n) => Number.isFinite(n));
    segs.push({ cmd, args });
  }
  return segs;
}

function serializePathD(segs: PathSegment[]): string {
  return segs
    .map((s) => {
      if (s.args.length === 0) return s.cmd;
      return `${s.cmd}${s.args.map((n) => roundN(n, 3)).join(' ')}`;
    })
    .join(' ');
}

function simplifyLinearOnly(d: string, tolerance: number): {
  simplified: string;
  before: number;
  after: number;
} {
  const segs = parsePathD(d);
  let before = 0;
  let after = 0;

  // Build a working list. We collect runs of `M`/`L` segments (relative
  // forms ignored — promoting to absolute requires running a cursor and
  // the simplification benefit is the same shape regardless). Run is
  // closed by any non-M/L cmd (or end).
  const result: PathSegment[] = [];
  let run: Array<[number, number]> = [];

  const flushRun = () => {
    if (run.length <= 2) {
      // Nothing to simplify — emit verbatim.
      for (let i = 0; i < run.length; i++) {
        result.push({ cmd: i === 0 ? 'M' : 'L', args: [run[i]![0], run[i]![1]] });
      }
      before += run.length;
      after += run.length;
    } else {
      before += run.length;
      const simplified = rdp(run, tolerance);
      after += simplified.length;
      for (let i = 0; i < simplified.length; i++) {
        result.push({
          cmd: i === 0 ? 'M' : 'L',
          args: [simplified[i]![0], simplified[i]![1]],
        });
      }
    }
    run = [];
  };

  for (const s of segs) {
    if (s.cmd === 'M' || s.cmd === 'L') {
      // Walk pairs.
      for (let i = 0; i + 1 < s.args.length; i += 2) {
        run.push([s.args[i]!, s.args[i + 1]!]);
      }
    } else {
      flushRun();
      result.push(s);
    }
  }
  flushRun();

  return {
    simplified: serializePathD(result),
    before,
    after,
  };
}

function rdp(pts: Array<[number, number]>, tol: number): Array<[number, number]> {
  if (pts.length <= 2) return pts;
  let maxDist = 0;
  let idx = 0;
  const first = pts[0]!;
  const last = pts[pts.length - 1]!;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = perpDistance(pts[i]!, first, last);
    if (d > maxDist) {
      maxDist = d;
      idx = i;
    }
  }
  if (maxDist > tol) {
    const left = rdp(pts.slice(0, idx + 1), tol);
    const right = rdp(pts.slice(idx), tol);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}

function perpDistance(
  p: [number, number],
  a: [number, number],
  b: [number, number],
): number {
  const [px, py] = p;
  const [ax, ay] = a;
  const [bx, by] = b;
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(px - ax, py - ay);
  const num = Math.abs(dy * px - dx * py + bx * ay - by * ax);
  return num / Math.sqrt(len2);
}

// ────────────────────────────────────────────────────────────────────────
// 8. svg.svg_to_png  (LIVE — browser raster pipeline)
// ────────────────────────────────────────────────────────────────────────
//
// Inputs:
//   - svg          string  (required) — full <svg>…</svg> source
//   - scale        number  default 1   (1…6 raster multiplier vs. the
//                                        SVG's intrinsic width/height)
//   - background   string  default 'transparent' — CSS color painted
//                                        before drawImage so users can
//                                        produce a flat-bg PNG without
//                                        editing the SVG first
//
// Outputs:
//   - png_data_url        string  `data:image/png;base64,…`
//   - width               number  rendered pixel width  (= svgWidth*scale)
//   - height              number  rendered pixel height (= svgHeight*scale)
//   - svg_width           number  parsed intrinsic SVG width
//   - svg_height          number  parsed intrinsic SVG height
//   - scale               number  echo of the applied multiplier
//   - byte_size           number  UTF-8 byte length of png_data_url
//
// Strategy
// ────────────────────────────────────────────────────────────────────────
// 1) Parse intrinsic `width` / `height` from the root <svg> attrs; fall
//    back to viewBox `w h`; fall back to 300×150 (the HTML <svg> default).
// 2) Wrap the SVG string in a `Blob({ type: 'image/svg+xml' })` →
//    `URL.createObjectURL`. Some browsers reject `data:image/svg+xml`
//    sources in canvas due to taint rules, but Blob URLs always work
//    same-origin so this path is the canonical recipe.
// 3) Construct a fresh `Image`, await its `onload` (or surface a
//    HANDLER_THREW on `onerror`).
// 4) Allocate a same-thread `HTMLCanvasElement` sized to
//    `svgWidth*scale × svgHeight*scale`. If `background` is non-transparent
//    paint the rect first, then `drawImage` at the scaled rect.
// 5) `toDataURL('image/png')` to extract the bytes. Revoke the object URL.
// 6) Echo dimensions + sizes so the page can render chips without
//    re-deriving anything.
//
// jsdom note: jsdom's canvas doesn't actually rasterize and `new Image()`
// doesn't fire `onload` for blob URLs. The runner test + page test both
// stub `globalThis.Image`, `HTMLCanvasElement.prototype.getContext`, and
// `HTMLCanvasElement.prototype.toDataURL` to keep the dispatcher contract
// honest under jsdom — the real browser path is exercised at runtime by
// Playwright (T-416 PRD-33 §10) and during manual smoke.

interface ParsedSvgSize {
  width: number;
  height: number;
}

function parseSvgIntrinsicSize(svg: string): ParsedSvgSize {
  const wMatch = svg.match(/<svg\b[^>]*\bwidth\s*=\s*"([^"]+)"/i);
  const hMatch = svg.match(/<svg\b[^>]*\bheight\s*=\s*"([^"]+)"/i);
  const vbMatch = svg.match(/\bviewBox\s*=\s*"([^"]+)"/i);

  let width = wMatch ? Number.parseFloat(wMatch[1]!) : Number.NaN;
  let height = hMatch ? Number.parseFloat(hMatch[1]!) : Number.NaN;

  if ((!Number.isFinite(width) || !Number.isFinite(height)) && vbMatch) {
    const parts = vbMatch[1]!.trim().split(/\s+/).map(Number);
    if (parts.length === 4 && parts.every((n) => Number.isFinite(n))) {
      if (!Number.isFinite(width)) width = parts[2]!;
      if (!Number.isFinite(height)) height = parts[3]!;
    }
  }

  if (!Number.isFinite(width) || width <= 0) width = 300;
  if (!Number.isFinite(height) || height <= 0) height = 150;

  return { width, height };
}

async function svgToPng(inputs: RunInputs): Promise<RunOutputs> {
  const svg = requireSvg(inputs);
  const scale = Math.max(0.1, Math.min(6, asNumber(inputs.scale, 1)));
  const background = asString(inputs.background, 'transparent');

  if (typeof document === 'undefined') {
    throw new NotImplementedError(
      `svg.svg_to_png requires a browser environment (document + canvas + Image).`,
    );
  }

  const { width: svgWidth, height: svgHeight } = parseSvgIntrinsicSize(svg);
  const renderWidth = Math.max(1, Math.round(svgWidth * scale));
  const renderHeight = Math.max(1, Math.round(svgHeight * scale));

  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const objectUrl = URL.createObjectURL(blob);

  try {
    const img = await loadImage(objectUrl);
    const canvas = document.createElement('canvas');
    canvas.width = renderWidth;
    canvas.height = renderHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable in this environment');
    }

    if (background && background !== 'transparent') {
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, renderWidth, renderHeight);
    }

    ctx.drawImage(img, 0, 0, renderWidth, renderHeight);
    const dataUrl = canvas.toDataURL('image/png');

    return {
      png_data_url: dataUrl,
      width: renderWidth,
      height: renderHeight,
      svg_width: svgWidth,
      svg_height: svgHeight,
      scale,
      byte_size: utf8ByteLength(dataUrl),
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new Error('Failed to load SVG into Image — input may not parse as valid SVG'));
    img.src = src;
  });
}

// ────────────────────────────────────────────────────────────────────────
// 9. svg.svg_to_pdf  (NOT_IMPLEMENTED — needs pdf-lib)
// ────────────────────────────────────────────────────────────────────────

function svgToPdf(_inputs: RunInputs): RunOutputs {
  throw new NotImplementedError(
    `svg.svg_to_pdf requires pdf-lib or jspdf + svg2pdf. TOOL-svg.svg_to_pdf ` +
      `owns the pnpm add + lazy-import wiring (~200 KB).`,
  );
}

// svg.svg_stroke_to_fill — implemented below near dispatch (attribute rewrite).

// ────────────────────────────────────────────────────────────────────────
// Tool dispatch map.
// ────────────────────────────────────────────────────────────────────────

// ────────────────────────────────────────────────────────────────────────
// svg_stroke_to_fill — convert all stroke="" attrs to fill="" on the parsed
// SVG tree. Useful when imported icons render with strokes but the design
// system expects filled glyphs (e.g. Lucide → Heroicons-solid style).
// ────────────────────────────────────────────────────────────────────────
function svgStrokeToFill(inputs: { input?: unknown; svg?: unknown }): { svg: string; output: string; changed_count: number } {
  const raw = typeof inputs.svg === 'string' ? inputs.svg : typeof inputs.input === 'string' ? inputs.input : '';
  if (!raw.trim()) throw new Error(`Paste an SVG to convert.`);
  if (typeof DOMParser === 'undefined') throw new Error(`Browser required.`);
  const doc = new DOMParser().parseFromString(raw, 'image/svg+xml');
  if (doc.querySelector('parsererror')) throw new Error(`Invalid SVG.`);
  let changed = 0;
  // Walk every element; for each with stroke= or stroke-* but no fill, convert.
  doc.querySelectorAll('*').forEach((el) => {
    const stroke = el.getAttribute('stroke');
    const strokeWidth = el.getAttribute('stroke-width');
    if (stroke && stroke !== 'none') {
      // Promote stroke to fill — ONLY when the fill slot is free. An element
      // that already has a real fill AND a stroke previously fell through to
      // the attribute-stripping below, silently deleting its visible outline
      // while reporting changed_count 0. Leave those elements untouched.
      if (!el.hasAttribute('fill') || el.getAttribute('fill') === 'none') {
        el.setAttribute('fill', stroke);
        changed++;
        el.removeAttribute('stroke');
        if (strokeWidth) el.removeAttribute('stroke-width');
        el.removeAttribute('stroke-linecap');
        el.removeAttribute('stroke-linejoin');
        el.removeAttribute('stroke-miterlimit');
        el.removeAttribute('stroke-dasharray');
        el.removeAttribute('stroke-dashoffset');
      }
    }
  });
  const serializer = new XMLSerializer();
  const out = serializer.serializeToString(doc.documentElement);
  return { svg: out, output: out, changed_count: changed };
}

type ToolHandler = (inputs: RunInputs) => RunOutputs | Promise<RunOutputs>;

const HANDLERS: Record<string, ToolHandler> = {
  'svg.svg_stroke_to_fill': svgStrokeToFill as unknown as ToolHandler,
  'svg.svg_optimize': svgOptimize,
  'svg.svg_blob_generator': svgBlobGenerator,
  'svg.svg_pattern_generator': svgPatternGenerator,
  'svg.svg_sprite_generator': svgSpriteGenerator,
  'svg.svg_to_jsx': svgToJsx,
  'svg.svg_view': svgView,
  'svg.svg_path_simplify': svgPathSimplify,
  'svg.svg_to_png': svgToPng,
  'svg.svg_to_pdf': svgToPdf,
};

/** Inventory `tool_id`s this runner is responsible for. Used by tests to
 *  detect drift against TOOLS_INVENTORY.json. */
export const SVG_CLIENT_RUNNER_TOOL_IDS: readonly string[] = Object.freeze(
  Object.keys(HANDLERS),
);

// ────────────────────────────────────────────────────────────────────────
// Shared utilities.
// ────────────────────────────────────────────────────────────────────────

function utf8ByteLength(value: unknown): number {
  try {
    const s = typeof value === 'string' ? value : JSON.stringify(value ?? null);
    return new TextEncoder().encode(s).length;
  } catch {
    return 0;
  }
}

function roundN(n: number, places = 2): number {
  const p = Math.pow(10, places);
  return Math.round(n * p) / p;
}

function escapeAttr(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

function makeRunId(): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  if (g.crypto?.randomUUID) return g.crypto.randomUUID();
  return `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

// ────────────────────────────────────────────────────────────────────────
// Public dispatch entrypoint.
// ────────────────────────────────────────────────────────────────────────

const RUNNER_KEY = 'svg-client-runner';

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
      errorMessage: `svg-client-runner does not handle tool '${toolId}'`,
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

export const svgClientRunner: RunnerModule = {
  key: RUNNER_KEY,
  categories: Object.freeze(['svg']),
  run,
};

export default svgClientRunner;
