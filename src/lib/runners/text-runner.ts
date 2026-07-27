// Text category runner (RUNNER-text-runner — phase-5-tool-runners).
//
// Responsibilities
// ────────────────────────────────────────────────────────────────────────
// Implements the 33 text-category tools listed in
// `planning/TOOLS_INVENTORY.json#tools[?category_id=='text']`. Every tool
// dispatches to a pure-JS handler in this module — no network calls, no
// external library imports beyond what the runtime already provides
// (`Intl.Segmenter`, `String.prototype.normalize`, etc.). Server-side
// counterparts in `fyxel-backend` MUST stay byte-equivalent in behaviour
// (case-converter on the client and server should produce identical
// output) so a future hybrid-mode dispatcher (PRD-29 sketch) doesn't
// surface user-visible drift.
//
// Library-gated tools
// ────────────────────────────────────────────────────────────────────────
// Four tools genuinely need a JS library that we don't want to pull into
// the portal bundle until their per-tool UI page lands. Those handlers
// return `{ ok: false, errorCode: 'NOT_IMPLEMENTED', errorMessage: ... }`
// with the specific library name in the message so the follow-up TOOL-*
// task can grep for the sentinel and wire in the dep:
//
//   - `text.markdown_to_html`     — WIRED (marked@18 + dompurify@3)
//   - `text.html_to_markdown`     — needs `turndown`
//   - `text.ascii_art_generator`  — needs `figlet` + a font payload
//   - `text.text_to_handwriting`  — needs `jspdf` (server-side preferred)
//
// Every other tool ships a working implementation in this iteration so
// the 29 thin TOOL-* UI tasks can wire the runner contract directly.
//
// Why all 33 in one file
// ────────────────────────────────────────────────────────────────────────
// Splitting per-tool would multiply the lazy-load boundary surface and
// force every tool page to import a per-tool ESM chunk by name. Keeping
// them in one ~700-line file lets the runner be a single Vite chunk that
// the dispatcher imports once; the handlers themselves are tiny (the
// median tool is <15 LoC of pure logic).
//
// Telemetry contract
// ────────────────────────────────────────────────────────────────────────
// `run()` always emits ONE pair of events: `tool.run.started` at entry
// and either `tool.run.completed` or `tool.run.failed` at exit. Never
// emits both terminal events. Handler exceptions are caught and surface
// as `tool.run.failed` with `errorCode='HANDLER_THREW'` so the dashboard
// never sees a started-without-terminal orphan.

import { marked } from 'marked';
import DOMPurify from 'dompurify';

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

function requireString(inputs: RunInputs, key: string): string {
  const v = inputs[key];
  if (typeof v !== 'string') {
    throw new ValidationError(`Required input '${key}' must be a string`);
  }
  return v;
}

class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

// ────────────────────────────────────────────────────────────────────────
// Per-tool handlers (alphabetical-by-tool_id where reasonable).
// Each returns `RunOutputs` synchronously and throws `ValidationError`
// for boundary failures. NOT_IMPLEMENTED handlers throw a special sentinel.
// ────────────────────────────────────────────────────────────────────────

class NotImplementedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NotImplementedError';
  }
}

// text.case_converter
function caseConverter(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const format = asString(inputs.format, 'lower');
  const out = convertCase(text, format);
  return { text: out };
}

function convertCase(text: string, format: string): string {
  switch (format) {
    case 'upper':
      return text.toLocaleUpperCase();
    case 'lower':
      return text.toLocaleLowerCase();
    case 'title':
      return text.replace(/\w\S*/g, (w) => w[0]!.toLocaleUpperCase() + w.slice(1).toLocaleLowerCase());
    case 'sentence':
      return text
        .toLocaleLowerCase()
        .replace(/(^\s*\w|[.!?]\s+\w)/g, (m) => m.toLocaleUpperCase());
    case 'camel':
      return toWords(text)
        .map((w, i) => (i === 0 ? w.toLocaleLowerCase() : capitalize(w)))
        .join('');
    case 'pascal':
      return toWords(text).map(capitalize).join('');
    case 'snake':
      return toWords(text).map((w) => w.toLocaleLowerCase()).join('_');
    case 'kebab':
      return toWords(text).map((w) => w.toLocaleLowerCase()).join('-');
    case 'constant':
      return toWords(text).map((w) => w.toLocaleUpperCase()).join('_');
    case 'dot':
      return toWords(text).map((w) => w.toLocaleLowerCase()).join('.');
    default:
      throw new ValidationError(`Unsupported format '${format}'`);
  }
}

function toWords(text: string): string[] {
  return text
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_\-.]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

function capitalize(w: string): string {
  if (!w) return w;
  return w[0]!.toLocaleUpperCase() + w.slice(1).toLocaleLowerCase();
}

// text.word_counter
function wordCounter(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const trimmed = text.trim();
  const words = trimmed === '' ? 0 : trimmed.split(/\s+/).length;
  const chars = text.length;
  const charsNoSpaces = text.replace(/\s/g, '').length;
  const sentences = (text.match(/[.!?]+(\s|$)/g) || []).length;
  const lines = text === '' ? 0 : text.split(/\r?\n/).length;
  const readingTimeMin = Math.max(1, Math.ceil(words / 225));
  return {
    counts: {
      words,
      characters: chars,
      characters_no_spaces: charsNoSpaces,
      sentences,
      lines,
      reading_time_min: readingTimeMin,
    },
  };
}

// text.character_counter
function characterCounter(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  return {
    counts: {
      characters: text.length,
      characters_no_spaces: text.replace(/\s/g, '').length,
      bytes_utf8: new TextEncoder().encode(text).length,
    },
  };
}

// text.text_reverser
function textReverser(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const mode = asString(inputs.mode, 'char');
  let out: string;
  switch (mode) {
    case 'char': {
      const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
      out = Array.from(segmenter.segment(text), (s) => s.segment).reverse().join('');
      break;
    }
    case 'word':
      out = text.split(/(\s+)/).reverse().join('');
      break;
    case 'line':
      out = text.split(/\r?\n/).reverse().join('\n');
      break;
    default:
      throw new ValidationError(`Unsupported mode '${mode}'`);
  }
  return { text: out };
}

// text.text_repeater
function textRepeater(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const count = Math.max(0, Math.floor(asNumber(inputs.count, 2)));
  if (count > 10_000) throw new ValidationError('count must be <= 10000');
  const separator = asString(inputs.separator, '\n').replace(/\\n/g, '\n').replace(/\\t/g, '\t');
  const out = count === 0 ? '' : Array(count).fill(text).join(separator);
  return { text: out };
}

// text.text_splitter
function textSplitter(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const delimiter = asString(inputs.delimiter, '\n').replace(/\\n/g, '\n').replace(/\\t/g, '\t');
  if (delimiter === '') throw new ValidationError("delimiter must not be empty");
  const parts = text.split(delimiter);
  return { parts, count: parts.length };
}

// text.whitespace_remover
function whitespaceRemover(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const mode = asString(inputs.mode, 'all');
  let out: string;
  switch (mode) {
    case 'trim':
      out = text.split(/\r?\n/).map((l) => l.trim()).join('\n');
      break;
    case 'collapse':
      out = text.replace(/[ \t]+/g, ' ');
      break;
    case 'all':
    default:
      out = text.replace(/\s+/g, '');
      break;
  }
  return { text: out };
}

// text.remove_empty_lines
function removeEmptyLines(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const out = text.split(/\r?\n/).filter((l) => l.trim() !== '').join('\n');
  return { text: out };
}

// text.dedupe_lines
function dedupeLines(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const caseSensitive = asBool(inputs.case_sensitive, true);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const l of text.split(/\r?\n/)) {
    const k = caseSensitive ? l : l.toLocaleLowerCase();
    if (!seen.has(k)) {
      seen.add(k);
      out.push(l);
    }
  }
  return { text: out.join('\n'), removed: text.split(/\r?\n/).length - out.length };
}

// text.sort_lines
function sortLines(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const mode = asString(inputs.mode, 'asc');
  const numeric = asBool(inputs.numeric, false);
  const lines = text.split(/\r?\n/);
  const collator = new Intl.Collator(undefined, { numeric, sensitivity: 'base' });
  lines.sort((a, b) => collator.compare(a, b));
  if (mode === 'desc') lines.reverse();
  return { text: lines.join('\n') };
}

// text.reverse_lines
function reverseLines(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  return { text: text.split(/\r?\n/).reverse().join('\n') };
}

// text.add_line_numbers
function addLineNumbers(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const start = Math.floor(asNumber(inputs.start, 1));
  const separator = asString(inputs.separator, '. ');
  const lines = text.split(/\r?\n/);
  const width = String(start + lines.length - 1).length;
  const out = lines
    .map((l, i) => String(start + i).padStart(width, ' ') + separator + l)
    .join('\n');
  return { text: out };
}

// text.prefix_suffix_lines
function prefixSuffixLines(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const prefix = asString(inputs.prefix, '');
  const suffix = asString(inputs.suffix, '');
  const out = text.split(/\r?\n/).map((l) => prefix + l + suffix).join('\n');
  return { text: out };
}

// text.find_replace
function findReplace(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const find = asString(inputs.find, '');
  const replace = asString(inputs.replace, '');
  const useRegex = asBool(inputs.regex, false);
  const caseSensitive = asBool(inputs.case_sensitive, true);
  if (find === '') throw new ValidationError("'find' must not be empty");
  let count = 0;
  let out: string;
  if (useRegex) {
    let re: RegExp;
    try {
      re = new RegExp(find, caseSensitive ? 'g' : 'gi');
    } catch (err) {
      throw new ValidationError(`Invalid regex: ${(err as Error).message}`);
    }
    // `replace` may contain $1/$2/$& backreferences — pass it as the STRING
    // replacement so JS performs native group substitution. A function replacer
    // (the previous impl) emits "$1"/"$2" literally, silently breaking every
    // capture-group replacement. Count matches separately.
    count = (text.match(re) ?? []).length;
    out = text.replace(re, replace);
  } else {
    if (caseSensitive) {
      out = text.split(find).join(replace);
      count = (text.length - out.length + replace.length * ((text.length - out.length) / Math.max(1, find.length - replace.length))) || 0;
      // Exact count via split
      count = text.split(find).length - 1;
    } else {
      const re = new RegExp(find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
      out = text.replace(re, () => {
        count++;
        return replace;
      });
    }
  }
  return { text: out, replacements: count };
}

// text.text_diff — simple line-level diff using LCS
function textDiff(inputs: RunInputs): RunOutputs {
  const a = requireString(inputs, 'text_a');
  const b = requireString(inputs, 'text_b');
  const linesA = a.split(/\r?\n/);
  const linesB = b.split(/\r?\n/);
  const diff = computeLineDiff(linesA, linesB);
  return {
    diff,
    additions: diff.filter((d) => d.type === 'add').length,
    deletions: diff.filter((d) => d.type === 'del').length,
    unchanged: diff.filter((d) => d.type === 'eq').length,
  };
}

interface DiffLine {
  type: 'eq' | 'add' | 'del';
  line: string;
}

function computeLineDiff(a: string[], b: string[]): DiffLine[] {
  const m = a.length;
  const n = b.length;
  // LCS DP — O(m·n) time and space. Acceptable for ≤ ~2000 lines client-side.
  if (m * n > 4_000_000) {
    // Bail out — naive impl would block the main thread. Surface guidance.
    throw new ValidationError('Inputs too large for client diff (>2000×2000 lines). Use the server runner.');
  }
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) dp[i]![j] = dp[i + 1]![j + 1]! + 1;
      else dp[i]![j] = Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
    }
  }
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      out.push({ type: 'eq', line: a[i]! });
      i++;
      j++;
    } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) {
      out.push({ type: 'del', line: a[i]! });
      i++;
    } else {
      out.push({ type: 'add', line: b[j]! });
      j++;
    }
  }
  while (i < m) out.push({ type: 'del', line: a[i++]! });
  while (j < n) out.push({ type: 'add', line: b[j++]! });
  return out;
}

// text.markdown_to_html — uses `marked` (parse) + `dompurify` (sanitize).
// We import lazily inside the handler so the deps only enter the chunk
// that imports this runner (`text-runner.ts` is already lazy-loaded by
// every text-tool page) rather than the initial app bundle. Marked's
// `parse()` is synchronous by default in v18 (no `async: true` enables
// the promise return), so we don't need `await` here and the handler
// stays in the synchronous `(inputs: RunInputs) => RunOutputs` shape
// the dispatch map expects.
//
// Inputs (per TOOLS_INVENTORY.json#tool_id='text.markdown_to_html'):
//   - `text` (string, required) — markdown source
//   - `gfm` (boolean, default true) — toggle GitHub Flavored Markdown
//   - `breaks` (boolean, default false) — single-newline → <br>
//   - `sanitize` (boolean, default true) — DOMPurify pass before return
// Output:
//   - `html` (string) — rendered HTML (sanitized when `sanitize=true`)
//
// Hard ceilings (UI clamps before this runs; runner enforces as a
// defense-in-depth backstop so a future direct-API caller can't pin
// the JS thread on a 10MB markdown blob):
//   - input length > MAX_MARKDOWN_LENGTH → VALIDATION_FAILED
function markdownToHtml(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  if (text.length > MAX_MARKDOWN_LENGTH) {
    throw new ValidationError(
      `Markdown input is too large (${text.length} chars > ${MAX_MARKDOWN_LENGTH} limit).`,
    );
  }
  const gfm = asBool(inputs.gfm, true);
  const breaks = asBool(inputs.breaks, false);
  const sanitize = asBool(inputs.sanitize, true);

  // `marked.parse` is synchronous when `async: false` (the default).
  // We pass options inline so a parallel handler in the same module
  // doesn't have to fight over `marked.use()`'s global config.
  const rendered = marked.parse(text, { gfm, breaks, async: false });
  // `async: false` narrows the return to `string` at runtime, but the
  // overload signature still includes `string | Promise<string>` for
  // backwards compat. Guard so a future marked release can't surface
  // an unawaited promise as the `html` output.
  if (typeof rendered !== 'string') {
    throw new ValidationError(
      'Markdown parser returned a non-string result (unexpected async mode).',
    );
  }

  const html = sanitize ? DOMPurify.sanitize(rendered) : rendered;
  return { html };
}

const MAX_MARKDOWN_LENGTH = 500_000;

// text.html_to_markdown — LIVE (lazy-imports `turndown` ~50 KB)
//
// Inputs: { html: string (required), heading_style?: 'setext'|'atx' (default 'atx'),
// bullet_list_marker?: '-'|'+'|'*' (default '-'), code_block_style?: 'indented'|'fenced'
// (default 'fenced'), em_delimiter?: '_'|'*' (default '_'), strong_delimiter?:
// '**'|'__' (default '**'), link_style?: 'inlined'|'referenced' (default 'inlined') }.
// Output: { text: string, byte_size: number, char_count: number }.
//
// Library is loaded asynchronously the first time the handler runs; subsequent
// invocations reuse the cached module (Vite's `import()` returns the same
// Promise for repeated calls). Same lazy-import-inside-handler pattern as
// `code-formatter.jsBeautify` (js-beautify) and `generators-runner.qrCodeGenerator`
// (qrcode) — pinned in the architectural artefact section of each run-log.
async function htmlToMarkdown(inputs: RunInputs): Promise<RunOutputs> {
  const html = requireString(inputs, 'html');
  const headingStyle = asEnum(inputs.heading_style, ['setext', 'atx'] as const, 'atx');
  const bulletListMarker = asEnum(
    inputs.bullet_list_marker,
    ['-', '+', '*'] as const,
    '-',
  );
  const codeBlockStyle = asEnum(
    inputs.code_block_style,
    ['indented', 'fenced'] as const,
    'fenced',
  );
  const emDelimiter = asEnum(inputs.em_delimiter, ['_', '*'] as const, '_');
  const strongDelimiter = asEnum(inputs.strong_delimiter, ['**', '__'] as const, '**');
  const linkStyle = asEnum(inputs.link_style, ['inlined', 'referenced'] as const, 'inlined');

  const mod = await import('turndown');
  const TurndownService =
    (mod as { default?: unknown }).default ?? (mod as { TurndownService?: unknown }).TurndownService ?? mod;
  if (typeof TurndownService !== 'function') {
    throw new NotImplementedError(
      `'turndown' module did not expose a constructor; check the install (got keys: ${Object.keys(mod).join(', ')})`,
    );
  }

  const Ctor = TurndownService as new (opts: Record<string, unknown>) => {
    turndown: (html: string) => string;
  };
  const service = new Ctor({
    headingStyle,
    bulletListMarker,
    codeBlockStyle,
    emDelimiter,
    strongDelimiter,
    linkStyle,
  });

  const text = service.turndown(html);
  const byteSize = new TextEncoder().encode(text).length;

  return { text, byte_size: byteSize, char_count: text.length };
}

// Tiny enum-narrowing helper local to text-runner. We can't widen the shared
// `asString` helper because the typed allowlist needs to live alongside the
// runtime check.
function asEnum<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
  return typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
}

// text.ascii_art_generator — LIVE (built-in 5×5 "Block" font, no external lib).
//
// The original design called for figlet (~300 KB raw with fonts in browser
// builds). Inlining a 5-row block font keeps the portal bundle <1 KB heavier
// and covers the high-volume use case (uppercase letters + digits + space)
// without dragging in a Node-shaped font-loader. Future iterations can add
// alternative fonts behind a `font` input — the dispatch keys off `font`
// already and falls back to 'block' for unknown values.
//
// Inputs: { text: string (required), font?: 'block' (only built-in for now),
//   character_spacing?: number (default 1, clamped to [0, 5]) }.
// Output: { text: string, width: number, height: number, font: string }.
//
// Lowercase input is uppercased before lookup. Characters outside the font
// table (lower-codepoint ASCII, foreign scripts, emoji) render as a blank
// 5×5 cell so spacing is preserved — matching the figlet-on-Standard
// behaviour for unmapped glyphs.

const ASCII_FONT_HEIGHT = 5;
const ASCII_FONT_WIDTH = 5;

/** 5-row × 5-column block font. Each entry is exactly 5 rows of 5 chars. */
const ASCII_FONT_BLOCK: Readonly<Record<string, readonly string[]>> = Object.freeze({
  A: [' ### ', '#   #', '#####', '#   #', '#   #'],
  B: ['#### ', '#   #', '#### ', '#   #', '#### '],
  C: [' ####', '#    ', '#    ', '#    ', ' ####'],
  D: ['#### ', '#   #', '#   #', '#   #', '#### '],
  E: ['#####', '#    ', '###  ', '#    ', '#####'],
  F: ['#####', '#    ', '###  ', '#    ', '#    '],
  G: [' ####', '#    ', '#  ##', '#   #', ' ####'],
  H: ['#   #', '#   #', '#####', '#   #', '#   #'],
  I: ['#####', '  #  ', '  #  ', '  #  ', '#####'],
  J: ['#####', '   # ', '   # ', '#  # ', ' ##  '],
  K: ['#   #', '#  # ', '###  ', '#  # ', '#   #'],
  L: ['#    ', '#    ', '#    ', '#    ', '#####'],
  M: ['#   #', '## ##', '# # #', '#   #', '#   #'],
  N: ['#   #', '##  #', '# # #', '#  ##', '#   #'],
  O: [' ### ', '#   #', '#   #', '#   #', ' ### '],
  P: ['#### ', '#   #', '#### ', '#    ', '#    '],
  Q: [' ### ', '#   #', '#   #', '#  ##', ' ### '],
  R: ['#### ', '#   #', '#### ', '#  # ', '#   #'],
  S: [' ####', '#    ', ' ### ', '    #', '#### '],
  T: ['#####', '  #  ', '  #  ', '  #  ', '  #  '],
  U: ['#   #', '#   #', '#   #', '#   #', ' ### '],
  V: ['#   #', '#   #', '#   #', ' # # ', '  #  '],
  W: ['#   #', '#   #', '# # #', '## ##', '#   #'],
  X: ['#   #', ' # # ', '  #  ', ' # # ', '#   #'],
  Y: ['#   #', ' # # ', '  #  ', '  #  ', '  #  '],
  Z: ['#####', '   # ', '  #  ', ' #   ', '#####'],
  '0': [' ### ', '#  ##', '# # #', '##  #', ' ### '],
  '1': ['  #  ', ' ##  ', '  #  ', '  #  ', ' ### '],
  '2': [' ### ', '#   #', '   # ', '  #  ', '#####'],
  '3': ['#### ', '    #', ' ### ', '    #', '#### '],
  '4': ['#  # ', '#  # ', '#####', '   # ', '   # '],
  '5': ['#####', '#    ', '#### ', '    #', '#### '],
  '6': [' ####', '#    ', '#### ', '#   #', ' ### '],
  '7': ['#####', '    #', '   # ', '  #  ', ' #   '],
  '8': [' ### ', '#   #', ' ### ', '#   #', ' ### '],
  '9': [' ### ', '#   #', ' ####', '    #', '#### '],
  ' ': ['     ', '     ', '     ', '     ', '     '],
  '!': ['  #  ', '  #  ', '  #  ', '     ', '  #  '],
  '?': [' ### ', '#   #', '   # ', '  #  ', '  #  '],
  '.': ['     ', '     ', '     ', '     ', '  #  '],
  ',': ['     ', '     ', '     ', '  #  ', ' #   '],
  '-': ['     ', '     ', '#####', '     ', '     '],
});

const ASCII_BLANK_GLYPH: readonly string[] = [
  '     ', '     ', '     ', '     ', '     ',
];

function asciiArt(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  // Only one built-in font for now; future TOOL-text.ascii_art_generator_v2
  // can add `slim` / `big` etc. without breaking the contract.
  const font = asEnum(inputs.font, ['block'] as const, 'block');
  const spacing = Math.max(0, Math.min(5, Math.floor(asNumber(inputs.character_spacing, 1))));
  const glyphs = text
    .toUpperCase()
    .split('')
    .map((ch) => ASCII_FONT_BLOCK[ch] ?? ASCII_BLANK_GLYPH);
  // If the input was empty, render a single blank glyph so the output is
  // visually non-empty (5 rows of spaces) — mirrors figlet's behaviour for
  // empty text and avoids a confusing zero-row output.
  const effective = glyphs.length === 0 ? [ASCII_BLANK_GLYPH] : glyphs;
  const sep = ' '.repeat(spacing);
  const rows: string[] = [];
  for (let r = 0; r < ASCII_FONT_HEIGHT; r += 1) {
    rows.push(effective.map((g) => g[r]).join(sep));
  }
  const out = rows.join('\n');
  // Width = sum of glyph widths + (n-1) separators. For mixed-width fonts
  // this would need a per-glyph length scan; the block font is fixed-width
  // so we can compute analytically.
  const width = effective.length * ASCII_FONT_WIDTH + Math.max(0, effective.length - 1) * spacing;
  return { text: out, width, height: ASCII_FONT_HEIGHT, font };
}

// text.text_to_binary
function textToBinary(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const separator = asString(inputs.separator, ' ');
  const bytes = Array.from(new TextEncoder().encode(text));
  const out = bytes.map((b) => b.toString(2).padStart(8, '0')).join(separator);
  return { text: out };
}

// text.morse_encode
const MORSE_TABLE: Record<string, string> = {
  A: '.-',    B: '-...',  C: '-.-.', D: '-..',  E: '.',     F: '..-.',
  G: '--.',   H: '....',  I: '..',   J: '.---', K: '-.-',   L: '.-..',
  M: '--',    N: '-.',    O: '---',  P: '.--.', Q: '--.-',  R: '.-.',
  S: '...',   T: '-',     U: '..-',  V: '...-', W: '.--',   X: '-..-',
  Y: '-.--',  Z: '--..',
  '0': '-----', '1': '.----', '2': '..---', '3': '...--', '4': '....-',
  '5': '.....', '6': '-....', '7': '--...', '8': '---..', '9': '----.',
  '.': '.-.-.-', ',': '--..--', '?': '..--..', "'": '.----.', '!': '-.-.--',
  '/': '-..-.', '(': '-.--.', ')': '-.--.-', '&': '.-...', ':': '---...',
  ';': '-.-.-.', '=': '-...-', '+': '.-.-.', '-': '-....-', '_': '..--.-',
  '"': '.-..-.', '$': '...-..-', '@': '.--.-.',
};

function morseEncode(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const out = text
    .toUpperCase()
    .split('')
    .map((ch) => {
      if (ch === ' ') return '/';
      return MORSE_TABLE[ch] ?? '';
    })
    .filter(Boolean)
    .join(' ');
  return { text: out };
}

// text.lorem_ipsum
const LOREM_WORDS = (
  'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute irure in reprehenderit voluptate velit esse cillum eu fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt culpa qui officia deserunt mollit anim id est laborum'
).split(' ');

function loremIpsum(inputs: RunInputs): RunOutputs {
  const count = Math.max(1, Math.floor(asNumber(inputs.count, 3)));
  const type = asString(inputs.type, 'paragraphs');
  if (count > 1000) throw new ValidationError('count must be <= 1000');
  const wordsPerSentence = 12;
  const sentencesPerParagraph = 5;
  switch (type) {
    case 'words': {
      const out = Array.from({ length: count }, (_, i) => LOREM_WORDS[i % LOREM_WORDS.length]!).join(' ');
      return { text: out };
    }
    case 'sentences': {
      const out = Array.from({ length: count }, (_, i) => {
        const words = Array.from({ length: wordsPerSentence }, (_, j) => LOREM_WORDS[(i * wordsPerSentence + j) % LOREM_WORDS.length]!);
        words[0] = capitalize(words[0]!);
        return words.join(' ') + '.';
      }).join(' ');
      return { text: out };
    }
    case 'paragraphs':
    default: {
      const out = Array.from({ length: count }, (_, p) => {
        return Array.from({ length: sentencesPerParagraph }, (_, s) => {
          const idx = p * sentencesPerParagraph + s;
          const words = Array.from({ length: wordsPerSentence }, (_, j) => LOREM_WORDS[(idx * wordsPerSentence + j) % LOREM_WORDS.length]!);
          words[0] = capitalize(words[0]!);
          return words.join(' ') + '.';
        }).join(' ');
      }).join('\n\n');
      return { text: out };
    }
  }
}

// text.text_to_slug
function textToSlug(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const separator = asString(inputs.separator, '-');
  const out = text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, separator)
    .replace(new RegExp(`${escapeRegex(separator)}+`, 'g'), separator);
  return { slug: out };
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// text.random_word_generator — small built-in word bank
const RANDOM_WORDS = (
  'apple banana cherry desk elephant forest galaxy harbor island jungle ' +
  'kingdom lantern mountain notebook ocean piano quantum river silver tunnel ' +
  'umbrella volcano whisper xylophone yellow zebra amber bronze cedar diamond'
).split(' ');

function randomWordGenerator(inputs: RunInputs): RunOutputs {
  const count = Math.max(1, Math.min(500, Math.floor(asNumber(inputs.count, 5))));
  const words = Array.from({ length: count }, () => RANDOM_WORDS[Math.floor(Math.random() * RANDOM_WORDS.length)]!);
  return { words, text: words.join(' ') };
}

// text.bionic_reading
function bionicReading(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  // Walk the entire string in alternating word/non-word chunks. Word
  // chunks get the first ~40% wrapped in <b>; every chunk (word AND
  // non-word) is passed through escapeHtml so a `&`, `<`, `>`, `"`, or
  // `'` outside a word match doesn't slip through unescaped. Prior to
  // 2026-05-30 only word chunks were escaped; raw `<script>` payloads
  // would survive the bionic transform unmangled. The downstream
  // BionicReadingPage also DOMPurify-allowlists `<b>` only — defense in
  // depth — but escaping at the runner is the canonical fix so other
  // consumers (e.g. server-side renderers, future API surfaces) inherit
  // the safety without each needing their own sanitizer.
  // Split on Unicode letter runs (\p{L}) rather than just Latin, so Cyrillic,
  // Greek, Devanagari, etc. get the bionic bolding too — and so the old ASCII
  // range (which wrongly swept in × ÷ at U+00D7/U+00F7) no longer bolds symbols.
  const html = text.replace(/\p{L}+|\P{L}+/gu, (chunk) => {
    if (!/\p{L}/u.test(chunk)) return escapeHtml(chunk);
    const cut = Math.max(1, Math.min(chunk.length - 1, Math.ceil(chunk.length * 0.4)));
    return `<b>${escapeHtml(chunk.slice(0, cut))}</b>${escapeHtml(chunk.slice(cut))}`;
  });
  return { html };
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

// text.text_to_handwriting — implemented below near dispatch map (canvas-based).

// text.comma_separator
function commaSeparator(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const separator = asString(inputs.separator, ', ');
  const items = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return { text: items.join(separator), count: items.length };
}

// text.string_length
function stringLength(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  return {
    counts: {
      characters: text.length,
      characters_no_spaces: text.replace(/\s/g, '').length,
      bytes_utf8: new TextEncoder().encode(text).length,
      bytes_utf16: text.length * 2,
    },
  };
}

// text.tab_to_space
function tabToSpace(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const mode = asString(inputs.mode, 'tab_to_space');
  const width = Math.max(1, Math.min(16, Math.floor(asNumber(inputs.width, 4))));
  const spaces = ' '.repeat(width);
  const out = mode === 'space_to_tab' ? text.replace(new RegExp(spaces, 'g'), '\t') : text.replace(/\t/g, spaces);
  return { text: out };
}

// text.word_frequency_counter
function wordFrequencyCounter(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const caseSensitive = asBool(inputs.case_sensitive, false);
  const tokens = text
    .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const freq = new Map<string, number>();
  for (const t of tokens) {
    const k = caseSensitive ? t : t.toLocaleLowerCase();
    freq.set(k, (freq.get(k) ?? 0) + 1);
  }
  const sorted = Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([word, count]) => ({ word, count }));
  return { frequencies: sorted, total_words: tokens.length, unique_words: sorted.length };
}

// text.punctuation_remover
function punctuationRemover(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  // Strip Unicode punctuation (Pp + Pd + Pe + Pf + Pi + Po + Ps).
  const out = text.replace(/[\p{P}]+/gu, '');
  return { text: out };
}

// text.accent_remover
function accentRemover(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const out = text.normalize('NFKD').replace(/[̀-ͯ]/g, '');
  return { text: out };
}

// text.number_to_words_english
const ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const TEENS = ['ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const SCALES = ['', 'thousand', 'million', 'billion', 'trillion', 'quadrillion'];

function numberToWords(inputs: RunInputs): RunOutputs {
  const raw = inputs.number;
  let n: number;
  if (typeof raw === 'number') n = raw;
  else if (typeof raw === 'string' && raw.trim() !== '') n = Number(raw);
  else throw new ValidationError("'number' must be a finite number");
  if (!Number.isFinite(n)) throw new ValidationError("'number' must be a finite number");
  if (!Number.isInteger(n)) throw new ValidationError("'number' must be an integer (no decimal support in MVP)");
  if (Math.abs(n) > 1e15) throw new ValidationError("'number' out of supported range (±1e15)");
  if (n === 0) return { text: 'zero' };
  const negative = n < 0;
  const abs = Math.abs(n);
  const words = convertIntegerToWords(abs);
  return { text: (negative ? 'negative ' : '') + words };
}

function convertIntegerToWords(n: number): string {
  if (n === 0) return '';
  const parts: string[] = [];
  let scaleIdx = 0;
  while (n > 0) {
    const chunk = n % 1000;
    if (chunk !== 0) {
      const chunkWords = convertChunkToWords(chunk);
      parts.unshift(SCALES[scaleIdx] ? `${chunkWords} ${SCALES[scaleIdx]}` : chunkWords);
    }
    n = Math.floor(n / 1000);
    scaleIdx++;
  }
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

function convertChunkToWords(n: number): string {
  const out: string[] = [];
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  if (hundreds > 0) out.push(`${ONES[hundreds]} hundred`);
  if (rest > 0) {
    if (rest < 10) out.push(ONES[rest]!);
    else if (rest < 20) out.push(TEENS[rest - 10]!);
    else {
      const t = Math.floor(rest / 10);
      const o = rest % 10;
      out.push(o === 0 ? TENS[t]! : `${TENS[t]}-${ONES[o]}`);
    }
  }
  return out.join(' ');
}

// text.word_to_number
const WORD_TO_NUM: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  hundred: 100, thousand: 1_000, million: 1_000_000, billion: 1_000_000_000, trillion: 1_000_000_000_000,
};

function wordToNumber(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const cleaned = text.toLowerCase().replace(/-/g, ' ').replace(/[,]/g, '').trim();
  if (cleaned === '') throw new ValidationError("'text' must not be empty");
  const negative = /^(negative|minus)\s+/.test(cleaned);
  const tokens = cleaned.replace(/^(negative|minus)\s+/, '').split(/\s+/).filter((t) => t !== 'and');
  let total = 0;
  let current = 0;
  for (const tok of tokens) {
    const v = WORD_TO_NUM[tok];
    if (v === undefined) throw new ValidationError(`Unknown number word '${tok}'`);
    if (v === 100) current = (current === 0 ? 1 : current) * 100;
    else if (v >= 1000) {
      total += (current === 0 ? 1 : current) * v;
      current = 0;
    } else current += v;
  }
  total += current;
  return { number: negative ? -total : total };
}

// ────────────────────────────────────────────────────────────────────────
// Tool dispatch map.
// ────────────────────────────────────────────────────────────────────────

// ────────────────────────────────────────────────────────────────────────
// text_to_handwriting — render text in a cursive web-safe font on canvas.
// Outputs a PNG data URL. Pure-JS — no server, no font upload.
// ────────────────────────────────────────────────────────────────────────
function textToHandwriting(inputs: { text?: unknown; font?: unknown; size?: unknown; ink?: unknown; paper?: unknown; line_height?: unknown; jitter?: unknown }): { png_data_url: string; output: string; width: number; height: number } {
  const text = typeof inputs.text === 'string' ? inputs.text : '';
  if (!text) throw new Error(`Input 'text' is required.`);
  const font = typeof inputs.font === 'string' ? inputs.font : 'Caveat';
  // Clamp every numeric knob: the page's <Input min/max> only styles native
  // spinners — typed values pass through unclamped, and an unbounded size
  // (e.g. 5000) or huge text blows canvas.height past browser limits
  // (~32k px) → blank image or a tab-freezing allocation.
  const size = Math.max(12, Math.min(96, typeof inputs.size === 'number' ? inputs.size : 32));
  const ink = typeof inputs.ink === 'string' ? inputs.ink : '#1e3a8a';
  const paper = typeof inputs.paper === 'string' ? inputs.paper : '#fefce8';
  const lineHeightFactor = Math.max(1, Math.min(3, typeof inputs.line_height === 'number' ? inputs.line_height : 1.6));
  const jitter = Math.max(0, Math.min(10, typeof inputs.jitter === 'number' ? inputs.jitter : 1.5));
  if (typeof document === 'undefined') throw new Error(`text_to_handwriting requires a browser.`);
  // Build canvas. Pick a width that suits typical browser inserts.
  const canvas = document.createElement('canvas');
  const padding = 40;
  const targetWidth = 800;
  canvas.width = targetWidth;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');
  // Use the user's chosen font + system handwriting fallbacks.
  const fontStack = `"${font}", "Caveat", "Homemade Apple", "Dancing Script", "Brush Script MT", cursive`;
  ctx.font = `${size}px ${fontStack}`;
  ctx.fillStyle = paper;
  // Wrap text by measuring word widths.
  const words = text.replace(/\r\n/g, '\n').split(/(\n)/);
  const maxLineWidth = targetWidth - padding * 2;
  const lines: string[] = [];
  let current = '';
  for (const seg of words) {
    if (seg === '\n') { lines.push(current); current = ''; continue; }
    for (const word of seg.split(/\s+/).filter(Boolean)) {
      const test = current ? `${current} ${word}` : word;
      if (ctx.measureText(test).width > maxLineWidth) {
        if (current) lines.push(current);
        current = word;
      } else {
        current = test;
      }
    }
  }
  if (current) lines.push(current);
  const lineHeight = size * lineHeightFactor;
  // Hard height ceiling: browsers cap canvas dimensions (~32k px) and a huge
  // paste allocates hundreds of MB before failing — reject with a clean
  // validation error instead of a blank image / frozen tab.
  const MAX_CANVAS_H = 16_000;
  const neededH = padding * 2 + lines.length * lineHeight;
  if (neededH > MAX_CANVAS_H) {
    const maxLines = Math.floor((MAX_CANVAS_H - padding * 2) / lineHeight);
    throw new ValidationError(
      `Text is too long for one image (${lines.length} lines at this size; max ${maxLines}). Shorten the text or reduce the font size.`,
    );
  }
  canvas.height = neededH;
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // Draw faint horizontal guidelines (notebook-paper effect).
  ctx.strokeStyle = 'rgba(0,0,0,0.05)';
  ctx.lineWidth = 1;
  for (let i = 0; i < lines.length; i++) {
    const y = padding + (i + 1) * lineHeight - lineHeight * 0.2;
    ctx.beginPath();
    ctx.moveTo(padding, y);
    ctx.lineTo(canvas.width - padding, y);
    ctx.stroke();
  }
  // Re-apply font (canvas resets on size change).
  ctx.font = `${size}px ${fontStack}`;
  ctx.fillStyle = ink;
  // Draw lines with a subtle per-char jitter for the hand-written feel.
  for (let i = 0; i < lines.length; i++) {
    const baseY = padding + (i + 1) * lineHeight - lineHeight * 0.3;
    let x = padding;
    for (const ch of lines[i]!) {
      const dy = (Math.random() - 0.5) * jitter;
      const dx = (Math.random() - 0.5) * jitter * 0.5;
      ctx.fillText(ch, x + dx, baseY + dy);
      x += ctx.measureText(ch).width;
    }
  }
  const dataUrl = canvas.toDataURL('image/png');
  return { png_data_url: dataUrl, output: dataUrl, width: canvas.width, height: canvas.height };
}

type ToolHandler = (inputs: RunInputs) => RunOutputs | Promise<RunOutputs>;

const HANDLERS: Record<string, ToolHandler> = {
  'text.case_converter': caseConverter,
  'text.word_counter': wordCounter,
  'text.character_counter': characterCounter,
  'text.text_reverser': textReverser,
  'text.text_repeater': textRepeater,
  'text.text_splitter': textSplitter,
  'text.whitespace_remover': whitespaceRemover,
  'text.remove_empty_lines': removeEmptyLines,
  'text.dedupe_lines': dedupeLines,
  'text.sort_lines': sortLines,
  'text.reverse_lines': reverseLines,
  'text.add_line_numbers': addLineNumbers,
  'text.prefix_suffix_lines': prefixSuffixLines,
  'text.find_replace': findReplace,
  'text.text_diff': textDiff,
  'text.markdown_to_html': markdownToHtml,
  'text.html_to_markdown': htmlToMarkdown,
  'text.ascii_art_generator': asciiArt,
  'text.text_to_binary': textToBinary,
  'text.morse_encode': morseEncode,
  'text.lorem_ipsum': loremIpsum,
  'text.text_to_slug': textToSlug,
  'text.random_word_generator': randomWordGenerator,
  'text.bionic_reading': bionicReading,
  'text.text_to_handwriting': textToHandwriting,
  'text.comma_separator': commaSeparator,
  'text.string_length': stringLength,
  'text.tab_to_space': tabToSpace,
  'text.word_frequency_counter': wordFrequencyCounter,
  'text.punctuation_remover': punctuationRemover,
  'text.accent_remover': accentRemover,
  'text.number_to_words_english': numberToWords,
  'text.word_to_number': wordToNumber,
};

/** Inventory `tool_id`s this runner is responsible for. Used by tests
 *  + the registry to detect drift against TOOLS_INVENTORY.json. */
export const TEXT_RUNNER_TOOL_IDS: readonly string[] = Object.freeze(Object.keys(HANDLERS));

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
  // Prefer crypto.randomUUID (available in modern browsers + Workers + Node 18+).
  // Fall back to a timestamp+rand string so unit tests with stripped globals
  // still get a stable run id.
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  if (g.crypto?.randomUUID) return g.crypto.randomUUID();
  return `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

const RUNNER_KEY = 'text-runner';

/**
 * Execute a text-category tool. See module header for telemetry contract.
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
      errorMessage: `text-runner does not handle tool '${toolId}'`,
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

export const textRunner: RunnerModule = {
  key: RUNNER_KEY,
  categories: Object.freeze(['text']),
  run,
};

export default textRunner;
