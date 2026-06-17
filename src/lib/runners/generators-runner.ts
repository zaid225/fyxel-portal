// Generators category runner (RUNNER-generators-runner — phase-5-tool-runners).
//
// Responsibilities
// ────────────────────────────────────────────────────────────────────────
// Dispatches the 7 generators-category tools tracked as TOOL-* tasks
// against this runner (per `master-prd.json depends_on=['RUNNER-generators-runner']`):
//   - generators.qr_code_generator
//   - generators.wifi_qr_generator
//   - generators.barcode_generator
//   - generators.list_randomizer
//   - generators.lorem_picsum
//   - generators.markdown_table_generator
//   - generators.random_color_utility
//
// Other generators-category tools intentionally route to OTHER runners:
//   - generators.random_number / generators.random_emoji → `random-data`
//     runner (RUNNER-random-data, separate phase-5 task). Do NOT add handlers
//     for those here — the dispatcher resolves by `tools.runner_key`, and
//     mirroring them would create silent precedence drift between runners.
//
// Live tools (4 — zero-dep, deterministic where applicable)
// ────────────────────────────────────────────────────────────────────────
//   - `generators.list_randomizer` — Fisher–Yates shuffle over a textarea-
//     parsed line list. Splits on `\r?\n`, trims empties unless `keep_empty`,
//     emits the shuffled list + line count + preserved-vs-changed counts.
//     Optional `seed` makes the shuffle reproducible via a tiny mulberry32
//     PRNG; absent seed uses `crypto.getRandomValues` (or `Math.random` in
//     stripped environments).
//   - `generators.lorem_picsum` — pure URL string builder for the public
//     Lorem Picsum image service (https://picsum.photos). Honors
//     `width`/`height`, optional `seed`, `grayscale`, and `blur` (1..10).
//     No network access — the runner emits the URL; the UI host loads it
//     in an `<img>` or proxies it client-side.
//   - `generators.markdown_table_generator` — emits a CommonMark / GFM
//     pipe table from a headers array + 2D rows. Supports per-column
//     alignment (left|center|right|default), automatic column-width
//     padding (toggleable via `compact`), and pipe-character escaping
//     in cell content. Validates column-count parity across rows.
//   - `generators.random_color_utility` — random color in hex / rgb / hsl
//     (per `format`), with optional `count` (1..50). Uses `crypto.getRandomValues`
//     when present, otherwise `Math.random`. Mirrors `color.random_color`
//     from `color-converter-runner` but defaults to a single-color emit
//     and a `colors[]` array shape so the generators-tab UI can render
//     swatch grids without an additional API normalization step.
//   - `generators.wifi_qr_generator` — emits the canonical Wi-Fi Alliance
//     "WIFI:" config-string (the payload that QR scanners join networks
//     from) plus a parsed echo of the inputs. The actual QR-rendered PNG
//     output is library-gated (see below); the LIVE part returns the
//     `wifi_config_string` so the per-tool UI can either render the QR
//     itself after wiring `qrcode`, or copy the join string to clipboard
//     today.
//
// Library-gated tools (3 — NOT_IMPLEMENTED on entry)
// ────────────────────────────────────────────────────────────────────────
//   - `generators.qr_code_generator` — requires `qrcode` (~50 KB) or
//     `@nuintun/qrcode`. Reed–Solomon error correction + format-info
//     masking is non-trivial; a naive impl silently produces unscannable
//     QR for high-error-correction levels. TOOL-generators.qr_code_generator
//     owns the pnpm-add + lazy-import wiring.
//   - `generators.barcode_generator` — requires `jsbarcode` (~30 KB) +
//     a canvas-renderer or a pure-SVG bridge. Different barcode symbologies
//     (CODE128, EAN-13, UPC, CODE39) each have their own check-digit
//     calculations and quiet-zone rules; reimplementing is error-prone.
//     TOOL-generators.barcode_generator owns the lib wiring.
//   - `generators.wifi_qr_generator` (image branch only) — when called
//     with `format: 'image'`, the runner surfaces NOT_IMPLEMENTED for
//     the SAME reason as qr_code_generator. The default `format: 'string'`
//     branch ships LIVE today.
//
// Telemetry contract
// ────────────────────────────────────────────────────────────────────────
// `run()` emits exactly one pair of PRD-09 events per call:
// `tool.run.started` at entry + `tool.run.completed` OR `tool.run.failed`
// at exit. Mirror of svg-client-runner / color-converter-runner.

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

function asBool(v: unknown, fallback = false): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string') return v === 'true' || v === '1' || v === 'on';
  return fallback;
}

function asArray<T = unknown>(v: unknown): T[] | null {
  return Array.isArray(v) ? (v as T[]) : null;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

function requireString(inputs: RunInputs, key: string): string {
  const v = inputs[key];
  if (typeof v !== 'string' || v.length === 0) {
    throw new ValidationError(`Required input '${key}' must be a non-empty string`);
  }
  return v;
}

// ────────────────────────────────────────────────────────────────────────
// Deterministic + crypto-backed RNG helpers.
//
// `mulberry32` is the standard tiny seedable PRNG (Tommy Ettinger). 32-bit
// state, ~2^32 period — fine for shuffles and small color generation,
// terrible for cryptography. When the caller passes a `seed` we use it;
// when they don't, we fall back to `crypto.getRandomValues` (or
// `Math.random` if crypto isn't available, e.g., stripped test envs).
// ────────────────────────────────────────────────────────────────────────

function hashSeed(seed: string): number {
  // Tiny FNV-1a 32-bit so a string seed maps to a deterministic uint32
  // for mulberry32 init. We don't need cryptographic-quality dispersion;
  // we just need "different strings → different streams".
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeRng(seed?: string | null): () => number {
  if (seed && seed.length > 0) {
    return mulberry32(hashSeed(seed));
  }
  const g = globalThis as { crypto?: { getRandomValues?: (b: Uint32Array) => Uint32Array } };
  if (g.crypto?.getRandomValues) {
    return function () {
      const buf = new Uint32Array(1);
      g.crypto!.getRandomValues!(buf);
      return buf[0]! / 4294967296;
    };
  }
  return Math.random;
}

function randomByte(rng: () => number): number {
  return Math.floor(rng() * 256);
}

// ────────────────────────────────────────────────────────────────────────
// 1. generators.list_randomizer  (LIVE — Fisher–Yates)
// ────────────────────────────────────────────────────────────────────────

function fisherYates<T>(arr: T[], rng: () => number): T[] {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

function listRandomizer(inputs: RunInputs): RunOutputs {
  // Accepts either an `items` array OR a textarea `items` string. The
  // inventory spec lists the textarea form (`one per line`); we also
  // honor explicit arrays so a future programmatic-API caller can pass
  // pre-tokenized rows without reserializing.
  let items: string[];
  const raw = inputs.items;
  if (typeof raw === 'string') {
    const keepEmpty = asBool(inputs.keep_empty, false);
    items = raw.split(/\r?\n/);
    if (!keepEmpty) items = items.filter((s) => s.trim().length > 0);
  } else if (Array.isArray(raw)) {
    items = (raw as unknown[]).map((v) => (typeof v === 'string' ? v : String(v)));
  } else {
    throw new ValidationError(
      `Required input 'items' must be a string (one per line) or an array of strings`,
    );
  }

  if (items.length === 0) {
    throw new ValidationError(`Input 'items' must contain at least one item`);
  }

  const seed = asString(inputs.seed, '');
  const rng = makeRng(seed || null);
  const shuffled = fisherYates(items, rng);

  let unchanged = 0;
  for (let i = 0; i < items.length; i++) if (items[i] === shuffled[i]) unchanged++;

  return {
    count: shuffled.length,
    items: shuffled,
    text: shuffled.join('\n'),
    unchanged_positions: unchanged,
    seeded: seed.length > 0,
  };
}

// ────────────────────────────────────────────────────────────────────────
// 2. generators.lorem_picsum  (LIVE — URL builder)
// ────────────────────────────────────────────────────────────────────────

function loremPicsum(inputs: RunInputs): RunOutputs {
  // Defaults match the Lorem Picsum docs (square 200x200) so anonymous
  // form-less invocations still produce a working URL.
  const width = clamp(Math.round(asNumber(inputs.width, 200)), 1, 5000);
  const height = clamp(Math.round(asNumber(inputs.height, 200)), 1, 5000);
  const seed = asString(inputs.seed, '').trim();
  const grayscale = asBool(inputs.grayscale, false);
  const blur = clamp(Math.round(asNumber(inputs.blur, 0)), 0, 10);
  const randomEach = asBool(inputs.random_each_load, false);

  // Lorem Picsum URL forms:
  //   https://picsum.photos/{w}/{h}
  //   https://picsum.photos/seed/{seed}/{w}/{h}
  //   ?grayscale  ?blur=N  ?random=N
  let path = `https://picsum.photos`;
  if (seed) path += `/seed/${encodeURIComponent(seed)}`;
  path += `/${width}/${height}`;

  const params: string[] = [];
  if (grayscale) params.push('grayscale');
  if (blur > 0) params.push(`blur=${blur}`);
  if (randomEach && !seed) {
    // Picsum's `?random=N` cache-busts so each load fetches a fresh image.
    params.push(`random=${Date.now() % 1000000}`);
  }

  const url = params.length > 0 ? `${path}?${params.join('&')}` : path;

  return {
    url,
    width,
    height,
    seed: seed || null,
    grayscale,
    blur,
    markdown: `![Lorem Picsum image](${url})`,
    html: `<img src="${url}" alt="Lorem Picsum image" width="${width}" height="${height}" />`,
  };
}

// ────────────────────────────────────────────────────────────────────────
// 3. generators.markdown_table_generator  (LIVE — GFM pipe table)
// ────────────────────────────────────────────────────────────────────────

type Align = 'left' | 'center' | 'right' | 'default';

function normalizeAlign(v: unknown): Align {
  const s = asString(v, '').toLowerCase();
  if (s === 'left' || s === 'l') return 'left';
  if (s === 'center' || s === 'centre' || s === 'c') return 'center';
  if (s === 'right' || s === 'r') return 'right';
  return 'default';
}

function alignmentRow(align: Align, width: number): string {
  // GFM alignment row: ---, :---, ---:, :---:
  const w = Math.max(3, width); // pad to at least three dashes
  if (align === 'left') return ':' + '-'.repeat(w - 1);
  if (align === 'right') return '-'.repeat(w - 1) + ':';
  if (align === 'center') return ':' + '-'.repeat(w - 2) + ':';
  return '-'.repeat(w);
}

function escapeCell(s: string): string {
  // Escape pipes in cell content; newlines collapse to spaces (pipe
  // tables don't support multi-line cells without `<br>`).
  return s.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function markdownTableGenerator(inputs: RunInputs): RunOutputs {
  // Accept three input shapes:
  //   1) `headers: string[]`  + `rows: string[][]`           (canonical)
  //   2) `csv: string`                                       (paste-from-spreadsheet)
  //   3) `tsv: string`                                       (paste-from-spreadsheet, tab-separated)
  let headers: string[] | null = null;
  let rows: string[][] = [];

  const csv = asString(inputs.csv, '').trim();
  const tsv = asString(inputs.tsv, '').trim();
  const headersIn = asArray<string>(inputs.headers);
  const rowsIn = asArray<unknown>(inputs.rows);

  if (csv || tsv) {
    const sep = tsv ? '\t' : ',';
    const text = tsv || csv;
    const lines = text.split(/\r?\n/).filter((l) => l.length > 0);
    if (lines.length === 0) {
      throw new ValidationError(`Input '${tsv ? 'tsv' : 'csv'}' must contain at least one row`);
    }
    headers = lines[0]!.split(sep).map((s) => s.trim());
    rows = lines.slice(1).map((l) => l.split(sep).map((s) => s.trim()));
  } else if (headersIn && rowsIn) {
    headers = headersIn.map((s) => String(s));
    rows = rowsIn.map((r) => {
      if (!Array.isArray(r)) {
        throw new ValidationError(`Each entry in 'rows' must be an array of strings`);
      }
      return (r as unknown[]).map((c) => (c == null ? '' : String(c)));
    });
  } else {
    throw new ValidationError(
      `Provide either {headers, rows} arrays or a 'csv'/'tsv' string`,
    );
  }

  if (headers.length === 0) {
    throw new ValidationError(`Headers must contain at least one column`);
  }

  // Column-count parity check (pad or fail per `strict`).
  const strict = asBool(inputs.strict, false);
  const colCount = headers.length;
  rows = rows.map((row, idx) => {
    if (row.length === colCount) return row;
    if (strict) {
      throw new ValidationError(
        `Row ${idx + 1} has ${row.length} cells but header has ${colCount}`,
      );
    }
    if (row.length < colCount) {
      return [...row, ...Array(colCount - row.length).fill('')];
    }
    return row.slice(0, colCount);
  });

  // Alignment array — one per column, defaulting to 'default'.
  const alignRaw = asArray<unknown>(inputs.alignments) ?? [];
  const alignments: Align[] = headers.map((_, i) => normalizeAlign(alignRaw[i]));

  // Column widths for prettification (skipped when compact=true).
  const compact = asBool(inputs.compact, false);
  const escapedHeaders = headers.map(escapeCell);
  const escapedRows = rows.map((row) => row.map(escapeCell));

  const colWidths = headers.map((_, i) => {
    if (compact) return 1;
    let w = escapedHeaders[i]!.length;
    for (const row of escapedRows) w = Math.max(w, row[i]!.length);
    return w;
  });

  function padCell(cell: string, width: number, align: Align): string {
    if (compact) return cell;
    const pad = width - cell.length;
    if (pad <= 0) return cell;
    if (align === 'right') return ' '.repeat(pad) + cell;
    if (align === 'center') {
      const left = Math.floor(pad / 2);
      return ' '.repeat(left) + cell + ' '.repeat(pad - left);
    }
    return cell + ' '.repeat(pad);
  }

  const headerLine = `| ${escapedHeaders.map((h, i) => padCell(h, colWidths[i]!, alignments[i]!)).join(' | ')} |`;
  const sepLine = `| ${alignments.map((a, i) => alignmentRow(a, Math.max(3, colWidths[i]!))).join(' | ')} |`;
  const bodyLines = escapedRows.map(
    (row) => `| ${row.map((c, i) => padCell(c, colWidths[i]!, alignments[i]!)).join(' | ')} |`,
  );

  const table = [headerLine, sepLine, ...bodyLines].join('\n');

  return {
    table,
    headers,
    row_count: rows.length,
    column_count: headers.length,
    alignments,
  };
}

// ────────────────────────────────────────────────────────────────────────
// 4. generators.random_color_utility  (LIVE — random hex/rgb/hsl)
// ────────────────────────────────────────────────────────────────────────

function rgbToHex(r: number, g: number, b: number): string {
  const h = (n: number) => n.toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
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

function randomColorUtility(inputs: RunInputs): RunOutputs {
  const format = asString(inputs.format, 'hex').toLowerCase();
  if (!['hex', 'rgb', 'hsl', 'all'].includes(format)) {
    throw new ValidationError(`Unknown format '${format}' — expected hex|rgb|hsl|all`);
  }
  const count = clamp(Math.round(asNumber(inputs.count, 1)), 1, 50);
  const seed = asString(inputs.seed, '');
  const rng = makeRng(seed || null);

  type ColorEntry = { hex: string; rgb: string; hsl: string };
  const entries: ColorEntry[] = [];
  for (let i = 0; i < count; i++) {
    const r = randomByte(rng);
    const g = randomByte(rng);
    const b = randomByte(rng);
    const hex = rgbToHex(r, g, b);
    const rgbStr = `rgb(${r}, ${g}, ${b})`;
    const hsl = rgbToHsl(r, g, b);
    const hslStr = `hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)`;
    entries.push({ hex, rgb: rgbStr, hsl: hslStr });
  }

  // Top-level shape: when format !== 'all' we expose a flat `colors[]`
  // string list for swatch grids, plus a structured `entries[]` so the
  // future GenerationDetail UI can render multi-format swatches without
  // an extra runner call.
  const colors =
    format === 'all'
      ? entries.map((e) => e.hex)
      : entries.map((e) => (format === 'hex' ? e.hex : format === 'rgb' ? e.rgb : e.hsl));

  return {
    format,
    count: entries.length,
    seeded: seed.length > 0,
    colors,
    entries,
  };
}

// ────────────────────────────────────────────────────────────────────────
// 5. generators.wifi_qr_generator  (LIVE — config string; image NOT_IMPLEMENTED)
// ────────────────────────────────────────────────────────────────────────

const WIFI_SECURITY = ['WPA', 'WPA2', 'WPA3', 'WEP', 'none', 'nopass'] as const;

function escapeWifiField(s: string): string {
  // Per Wi-Fi Alliance QR spec: backslash-escape `;`, `,`, `"`, `:`, `\`
  // within field values. (Some scanners also tolerate raw chars, but
  // Apple's iOS scanner is strict.)
  return s.replace(/[\\;",:]/g, (c) => `\\${c}`);
}

function wifiQrGenerator(inputs: RunInputs): RunOutputs {
  const ssid = requireString(inputs, 'ssid');
  const securityRaw = asString(inputs.security, 'WPA');
  const security = (
    WIFI_SECURITY.includes(securityRaw as (typeof WIFI_SECURITY)[number])
      ? securityRaw
      : 'WPA'
  ) as (typeof WIFI_SECURITY)[number];

  // Password is required for WPA/WEP, optional/none for `nopass`/`none`.
  const isOpen = security === 'none' || security === 'nopass';
  const password = isOpen ? '' : requireString(inputs, 'password');
  const hidden = asBool(inputs.hidden, false);

  // Normalize the security tag for the QR payload.
  const secTag = isOpen ? 'nopass' : security === 'WEP' ? 'WEP' : 'WPA';

  // WIFI:T:<sec>;S:<ssid>;P:<password>;H:<hidden>;;
  const parts: string[] = [`T:${secTag}`];
  parts.push(`S:${escapeWifiField(ssid)}`);
  if (!isOpen) parts.push(`P:${escapeWifiField(password)}`);
  if (hidden) parts.push(`H:true`);
  const wifiConfigString = `WIFI:${parts.join(';')};;`;

  const format = asString(inputs.format, 'string').toLowerCase();
  if (format === 'image' || format === 'png' || format === 'svg') {
    throw new NotImplementedError(
      `generators.wifi_qr_generator image output requires the 'qrcode' library ` +
        `(~50 KB). TOOL-generators.wifi_qr_generator owns the pnpm-add + ` +
        `lazy-import wiring. The wifi_config_string in the inputs echo can be ` +
        `rendered by any QR library or 3rd-party tool today.`,
    );
  }

  return {
    wifi_config_string: wifiConfigString,
    ssid,
    security: secTag,
    has_password: !isOpen,
    hidden,
  };
}

// ────────────────────────────────────────────────────────────────────────
// 6. generators.qr_code_generator  (LIVE — lazy-imports `qrcode` ~50 KB)
//
// Inventory contract: required `text: string`; optional `size: number`
// (default 256, in px). We additionally expose `error_correction` (L/M/Q/H,
// default 'M'), `margin` (px-equivalent of the quiet-zone modules, default
// 4 — qrcode's own default), and `color_dark` / `color_light` (hex, default
// '#000000' / '#ffffff') so the page can tune output without re-implementing
// the library. Output shape: { png_data_url, size, error_correction, margin,
// color_dark, color_light, byte_size }. byte_size is the raw bytes of the
// decoded PNG payload (computed off the base64 length), useful for the page's
// status chip and for analytics on QR payload size.
// ────────────────────────────────────────────────────────────────────────

const QR_ECC_LEVELS = ['L', 'M', 'Q', 'H'] as const;
type QrEccLevel = (typeof QR_ECC_LEVELS)[number];

function asEccLevel(v: unknown, fallback: QrEccLevel = 'M'): QrEccLevel {
  const s = asString(v, '').toUpperCase();
  return (QR_ECC_LEVELS as readonly string[]).includes(s) ? (s as QrEccLevel) : fallback;
}

function asHexColor(v: unknown, fallback: string): string {
  const s = asString(v, '').trim();
  // qrcode accepts 3/4/6/8-digit hex with leading '#'. Be liberal in what we
  // pass through — qrcode itself raises on truly malformed inputs and the
  // dispatcher surfaces that as HANDLER_THREW.
  return /^#[0-9a-fA-F]{3,8}$/.test(s) ? s : fallback;
}

function dataUrlByteSize(dataUrl: string): number {
  // `data:image/png;base64,XXXXX...` → the bytes are the decoded payload.
  // base64 length × 3/4 minus pad chars. Avoids allocating a Buffer.
  const idx = dataUrl.indexOf(',');
  if (idx < 0) return 0;
  const b64 = dataUrl.slice(idx + 1);
  const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - pad);
}

async function qrCodeGenerator(inputs: RunInputs): Promise<RunOutputs> {
  const text = requireString(inputs, 'text');
  const size = clamp(Math.round(asNumber(inputs.size, 256)), 64, 2048);
  const errorCorrection = asEccLevel(inputs.error_correction, 'M');
  const margin = clamp(Math.round(asNumber(inputs.margin, 4)), 0, 16);
  const colorDark = asHexColor(inputs.color_dark, '#000000');
  const colorLight = asHexColor(inputs.color_light, '#ffffff');

  // Lazy import — `qrcode` (~50 KB) lives in its own async chunk so other
  // generators pages stay light. Same precedent as `js_beautify` in
  // code-formatter.
  const mod = await import('qrcode');
  const QRCode = (mod as { default?: unknown }).default ?? mod;
  const toDataURL = (QRCode as {
    toDataURL?: (text: string, opts: Record<string, unknown>) => Promise<string>;
  }).toDataURL;
  if (typeof toDataURL !== 'function') {
    throw new NotImplementedError(
      `'qrcode' module did not expose a 'toDataURL' function; check the install ` +
        `(got keys: ${Object.keys(mod).join(', ')})`,
    );
  }

  const pngDataUrl = await toDataURL(text, {
    errorCorrectionLevel: errorCorrection,
    margin,
    width: size,
    color: { dark: colorDark, light: colorLight },
    type: 'image/png',
  });

  return {
    png_data_url: pngDataUrl,
    size,
    error_correction: errorCorrection,
    margin,
    color_dark: colorDark,
    color_light: colorLight,
    byte_size: dataUrlByteSize(pngDataUrl),
  };
}

// ────────────────────────────────────────────────────────────────────────
// 7. generators.barcode_generator — wired via jsbarcode (3.12.3).
// ────────────────────────────────────────────────────────────────────────

const BARCODE_FORMATS = ['CODE128', 'CODE39', 'EAN13', 'EAN8', 'UPC', 'ITF14', 'MSI', 'pharmacode', 'codabar'] as const;
type BarcodeFormat = (typeof BARCODE_FORMATS)[number];

async function barcodeGenerator(inputs: RunInputs): Promise<RunOutputs> {
  const text = requireString(inputs, 'text');
  const rawFormat = asString(inputs.format, 'CODE128').toUpperCase();
  // jsbarcode is case-sensitive: CODE128/CODE39/EAN13/UPC use uppercase, pharmacode/codabar lowercase.
  const formatMap: Record<string, BarcodeFormat> = {
    CODE128: 'CODE128', CODE39: 'CODE39', EAN13: 'EAN13', EAN8: 'EAN8',
    UPC: 'UPC', ITF14: 'ITF14', MSI: 'MSI', PHARMACODE: 'pharmacode', CODABAR: 'codabar',
  };
  const format = formatMap[rawFormat] ?? 'CODE128';
  if (typeof document === 'undefined') {
    throw new NotImplementedError(`barcode_generator requires a browser (canvas).`);
  }
  // Dynamic ESM import — `require()` is undefined in the Vite/browser ESM
  // runtime and was the source of the "require not defined" error users hit.
  // jsbarcode 3.x ships a CJS-style default export; both interop shapes are
  // handled below.
  const mod = (await import('jsbarcode')) as { default?: unknown };
  const JsBarcode = (mod.default ?? mod) as
    (canvas: HTMLCanvasElement, text: string, opts: Record<string, unknown>) => void;
  const canvas = document.createElement('canvas');
  try {
    JsBarcode(canvas, text, {
      format,
      displayValue: asBool(inputs.display_value, true),
      width: clamp(Math.round(asNumber(inputs.bar_width, 2)), 1, 4),
      height: clamp(Math.round(asNumber(inputs.height, 100)), 20, 400),
      margin: 10,
    });
  } catch (e) {
    throw new ValidationError(`Barcode generation failed: ${e instanceof Error ? e.message : String(e)}`);
  }
  const dataUrl = canvas.toDataURL('image/png');
  return {
    png_data_url: dataUrl,
    format,
    width: canvas.width,
    height: canvas.height,
    byte_size: dataUrlByteSize(dataUrl),
  };
}

// ────────────────────────────────────────────────────────────────────────
// 8. generators.faq_generator  (LIVE — deterministic, offline, template-based)
//
// Produces plausible placeholder FAQ Q&A pairs seeded by `seed` so the
// "Fake / Random" tab in the FAQ Generator page shows coherent demo content
// without any AI or network call. Uses the file's own seeded RNG helpers
// (hashSeed + mulberry32) for full determinism.
// ────────────────────────────────────────────────────────────────────────

import type { FAQItem } from '@/lib/faq/faq-export';

// Question pools keyed by business_type. Each entry has 12 questions so a
// count of up to 12 can always be satisfied without duplicates.
const QUESTION_POOLS: Record<string, string[]> = {
  generic: [
    'How do I get started?',
    'What payment methods do you accept?',
    'Can I cancel my subscription at any time?',
    'How do I contact support?',
    'Is my data secure?',
    'Do you offer a free trial?',
    'How do I update my account information?',
    'What is your refund policy?',
    'Can I use the service on multiple devices?',
    'How do I reset my password?',
    'Are there any hidden fees?',
    'Do you offer discounts for annual plans?',
  ],
  saas: [
    'How do I integrate with my existing tools?',
    'What API rate limits apply to my plan?',
    'Can I export my data at any time?',
    'How do you handle uptime and availability?',
    'Is there an onboarding guide for new teams?',
    'How does user seat licensing work?',
    'Do you support single sign-on (SSO)?',
    'What happens to my data if I cancel?',
    'Can I upgrade or downgrade my plan mid-cycle?',
    'How do I invite team members to my workspace?',
    'Is there a sandbox environment for testing?',
    'Do you provide an SLA for enterprise customers?',
  ],
  ecommerce: [
    'How do I track my order?',
    'What is your return and exchange policy?',
    'How long does shipping take?',
    'Do you ship internationally?',
    'Can I change or cancel my order after placing it?',
    'How do I apply a discount or promo code?',
    'What payment methods do you accept?',
    'Is it safe to use my credit card on your site?',
    'Do you offer gift wrapping or gift cards?',
    'How do I leave a product review?',
    'What should I do if I receive a damaged item?',
    'How do I contact customer support?',
  ],
  agency: [
    'What types of clients do you typically work with?',
    'How do you price your services?',
    'What does the onboarding process look like?',
    'How long does a typical project take?',
    'Do you offer ongoing retainer packages?',
    'Who will be my point of contact?',
    'Do you sign NDAs?',
    'Can I see examples of your previous work?',
    'How do you handle revisions and feedback?',
    'What project management tools do you use?',
    'Do you work with clients outside your time zone?',
    'What information do you need to provide a quote?',
  ],
  restaurant: [
    'Do you take reservations?',
    'Do you cater to dietary restrictions or allergies?',
    'Is there parking available nearby?',
    'What are your opening hours?',
    'Do you offer takeaway or delivery?',
    'Can I book a private dining room for an event?',
    'Do you have a kids menu?',
    'Can I bring my own cake for a celebration?',
    'Do you accept walk-ins?',
    'Is service charge included in the bill?',
    'Do you offer a loyalty programme?',
    'Where can I see your full menu?',
  ],
};

// Answer templates shaped by answer_length. %TYPE% is replaced with the
// business_type for basic personalisation.
const ANSWER_SHORT: string[] = [
  'Yes, we make it easy for every %TYPE% customer to get started quickly.',
  'Absolutely — our %TYPE% platform is designed with simplicity in mind.',
  'You can reach our support team any time via the help centre.',
  'We use industry-standard encryption to keep your information safe.',
  'Our pricing is transparent with no hidden charges.',
  'Just head to your account settings and follow the prompts.',
  'We process all requests within one business day.',
];

const ANSWER_MEDIUM: string[] = [
  'Getting started is straightforward. Once you sign up, our onboarding wizard guides you through the core features of our %TYPE% platform step by step. Most customers are up and running within minutes.',
  'We accept all major credit and debit cards as well as popular digital wallets. All transactions are processed through our secure payment gateway, so your details are always protected.',
  'Yes, you can cancel at any time from your account dashboard with no penalties. Any unused portion of a prepaid period is refunded according to our standard refund policy.',
  'Our support team is available via live chat, email, and phone during business hours. For urgent issues we also offer a 24/7 emergency line for %TYPE% enterprise customers.',
  'Security is a top priority. We encrypt all data in transit and at rest, conduct regular third-party audits, and comply with industry security standards relevant to the %TYPE% space.',
  'We offer a 14-day free trial with full access to all features. No credit card is required to get started — simply create an account and begin exploring.',
  'You can update your name, email, and billing details directly from your profile page. Changes take effect immediately and you will receive a confirmation email.',
];

const ANSWER_LONG: string[] = [
  'Getting started with our %TYPE% platform is designed to be as smooth as possible. After signing up, you will be greeted by our interactive onboarding wizard that walks you through each core feature. We also provide a comprehensive knowledge base, video tutorials, and live onboarding sessions hosted by our customer success team. Most new users complete their initial setup within 30 minutes and are producing real results on day one.',
  'We accept Visa, Mastercard, American Express, and Discover credit and debit cards, as well as PayPal and several regional payment methods depending on your country. For enterprise %TYPE% customers, we also support invoicing with net-30 payment terms. All transactions are processed via our PCI-DSS Level 1 compliant payment gateway, and we never store your full card details on our servers.',
  'You can cancel your subscription at any point from the Billing section of your account settings — no phone call or email required. Cancellations take effect at the end of the current billing cycle, so you retain access to all %TYPE% features until your paid period expires. If you have prepaid annually and cancel within the first 30 days, you are eligible for a pro-rated refund under our money-back guarantee.',
  'Our support team is available Monday to Friday 08:00 – 20:00 UTC via live chat and email. We also maintain an extensive self-serve knowledge base and a community forum where experienced %TYPE% users share tips and best practices. Enterprise plan customers additionally receive a dedicated account manager and access to our 24/7 priority support line with a guaranteed 1-hour first-response SLA.',
  'Data security is fundamental to our %TYPE% service. All data is encrypted in transit using TLS 1.3 and at rest using AES-256 encryption. We conduct annual penetration tests with independent security researchers, maintain SOC 2 Type II certification, and provide a detailed security whitepaper on request. Access controls follow the principle of least privilege, and all employee access to production systems is logged and audited.',
];

function getAnswerPool(answerLength: string): string[] {
  if (answerLength === 'short') return ANSWER_SHORT;
  if (answerLength === 'long') return ANSWER_LONG;
  return ANSWER_MEDIUM; // default: medium
}

function buildAnswer(template: string, businessType: string, tone: string): string {
  let answer = template.replace(/%TYPE%/g, businessType);
  // Apply a very light tone adjustment without any extra logic surface.
  if (tone === 'formal') {
    answer = answer.replace(/\bYes,\b/g, 'Certainly,').replace(/\bAbsolutely\b/g, 'Indeed');
  } else if (tone === 'casual') {
    answer = answer.replace(/\bYes,\b/g, 'Yep,').replace(/\bCertainly,\b/g, 'Sure,');
  }
  return answer;
}

export async function faqGenerator(
  inputs: Record<string, unknown>,
): Promise<{ items: FAQItem[] }> {
  const rawCount = asNumber(inputs.count, 5);
  const count = clamp(Math.round(rawCount), 1, 50);
  const businessType = asString(inputs.business_type, 'generic').toLowerCase();
  const questionStyle = asString(inputs.question_style, 'informational').toLowerCase();
  const tone = asString(inputs.tone, 'neutral').toLowerCase();
  const answerLength = asString(inputs.answer_length, 'medium').toLowerCase();
  const seed = asString(inputs.seed, 'default');

  // Resolve question pool — fall back to generic if business_type unknown.
  const pool = QUESTION_POOLS[businessType] ?? QUESTION_POOLS['generic']!;

  // Optionally bias toward question_style. For now we filter no questions
  // by style (all pools are informational by default) — a future iteration
  // can tag questions; the parameter is forwarded for FE compatibility.
  void questionStyle;

  // Deterministically shuffle the pool using the seeded RNG and take `count`
  // items (capped at pool length to avoid duplicates).
  const rng = makeRng(seed);
  const shuffled = fisherYates(pool, rng);
  const selected = shuffled.slice(0, Math.min(count, shuffled.length));

  // Pick answers: we cycle through the answer pool deterministically. Each
  // answer pick uses another draw from the same RNG stream so position
  // correlates with seed, not just pool index.
  const answerPool = getAnswerPool(answerLength);

  const items: FAQItem[] = selected.map((question, index) => {
    // Deterministic answer selection: draw a float and map to answer index.
    const answerIndex = Math.floor(rng() * answerPool.length);
    const rawAnswer = answerPool[answerIndex] ?? answerPool[0]!;
    const answer = buildAnswer(rawAnswer, businessType !== 'generic' ? businessType : 'our', tone);

    return {
      id: `${seed}-${index}`,
      question,
      answer,
      source: 'random' as const,
    };
  });

  return { items };
}

// ────────────────────────────────────────────────────────────────────────
// 9. generators.username_generator  (LIVE — deterministic, offline)
//
// Produces distinct seeded usernames in four styles:
//   adjective_noun, noun_number, random, leet
// ────────────────────────────────────────────────────────────────────────

const USERNAME_ADJECTIVES: string[] = [
  'swift', 'brave', 'cool', 'dark', 'epic',
  'fast', 'gold', 'hidden', 'iron', 'jade',
  'keen', 'loud', 'misty', 'noble', 'odd',
  'pale', 'quiet', 'red', 'solar', 'tiny',
];

const USERNAME_NOUNS: string[] = [
  'falcon', 'tiger', 'wolf', 'dragon', 'eagle',
  'hawk', 'lion', 'panda', 'raven', 'shark',
  'storm', 'thunder', 'viper', 'whale', 'zebra',
  'comet', 'frost', 'ghost', 'pixel', 'spark',
];

function leetify(s: string): string {
  return s
    .replace(/a/g, '4')
    .replace(/e/g, '3')
    .replace(/o/g, '0')
    .replace(/i/g, '1')
    .replace(/s/g, '5');
}

const SEP_MAP: Record<string, string> = { none: '', _: '_', '.': '.', '-': '-' };

export function usernameGenerator(inputs: Record<string, unknown>): { items: string[] } {
  const style = asString(inputs.style, 'adjective_noun');
  const count = clamp(Math.round(asNumber(inputs.count, 10)), 1, 50);
  const sepKey = asString(inputs.separator, 'none');
  const sep = sepKey in SEP_MAP ? SEP_MAP[sepKey]! : '';
  const maxLength = clamp(Math.round(asNumber(inputs.max_length, 20)), 6, 30);
  const seed = asString(inputs.seed, 'default');
  const rng = makeRng(seed);

  const seen = new Set<string>();
  const items: string[] = [];

  // Random alphanumeric chars for 'random' style
  const ALPHANUM = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const randomStr = (len: number): string => {
    let s = '';
    for (let i = 0; i < len; i++) {
      s += ALPHANUM[Math.floor(rng() * ALPHANUM.length)];
    }
    return s;
  };

  let attempts = 0;
  const maxAttempts = count * 100;

  while (items.length < count && attempts < maxAttempts) {
    attempts++;
    let username: string;

    if (style === 'random') {
      const len = Math.min(maxLength, 12);
      username = randomStr(len);
    } else if (style === 'noun_number') {
      const noun = USERNAME_NOUNS[Math.floor(rng() * USERNAME_NOUNS.length)]!;
      const digits = Math.floor(rng() * 2) === 0 ? 3 : 4;
      const num = Math.floor(rng() * Math.pow(10, digits));
      const numStr = num.toString().padStart(digits, '0');
      username = sep === '' ? noun + numStr : noun + sep + numStr;
    } else {
      // adjective_noun or leet (same base, then leetify)
      const adj = USERNAME_ADJECTIVES[Math.floor(rng() * USERNAME_ADJECTIVES.length)]!;
      const noun = USERNAME_NOUNS[Math.floor(rng() * USERNAME_NOUNS.length)]!;
      if (sep === '') {
        // camelCase join
        username = adj + noun.charAt(0).toUpperCase() + noun.slice(1);
      } else {
        username = adj + sep + noun;
      }
      if (style === 'leet') {
        username = leetify(username);
      }
    }

    // Truncate to max_length
    username = username.slice(0, maxLength);

    if (!seen.has(username)) {
      seen.add(username);
      items.push(username);
    }
  }

  // If pool exhausted (rare), append seeded numbers to fill
  let suffix = 0;
  while (items.length < count) {
    const base = items[items.length % Math.max(1, items.length - 1)] ?? 'user';
    const candidate = (base + suffix).slice(0, maxLength);
    if (!seen.has(candidate)) {
      seen.add(candidate);
      items.push(candidate);
    }
    suffix++;
  }

  return { items };
}

// ────────────────────────────────────────────────────────────────────────
// 10. generators.coupon_code_generator  (LIVE — deterministic, offline)
//
// Generates distinct seeded coupon codes with optional prefix and grouping.
// ────────────────────────────────────────────────────────────────────────

const CHARSETS: Record<string, string> = {
  alphanumeric: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',
  alpha: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  numeric: '0123456789',
  // no_ambiguous: A-Z0-9 minus 0, O, 1, I, L
  no_ambiguous: 'ABCDEFGHJKMNPQRSTUVWXYZ23456789',
};

function buildCouponBody(length: number, charset: string, groupSize: number, rng: () => number): string {
  // Generate `length` chars from charset
  let body = '';
  for (let i = 0; i < length; i++) {
    body += charset[Math.floor(rng() * charset.length)];
  }
  // Insert dashes every group_size characters if requested
  if (groupSize > 0) {
    const parts: string[] = [];
    for (let i = 0; i < body.length; i += groupSize) {
      parts.push(body.slice(i, i + groupSize));
    }
    body = parts.join('-');
  }
  return body;
}

export function couponCodeGenerator(inputs: Record<string, unknown>): { items: string[] } {
  const count = clamp(Math.round(asNumber(inputs.count, 10)), 1, 100);
  const length = clamp(Math.round(asNumber(inputs.length, 8)), 4, 16);
  const prefix = asString(inputs.prefix, '').toUpperCase().trim();
  const charsetKey = asString(inputs.charset, 'no_ambiguous');
  const charset = CHARSETS[charsetKey] ?? CHARSETS['no_ambiguous']!;
  const groupSize = clamp(Math.round(asNumber(inputs.group_size, 0)), 0, 8);
  const seed = asString(inputs.seed, 'default');
  const rng = makeRng(seed);

  const seen = new Set<string>();
  const items: string[] = [];

  let attempts = 0;
  const maxAttempts = count * 200;

  while (items.length < count && attempts < maxAttempts) {
    attempts++;
    const body = buildCouponBody(length, charset, groupSize, rng);
    const code = prefix ? `${prefix}-${body}` : body;
    if (!seen.has(code)) {
      seen.add(code);
      items.push(code);
    }
  }

  return { items };
}

// ────────────────────────────────────────────────────────────────────────
// 11. generators.invoice_id_generator  (LIVE — sequential, offline)
//
// Generates sequential invoice IDs with optional date segment.
// NOT random — fully deterministic given inputs.
// ────────────────────────────────────────────────────────────────────────

function formatDateSegment(date: Date, segment: string): string {
  const yyyy = date.getUTCFullYear().toString();
  const mm = (date.getUTCMonth() + 1).toString().padStart(2, '0');
  const dd = date.getUTCDate().toString().padStart(2, '0');
  if (segment === 'YYYY') return yyyy;
  if (segment === 'YYYYMM') return yyyy + mm;
  if (segment === 'YYYYMMDD') return yyyy + mm + dd;
  return '';
}

export function invoiceIdGenerator(inputs: Record<string, unknown>): { items: string[] } {
  const count = clamp(Math.round(asNumber(inputs.count, 10)), 1, 100);
  const prefix = asString(inputs.prefix, 'INV').trim();
  const startNumber = Math.round(asNumber(inputs.start_number, 1001));
  const padding = clamp(Math.round(asNumber(inputs.padding, 5)), 0, 10);
  const dateSegment = asString(inputs.date_segment, 'none');
  const separatorRaw = asString(inputs.separator, '-');
  const sep = separatorRaw === 'none' ? '' : separatorRaw;

  // Parse the date
  const dateInput = asString(inputs.date, '');
  const date = dateInput ? new Date(dateInput) : new Date();

  const dateSeg = dateSegment !== 'none' ? formatDateSegment(date, dateSegment) : '';

  const items: string[] = [];
  for (let i = 0; i < count; i++) {
    const num = startNumber + i;
    const paddedNum = num.toString().padStart(padding, '0');

    // Build segments: prefix, dateSeg (if any), paddedNum
    const segments: string[] = [];
    if (prefix) segments.push(prefix);
    if (dateSeg) segments.push(dateSeg);
    segments.push(paddedNum);

    items.push(segments.join(sep));
  }

  return { items };
}

// ────────────────────────────────────────────────────────────────────────
// Tool dispatch map.
// ────────────────────────────────────────────────────────────────────────

type ToolHandler = (inputs: RunInputs) => RunOutputs | Promise<RunOutputs>;

const HANDLERS: Record<string, ToolHandler> = {
  'generators.list_randomizer': listRandomizer,
  'generators.lorem_picsum': loremPicsum,
  'generators.markdown_table_generator': markdownTableGenerator,
  'generators.random_color_utility': randomColorUtility,
  'generators.wifi_qr_generator': wifiQrGenerator,
  'generators.qr_code_generator': qrCodeGenerator,
  'generators.barcode_generator': barcodeGenerator,
  'generators.faq_generator': (inputs) => faqGenerator(inputs),
  'generators.username_generator': (inputs) => usernameGenerator(inputs),
  'generators.coupon_code_generator': (inputs) => couponCodeGenerator(inputs),
  'generators.invoice_id_generator': (inputs) => invoiceIdGenerator(inputs),
};

/** Inventory `tool_id`s this runner is responsible for. Used by tests to
 *  detect drift against TOOLS_INVENTORY.json. */
export const GENERATORS_RUNNER_TOOL_IDS: readonly string[] = Object.freeze(
  Object.keys(HANDLERS),
);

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

const RUNNER_KEY = 'generators-runner';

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
      errorMessage: `generators-runner does not handle tool '${toolId}'`,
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

export const generatorsRunner: RunnerModule = {
  key: RUNNER_KEY,
  categories: Object.freeze(['generators']),
  run,
};

export default generatorsRunner;
