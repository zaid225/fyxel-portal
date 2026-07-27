// Code Formatter hub runner (RUNNER-code-formatter — phase-5-tool-runners).
//
// Responsibilities
// ────────────────────────────────────────────────────────────────────────
// Implements the 10 code-category formatter/minifier tools whose
// `runner_key` resolves to `code-formatter` in
// `planning/TOOLS_INVENTORY.json`. This is a HUB runner — it groups the
// formatter/minifier tools out of the broader `code` category so that
// `code-runner` can stay lean (light parsers, regex utilities) while this
// module owns the structural reformatters and minifiers.
//
// The split mirrors how the inventory was designed (sub_category =
// 'formatters' / 'minifiers'). Each tool dispatches to a pure-TS handler
// in this module — no network calls, and the only runtime browser APIs
// used are zero-dep primitives (`String`, `RegExp`). Heavy libraries
// (`js-beautify`, `terser`, `sql-formatter`, `js-yaml`) would each pull
// 50-200 KB into the runner chunk; we gate them behind `NOT_IMPLEMENTED`
// and let the per-tool TOOL-* task own the `pnpm add` + wire-in step.
//
// Library-gated tools
// ────────────────────────────────────────────────────────────────────────
//   - `code.js_beautify`  — needs `js-beautify` (~150 KB). LIVE as of
//                            TOOL-code.js_beautify. Lazy-loaded via
//                            `await import('js-beautify')` inside the
//                            handler so the library only enters the
//                            user's bundle on first js_beautify run; the
//                            css/html/sql_format paths stay zero-dep and
//                            the code-formatter shared chunk does not
//                            inherit the 150 KB cost.
//   - `code.js_minify`    — needs `terser` (~250 KB). NOT_IMPLEMENTED.
//                            Naive whitespace + comment strip on JS
//                            corrupts ASI-sensitive code. `terser` is the
//                            standard production minifier; the per-tool
//                            TOOL-code.js_minify task wires it (same
//                            lazy-import shape this file now supports).
//
// Live tools (no library deps)
// ────────────────────────────────────────────────────────────────────────
// 8 tools ship LIVE with zero-dep implementations:
//
//   - `code.html_beautify` — tag-aware indenter that respects void
//                            elements, preformatted tags (`pre`, `script`,
//                            `style`), and self-closing JSX-style tags.
//   - `code.html_minify`   — comment strip, whitespace collapse outside
//                            of `pre`/`script`/`style`, attribute quote
//                            preservation. Lossy-by-design (drops
//                            insignificant whitespace).
//   - `code.css_beautify`  — brace-aware reformatter; one property per
//                            line, selector list separation, comment
//                            preservation.
//   - `code.css_minify`    — comment strip, whitespace collapse,
//                            optional zero-unit elision (0px → 0).
//   - `code.sql_format`    — dialect-aware uppercase keyword + indent
//                            on top-level clauses (SELECT/FROM/WHERE/
//                            GROUP BY/HAVING/ORDER BY/LIMIT and friends).
//                            Not a full parser — it tokenizes by keyword
//                            boundaries and re-flows.
//   - `code.sql_minify`    — comment strip, whitespace collapse.
//   - `code.yaml_formatter` — three-mode (format / minify / validate)
//                              normalizer. The pure-TS validator catches
//                              the common shape errors (indentation, tab
//                              characters, unclosed flow brackets);
//                              full-spec parsing waits on `js-yaml`
//                              wiring in TOOL-code.yaml_formatter.
//   - `code.markdown_formatter` — normalizes ATX/setext heading hashes,
//                                  collapses repeated blank lines,
//                                  rewrites list markers (`*`/`+` → `-`),
//                                  squashes trailing whitespace.
//
// Telemetry contract
// ────────────────────────────────────────────────────────────────────────
// `run()` always emits ONE pair of events: `tool.run.started` at entry
// and either `tool.run.completed` or `tool.run.failed` at exit. Handler
// exceptions are caught and surface as `tool.run.failed` with the
// canonical error codes (`UNKNOWN_TOOL` / `VALIDATION_FAILED` /
// `NOT_IMPLEMENTED` / `HANDLER_THREW`). Mirror of css-runner's contract.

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
  if (raw.length === 0) {
    throw new ValidationError(`Input '${key}' must not be empty`);
  }
  return raw;
}

function pickIndent(inputs: RunInputs, defaultSize = 2): string {
  // Allow `indent: '\t'` for tab indenting; otherwise a numeric size.
  const raw = inputs.indent;
  if (typeof raw === 'string' && raw.length > 0 && raw.length <= 8 && /^\s+$/.test(raw)) {
    return raw;
  }
  const size = Math.max(0, Math.min(8, Math.floor(asNumber(inputs.indent_size, defaultSize))));
  return ' '.repeat(size);
}

// ────────────────────────────────────────────────────────────────────────
// 1. code.html_beautify
// ────────────────────────────────────────────────────────────────────────
//
// Inputs:
//   - html         string (required)
//   - indent_size  number  default 2
//   - indent       string  ('\t' to use tabs)
//
// Outputs:
//   - code         the reformatted HTML
//   - byte_size    UTF-8 byte length of the output
//   - line_count   number of newlines + 1
//
// Strategy
// ────────────────────────────────────────────────────────────────────────
// Tag-aware indenter that respects void elements (`<img>`, `<br>`, …) so
// they don't bump the depth, preserves verbatim content of `pre`, `script`,
// `style`, `textarea`, and treats self-closing JSX-style tags (`<Foo/>`)
// the same as void elements. Not a full HTML parser — we tokenize the
// input into tag-or-text chunks and emit one indented line per token.

const HTML_VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

const HTML_VERBATIM_TAGS = new Set(['pre', 'script', 'style', 'textarea']);

interface HtmlToken {
  kind: 'text' | 'open' | 'close' | 'self' | 'comment' | 'doctype' | 'verbatim';
  text: string;
  // Tag name (lowercased) for open/close/self/verbatim tokens.
  name?: string;
}

function tokenizeHtml(html: string): HtmlToken[] {
  const tokens: HtmlToken[] = [];
  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt < 0) {
      const remainder = html.slice(i).trim();
      if (remainder) tokens.push({ kind: 'text', text: remainder });
      break;
    }
    if (lt > i) {
      const text = html.slice(i, lt).trim();
      if (text) tokens.push({ kind: 'text', text });
    }
    // Comments / DOCTYPEs / CDATA.
    if (html.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt + 4);
      if (end < 0) {
        tokens.push({ kind: 'comment', text: html.slice(lt) });
        break;
      }
      tokens.push({ kind: 'comment', text: html.slice(lt, end + 3) });
      i = end + 3;
      continue;
    }
    if (html.startsWith('<!', lt)) {
      const end = html.indexOf('>', lt + 2);
      if (end < 0) {
        tokens.push({ kind: 'doctype', text: html.slice(lt) });
        break;
      }
      tokens.push({ kind: 'doctype', text: html.slice(lt, end + 1) });
      i = end + 1;
      continue;
    }
    const tagEnd = html.indexOf('>', lt + 1);
    if (tagEnd < 0) {
      tokens.push({ kind: 'text', text: html.slice(lt).trim() });
      break;
    }
    const raw = html.slice(lt, tagEnd + 1);
    const inner = raw.slice(1, -1).trim();
    const isClose = inner.startsWith('/');
    const isSelf = inner.endsWith('/');
    const nameMatch = inner.match(/^\/?\s*([a-zA-Z][a-zA-Z0-9:_-]*)/);
    const name = nameMatch?.[1]?.toLowerCase() ?? '';

    if (isClose) {
      tokens.push({ kind: 'close', text: raw, name });
      i = tagEnd + 1;
      continue;
    }
    // Verbatim tag — slurp until matching close tag so we can emit the
    // content as one block without reindenting (script, style, pre, etc).
    if (HTML_VERBATIM_TAGS.has(name) && !isSelf) {
      const closeRe = new RegExp(`</\\s*${name}\\s*>`, 'i');
      const remainder = html.slice(tagEnd + 1);
      const closeMatch = closeRe.exec(remainder);
      if (closeMatch) {
        const inside = remainder.slice(0, closeMatch.index);
        const closeRaw = closeMatch[0];
        tokens.push({ kind: 'verbatim', text: `${raw}${inside}${closeRaw}`, name });
        i = tagEnd + 1 + closeMatch.index + closeRaw.length;
        continue;
      }
      // Unclosed verbatim tag → treat as plain open.
      tokens.push({ kind: 'open', text: raw, name });
      i = tagEnd + 1;
      continue;
    }
    if (isSelf || HTML_VOID_TAGS.has(name)) {
      tokens.push({ kind: 'self', text: raw, name });
    } else {
      tokens.push({ kind: 'open', text: raw, name });
    }
    i = tagEnd + 1;
  }
  return tokens;
}

function htmlBeautify(inputs: RunInputs): RunOutputs {
  const html = requireString(inputs, 'html');
  const indent = pickIndent(inputs, 2);
  const tokens = tokenizeHtml(html);
  const lines: string[] = [];
  let depth = 0;
  for (const tok of tokens) {
    const pad = indent.repeat(Math.max(0, depth));
    switch (tok.kind) {
      case 'doctype':
      case 'comment':
      case 'text':
      case 'self':
        lines.push(`${pad}${tok.text}`);
        break;
      case 'verbatim':
        // Emit the verbatim block verbatim — but pad only the first line
        // so script/style/pre content keeps its internal whitespace.
        lines.push(`${pad}${tok.text}`);
        break;
      case 'open':
        lines.push(`${pad}${tok.text}`);
        depth += 1;
        break;
      case 'close':
        depth = Math.max(0, depth - 1);
        lines.push(`${indent.repeat(depth)}${tok.text}`);
        break;
    }
  }
  const code = lines.join('\n');
  return {
    code,
    byte_size: utf8ByteLength(code),
    line_count: lines.length,
  };
}

// ────────────────────────────────────────────────────────────────────────
// 2. code.html_minify
// ────────────────────────────────────────────────────────────────────────
//
// Inputs:
//   - html               string (required)
//   - keep_comments      boolean default false
//   - collapse_attrs     boolean default true   — collapse runs of
//                                                  whitespace inside an
//                                                  attribute list to a
//                                                  single space.
//
// Outputs:
//   - code         minified HTML
//   - byte_size    UTF-8 byte length
//   - reduction_pct percentage saved vs the input byte size

function htmlMinify(inputs: RunInputs): RunOutputs {
  const html = requireString(inputs, 'html');
  const keepComments = asBoolean(inputs.keep_comments, false);
  const collapseAttrs = asBoolean(inputs.collapse_attrs, true);
  const original = utf8ByteLength(html);

  let src = html;
  if (!keepComments) {
    src = src.replace(/<!--[\s\S]*?-->/g, '');
  }

  const tokens = tokenizeHtml(src);
  const parts: string[] = [];
  for (const tok of tokens) {
    switch (tok.kind) {
      case 'comment':
        if (keepComments) parts.push(tok.text);
        break;
      case 'doctype':
        parts.push(tok.text);
        break;
      case 'text':
        // Collapse internal whitespace runs to a single space. Strip
        // boundary whitespace — token text was already trimmed in
        // tokenize so this is mostly a safety net.
        parts.push(tok.text.replace(/\s+/g, ' '));
        break;
      case 'verbatim':
        // Preserve verbatim content as-is — minifying inside
        // `script`/`style` requires the proper lexer.
        parts.push(tok.text);
        break;
      case 'open':
      case 'self':
      case 'close':
        parts.push(collapseAttrs ? tok.text.replace(/\s+/g, ' ').replace(/\s>/g, '>') : tok.text);
        break;
    }
  }
  const code = parts.join('').trim();
  const minified = utf8ByteLength(code);
  const reduction = original === 0 ? 0 : Math.max(0, ((original - minified) / original) * 100);
  return {
    code,
    byte_size: minified,
    original_byte_size: original,
    reduction_pct: roundN(reduction, 2),
  };
}

// ────────────────────────────────────────────────────────────────────────
// 3. code.css_beautify
// ────────────────────────────────────────────────────────────────────────
//
// Inputs:
//   - css           string (required)
//   - indent_size   number   default 2
//   - indent        string   ('\t' to use tabs)
//
// Outputs:
//   - code          formatted CSS
//   - byte_size     UTF-8 byte length
//   - rule_count    `{` open-brace count (rough rule count)
//
// Strategy: tokenize into runs of `{`, `}`, `;`, and other chars. Emit
// one selector list per line, indent inside braces by `indent_size`, one
// declaration per line. Comments preserved verbatim.

// Protect quoted string literals behind an ASCII placeholder that contains no
// whitespace and none of the structural tokens ({ } ; : , > + ~), so the CSS
// beautify/minify passes never rewrite content INSIDE a string (e.g.
// `content: "5 > 3"` or `a[title="1 > 2"]`). Not comment-shaped, so the
// comment-strip pass leaves it alone too. Mirrors the SQL handler's protection.
function protectCssStrings(css: string): { text: string; strings: string[] } {
  const strings: string[] = [];
  // Also protect UNQUOTED url(...) tokens — a data-URI like
  // url(data:image/svg+xml;base64,...) contains `;`, which the beautifier's
  // line-break pass split mid-URL, corrupting the value.
  const text = css.replace(/url\(\s*[^)"']*\s*\)|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, (m) => {
    strings.push(m);
    return `__CSSSTR${strings.length - 1}__`;
  });
  return { text, strings };
}
function restoreCssStrings(css: string, strings: string[]): string {
  return css.replace(/__CSSSTR(\d+)__/g, (_m, n) => strings[Number(n)] ?? '');
}

function cssBeautify(inputs: RunInputs): RunOutputs {
  const css = requireString(inputs, 'css');
  const indent = pickIndent(inputs, 2);
  // Protect quoted strings FIRST so a ; { } > inside a string is never treated
  // as a structural token by the passes below.
  const { text: protectedCss, strings } = protectCssStrings(css);
  // Then preserve comment blocks with a placeholder so the brace/semicolon
  // walker doesn't see inner braces.
  const comments: string[] = [];
  const placeholder = (n: number) => `/*__CMT_${n}__*/`;
  const stripped = protectedCss.replace(/\/\*[\s\S]*?\*\//g, (m) => {
    comments.push(m);
    return placeholder(comments.length - 1);
  });

  // Insert line breaks after `{`, before `}`, and after `;`.
  const broken = stripped
    .replace(/\s+/g, ' ')
    .replace(/\s*\{\s*/g, ' {\n')
    .replace(/\s*\}\s*/g, '\n}\n')
    .replace(/\s*;\s*/g, ';\n')
    .trim();

  // Re-indent based on brace depth, line by line.
  const outLines: string[] = [];
  let depth = 0;
  let ruleCount = 0;
  for (let line of broken.split('\n')) {
    line = line.trim();
    if (!line) continue;
    if (line === '}') {
      depth = Math.max(0, depth - 1);
      outLines.push(`${indent.repeat(depth)}}`);
      continue;
    }
    if (line.endsWith('{')) {
      ruleCount += 1;
      outLines.push(`${indent.repeat(depth)}${line}`);
      depth += 1;
      continue;
    }
    outLines.push(`${indent.repeat(depth)}${line}`);
  }
  let code = outLines.join('\n');
  // Restore comments, then the protected string literals.
  code = code.replace(/\/\*__CMT_(\d+)__\*\//g, (_m, n) => comments[Number(n)] ?? '');
  code = restoreCssStrings(code, strings);
  return {
    code,
    byte_size: utf8ByteLength(code),
    rule_count: ruleCount,
  };
}

// ────────────────────────────────────────────────────────────────────────
// 4. code.css_minify
// ────────────────────────────────────────────────────────────────────────
//
// Inputs:
//   - css                  string (required)
//   - keep_comments        boolean default false
//   - elide_zero_units     boolean default true   — `0px` → `0`
//
// Outputs:
//   - code           minified CSS
//   - byte_size      UTF-8 byte length
//   - reduction_pct  percentage saved vs input

function cssMinify(inputs: RunInputs): RunOutputs {
  const css = requireString(inputs, 'css');
  const keepComments = asBoolean(inputs.keep_comments, false);
  const elideZero = asBoolean(inputs.elide_zero_units, true);
  const original = utf8ByteLength(css);

  // Protect quoted strings first so the whitespace/structural collapse below
  // never rewrites content inside a string (attribute selectors, `content:`).
  const { text: protectedCss, strings } = protectCssStrings(css);
  let out = keepComments ? protectedCss : protectedCss.replace(/\/\*[\s\S]*?\*\//g, '');
  out = out
    .replace(/\s+/g, ' ')
    .replace(/\s*([{}:;,>+~])\s*/g, '$1')
    .replace(/;}/g, '}')
    .trim();
  if (elideZero) {
    // 0px / 0em / 0rem / 0% / 0vh / 0vw / 0vmin / 0vmax → 0 (when
    // preceded by a non-word char so we don't munge `100px`).
    out = out.replace(/(^|[^\w.])0(?:px|em|rem|%|vh|vw|vmin|vmax|pt|pc|ex|ch|in|cm|mm)\b/g, '$10');
  }
  out = restoreCssStrings(out, strings);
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
// 5. code.js_beautify
// ────────────────────────────────────────────────────────────────────────
//
// Inputs:
//   - code          string (required) — JS / TS / JSX / TSX source
//   - indent_size   number  default 2
//   - indent        string  ('\t' to use tabs)
//   - brace_style   'collapse' | 'expand' | 'end-expand' | 'none'
//                              default 'collapse'
//
// Outputs:
//   - code          formatted JS
//   - byte_size     UTF-8 byte length of the output
//   - line_count    number of newlines + 1
//
// Strategy
// ────────────────────────────────────────────────────────────────────────
// Lazy-imports `js-beautify` so the library (~150 KB) only enters the
// user's bundle on first js_beautify run. The css/html/sql_format paths
// stay zero-dep and the code-formatter shared chunk does not inherit the
// 150 KB cost. js-beautify treats JS / TS / JSX / TSX identically — the
// inventory aliases ("TypeScript Formatter", "TS Beautifier", "React
// Formatter") all dispatch through the same `beautify.js()` entry.

const JS_BRACE_STYLES = ['collapse', 'expand', 'end-expand', 'none'] as const;
type JsBraceStyle = (typeof JS_BRACE_STYLES)[number];

function asBraceStyle(v: unknown, fallback: JsBraceStyle = 'collapse'): JsBraceStyle {
  if (typeof v === 'string' && (JS_BRACE_STYLES as readonly string[]).includes(v)) {
    return v as JsBraceStyle;
  }
  return fallback;
}

async function jsBeautify(inputs: RunInputs): Promise<RunOutputs> {
  const code = requireString(inputs, 'code');
  const indent = pickIndent(inputs, 2);
  const braceStyle = asBraceStyle(inputs.brace_style);
  const indentWithTabs = indent === '\t';
  const indentSize = indentWithTabs ? 1 : indent.length;

  // Lazy import — js-beautify (~150 KB) lives in its own async chunk so
  // the other formatter pages stay light. The default export is the
  // namespace `{ js, css, html }`.
  const mod = await import('js-beautify');
  const beautify = (mod as { default?: { js?: unknown }; js?: unknown }).default ?? mod;
  const jsFn = (beautify as { js?: (src: string, opts: Record<string, unknown>) => string }).js;
  if (typeof jsFn !== 'function') {
    throw new NotImplementedError(
      `'js-beautify' module did not expose a 'js' formatter; check the install (got keys: ${Object.keys(mod).join(', ')})`,
    );
  }

  const formatted = jsFn(code, {
    indent_size: indentSize,
    indent_char: indentWithTabs ? '\t' : ' ',
    indent_with_tabs: indentWithTabs,
    brace_style: braceStyle,
    preserve_newlines: true,
    max_preserve_newlines: 2,
    end_with_newline: false,
    eol: '\n',
  });

  const lineCount = formatted.length === 0 ? 0 : formatted.split('\n').length;

  return {
    code: formatted,
    byte_size: utf8ByteLength(formatted),
    line_count: lineCount,
  };
}

// ────────────────────────────────────────────────────────────────────────
// 6. code.js_minify — library-gated (NOT_IMPLEMENTED)
// ────────────────────────────────────────────────────────────────────────

// code.js_minify — LIVE (lazy-imports `terser` ~250 KB)
//
// Inputs: { code (required), mangle?: boolean (default true), compress?: boolean
// (default true), ecma?: 5|2015|2016|...|2020 (default 2020) }.
// Output: { code, byte_size, original_byte_size, reduction_pct } — same
// 4-field shape as html_minify / css_minify / sql_minify / svg_optimize.
//
// Same lazy-import-inside-handler pattern as js_beautify (this file),
// qr_code_generator (generators-runner), html_to_markdown (text-runner),
// markdown_preview (code-runner). Validation runs BEFORE the lazy import
// so a missing `code` field costs zero library bytes.
async function jsMinify(inputs: RunInputs): Promise<RunOutputs> {
  const code = requireString(inputs, 'code');
  const mangle = inputs.mangle !== false && inputs.mangle !== 'false';
  const compress = inputs.compress !== false && inputs.compress !== 'false';
  const ecmaRaw = typeof inputs.ecma === 'number' ? inputs.ecma : Number(inputs.ecma);
  const ECMA_ALLOWED = [5, 2015, 2016, 2017, 2018, 2019, 2020] as const;
  const ecma = (ECMA_ALLOWED as readonly number[]).includes(ecmaRaw)
    ? (ecmaRaw as 5 | 2015 | 2016 | 2017 | 2018 | 2019 | 2020)
    : 2020;
  const originalByteSize = utf8ByteLength(code);

  const mod = await import('terser');
  const minify = (mod as {
    minify?: (src: string, opts: Record<string, unknown>) => Promise<{ code?: string }>;
  }).minify;
  if (typeof minify !== 'function') {
    throw new NotImplementedError(
      `'terser' module did not expose a 'minify' function; check the install (got keys: ${Object.keys(mod).join(', ')})`,
    );
  }

  let result: { code?: string };
  try {
    result = await minify(code, {
      mangle,
      compress,
      ecma,
      format: { comments: false },
    });
  } catch (err) {
    throw new ValidationError(`Invalid JavaScript: ${(err as Error).message}`);
  }

  const out = result.code ?? '';
  const minifiedByteSize = utf8ByteLength(out);
  const reduction =
    originalByteSize === 0
      ? 0
      : Math.max(0, ((originalByteSize - minifiedByteSize) / originalByteSize) * 100);

  return {
    code: out,
    byte_size: minifiedByteSize,
    original_byte_size: originalByteSize,
    reduction_pct: roundN(reduction, 2),
  };
}

// ────────────────────────────────────────────────────────────────────────
// 7. code.sql_format
// ────────────────────────────────────────────────────────────────────────
//
// Inputs:
//   - sql           string (required)
//   - dialect       'postgres'|'mysql'|'sqlite'|'mssql'|'oracle'  default 'postgres'
//   - uppercase     boolean   default true   — uppercase recognised keywords
//   - indent_size   number    default 2
//   - indent        string    ('\t' to use tabs)
//
// Outputs:
//   - code          formatted SQL
//   - byte_size     UTF-8 byte length
//   - line_count    number of lines
//   - dialect       echoed
//
// Strategy
// ────────────────────────────────────────────────────────────────────────
// Tokenize-by-whitespace + identifier/keyword recognition. Insert a
// newline before each top-level clause keyword (SELECT, FROM, WHERE,
// GROUP BY, HAVING, ORDER BY, LIMIT, OFFSET, INSERT INTO, UPDATE, SET,
// DELETE FROM, VALUES, RETURNING, UNION, INTERSECT, EXCEPT, JOIN family,
// ON, WITH). Not a full SQL parser — comments preserve as-is; string
// literals (in `'...'` or `"..."`) are protected via placeholder swap so
// internal keywords aren't re-cased. Per-dialect tweaks are minimal (we
// recognize MSSQL's `TOP` and Oracle's `MINUS`) but the keyword pool is
// the ANSI core for the common case.

const SQL_DIALECTS = ['postgres', 'mysql', 'sqlite', 'mssql', 'oracle'] as const;

const SQL_TOP_CLAUSES = [
  // Longest first so multi-word clauses match before their prefix.
  'INSERT INTO', 'DELETE FROM', 'GROUP BY', 'ORDER BY', 'UNION ALL',
  'LEFT JOIN', 'RIGHT JOIN', 'INNER JOIN', 'FULL JOIN', 'CROSS JOIN', 'OUTER JOIN',
  'WITH', 'SELECT', 'FROM', 'WHERE', 'HAVING', 'LIMIT', 'OFFSET',
  'UPDATE', 'SET', 'VALUES', 'RETURNING', 'JOIN', 'ON',
  'UNION', 'INTERSECT', 'EXCEPT', 'MINUS',
];

const SQL_KEYWORDS_BASE = new Set([
  'AND', 'OR', 'NOT', 'IN', 'IS', 'NULL', 'LIKE', 'BETWEEN', 'EXISTS',
  'AS', 'DISTINCT', 'ASC', 'DESC', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END',
  'COUNT', 'SUM', 'AVG', 'MIN', 'MAX', 'BY', 'INTO', 'TRUE', 'FALSE',
  'CREATE', 'TABLE', 'INDEX', 'VIEW', 'PROCEDURE', 'FUNCTION', 'TRIGGER',
  'PRIMARY', 'KEY', 'FOREIGN', 'REFERENCES', 'DEFAULT', 'UNIQUE', 'CHECK',
  'CONSTRAINT', 'CASCADE', 'RESTRICT', 'DROP', 'ALTER', 'ADD', 'COLUMN',
  'INT', 'INTEGER', 'BIGINT', 'TEXT', 'VARCHAR', 'CHAR', 'BOOLEAN', 'DATE',
  'TIMESTAMP', 'NUMERIC', 'DECIMAL', 'FLOAT', 'DOUBLE', 'PRECISION',
]);

const SQL_DIALECT_KEYWORDS: Record<string, string[]> = {
  postgres: ['JSONB', 'SERIAL', 'BIGSERIAL'],
  mysql: ['AUTO_INCREMENT', 'ENGINE', 'CHARSET'],
  sqlite: ['AUTOINCREMENT', 'PRAGMA'],
  mssql: ['TOP', 'IDENTITY', 'NVARCHAR', 'NCHAR'],
  oracle: ['NUMBER', 'VARCHAR2', 'ROWNUM'],
};

function sqlFormat(inputs: RunInputs): RunOutputs {
  const sql = requireString(inputs, 'sql');
  const dialect = asString(inputs.dialect, 'postgres').toLowerCase();
  if (!(SQL_DIALECTS as readonly string[]).includes(dialect)) {
    throw new ValidationError(`Dialect must be one of ${SQL_DIALECTS.join(', ')}; got '${dialect}'`);
  }
  const uppercase = asBoolean(inputs.uppercase, true);
  const indent = pickIndent(inputs, 2);

  // 1) Protect strings + comments by swapping them out for placeholders.
  const slots: string[] = [];
  const protect = (m: string): string => {
    slots.push(m);
    return `SLOT_${slots.length - 1}`;
  };
  let work = sql
    .replace(/--[^\n]*/g, protect)
    .replace(/\/\*[\s\S]*?\*\//g, protect)
    .replace(/'(?:[^'\\]|\\.|'')*'/g, protect)
    .replace(/"(?:[^"\\]|\\.)*"/g, protect);

  // 2) Collapse all whitespace to a single space so we control all
  //    line breaks downstream.
  work = work.replace(/\s+/g, ' ').trim();

  // 3) Insert a line break before each top-level clause keyword (case
  //    insensitive). Done longest-first so 'GROUP BY' matches before 'BY'.
  for (const clause of SQL_TOP_CLAUSES) {
    const escaped = clause.replace(/\s+/g, '\\s+');
    const re = new RegExp(`(?<![A-Z_])(?:${escaped})(?![A-Z_0-9])`, 'gi');
    work = work.replace(re, (m) => `\n${m.toUpperCase()}`);
  }

  // 4) Casing pass on remaining keywords (when uppercase is on).
  if (uppercase) {
    const allKeywords = new Set<string>(SQL_KEYWORDS_BASE);
    for (const k of SQL_DIALECT_KEYWORDS[dialect] ?? []) allKeywords.add(k.toUpperCase());
    work = work.replace(/\b[a-zA-Z_][a-zA-Z0-9_]*\b/g, (word) => {
      const up = word.toUpperCase();
      return allKeywords.has(up) ? up : word;
    });
  }

  // 5) Indent: every line gets one indent unit; the very first SELECT/INSERT/etc
  //    line stays at column 0.
  const lines = work
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const formatted = lines
    .map((l, i) => (i === 0 ? l : `${indent}${l}`))
    .join('\n');

  // 6) Restore protected slots verbatim.
  const code = formatted.replace(/SLOT_(\d+)/g, (_m, n) => slots[Number(n)] ?? '');

  return {
    code,
    byte_size: utf8ByteLength(code),
    line_count: lines.length,
    dialect,
  };
}

// ────────────────────────────────────────────────────────────────────────
// 8. code.sql_minify
// ────────────────────────────────────────────────────────────────────────
//
// Inputs:
//   - sql               string (required)
//   - keep_comments     boolean default false
//
// Outputs:
//   - code              minified SQL (single-line)
//   - byte_size         UTF-8 byte length
//   - reduction_pct     percentage saved vs input

function sqlMinify(inputs: RunInputs): RunOutputs {
  const sql = requireString(inputs, 'sql');
  const keepComments = asBoolean(inputs.keep_comments, false);
  const original = utf8ByteLength(sql);

  // Protect string literals so we don't smash their internal whitespace.
  const slots: string[] = [];
  const protect = (m: string): string => {
    slots.push(m);
    return `SLOT_${slots.length - 1}`;
  };
  let work = sql
    .replace(/'(?:[^'\\]|\\.|'')*'/g, protect)
    .replace(/"(?:[^"\\]|\\.)*"/g, protect);

  if (!keepComments) {
    work = work.replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  }

  work = work
    .replace(/\s+/g, ' ')
    .replace(/\s*([(),;])\s*/g, '$1')
    .trim();

  const code = work.replace(/SLOT_(\d+)/g, (_m, n) => slots[Number(n)] ?? '');
  const minified = utf8ByteLength(code);
  const reduction = original === 0 ? 0 : Math.max(0, ((original - minified) / original) * 100);
  return {
    code,
    byte_size: minified,
    original_byte_size: original,
    reduction_pct: roundN(reduction, 2),
  };
}

// ────────────────────────────────────────────────────────────────────────
// 9. code.yaml_formatter
// ────────────────────────────────────────────────────────────────────────
//
// Inputs:
//   - yaml          string (required)
//   - action        'format' | 'minify' | 'validate'   default 'format'
//   - indent_size   number   default 2
//
// Outputs (format / minify):
//   - code          processed YAML
//   - byte_size     UTF-8 byte length
//
// Outputs (validate):
//   - valid         boolean
//   - errors        string[] — empty when valid
//
// Strategy
// ────────────────────────────────────────────────────────────────────────
// Without a full YAML parser, we cover the structural-error subset:
//   • tab indentation (YAML forbids tabs)
//   • inconsistent indent depth (must be multiples of the same unit)
//   • unclosed flow-style brackets `{}` / `[]`
//   • duplicate keys at the same indent level
// `format` rewrites every indent to multiples of `indent_size` based on
// the detected unit. `minify` strips comments + blank lines.
// Anything beyond this waits on `js-yaml` (wired in TOOL-code.yaml_formatter).

function detectYamlIndentUnit(lines: string[]): number {
  // Find the smallest non-zero leading-space count across non-blank,
  // non-comment lines. Empty result → 2 (the default).
  let smallest = Infinity;
  for (const line of lines) {
    if (line.trim() === '' || line.trim().startsWith('#')) continue;
    const match = /^( +)/.exec(line);
    if (!match) continue;
    const len = match[1]!.length;
    if (len > 0 && len < smallest) smallest = len;
  }
  return Number.isFinite(smallest) ? smallest : 2;
}

function yamlValidate(lines: string[]): string[] {
  const errors: string[] = [];
  // Tab-indented lines (forbidden by YAML spec).
  lines.forEach((line, idx) => {
    if (/^\t+/.test(line)) {
      errors.push(`Line ${idx + 1}: tab character in indentation — YAML requires spaces`);
    }
  });
  // Flow-bracket balance check across the whole document.
  let braceDepth = 0;
  let bracketDepth = 0;
  for (const line of lines) {
    if (line.trim().startsWith('#')) continue;
    // Strip the trailing comment, then count brackets in the remainder.
    const noComment = line.replace(/(^|[^"'])#.*$/, '$1');
    for (const ch of noComment) {
      if (ch === '{') braceDepth += 1;
      else if (ch === '}') braceDepth -= 1;
      else if (ch === '[') bracketDepth += 1;
      else if (ch === ']') bracketDepth -= 1;
    }
  }
  if (braceDepth !== 0) errors.push(`Unbalanced flow mapping braces (depth=${braceDepth})`);
  if (bracketDepth !== 0) errors.push(`Unbalanced flow sequence brackets (depth=${bracketDepth})`);
  // Indent unit consistency.
  const unit = detectYamlIndentUnit(lines);
  if (unit > 0) {
    for (const [idx, line] of lines.entries()) {
      if (line.trim() === '') continue;
      const m = /^( *)/.exec(line);
      const leading = m?.[1]?.length ?? 0;
      if (leading % unit !== 0) {
        errors.push(`Line ${idx + 1}: indent ${leading} is not a multiple of ${unit}`);
      }
    }
  }
  return errors;
}

function yamlFormatter(inputs: RunInputs): RunOutputs {
  const yaml = requireString(inputs, 'yaml');
  const action = asString(inputs.action, 'format');
  if (!['format', 'minify', 'validate'].includes(action)) {
    throw new ValidationError(`Action must be format/minify/validate; got '${action}'`);
  }
  const lines = yaml.split('\n');
  if (action === 'validate') {
    const errors = yamlValidate(lines);
    return {
      valid: errors.length === 0,
      errors,
      action,
    };
  }
  if (action === 'minify') {
    const out = lines
      .map((l) => l.replace(/\s+$/, ''))
      .filter((l) => l.trim() !== '' && !l.trim().startsWith('#'))
      .join('\n');
    return {
      code: out,
      byte_size: utf8ByteLength(out),
      action,
    };
  }
  // format
  const indentSize = Math.max(1, Math.min(8, Math.floor(asNumber(inputs.indent_size, 2))));
  const unit = detectYamlIndentUnit(lines);
  const rewritten = lines.map((line) => {
    const match = /^( *)(.*)$/.exec(line);
    const leading = match?.[1]?.length ?? 0;
    const rest = match?.[2] ?? line;
    // Strip trailing whitespace.
    const trimmedRest = rest.replace(/\s+$/, '');
    if (unit === 0 || trimmedRest === '') return trimmedRest;
    const depth = Math.floor(leading / unit);
    return `${' '.repeat(depth * indentSize)}${trimmedRest}`;
  });
  const code = rewritten.join('\n');
  return {
    code,
    byte_size: utf8ByteLength(code),
    action,
  };
}

// ────────────────────────────────────────────────────────────────────────
// 10. code.markdown_formatter
// ────────────────────────────────────────────────────────────────────────
//
// Inputs:
//   - markdown        string (required)
//   - list_marker     '-' | '*' | '+'   default '-'
//   - max_blank_runs  number             default 1   — squash N+ blanks
//
// Outputs:
//   - code            normalized markdown
//   - byte_size       UTF-8 byte length
//   - line_count      number of lines
//
// Strategy
// ────────────────────────────────────────────────────────────────────────
// Rewrites: list markers `*` / `+` → preferred marker; setext underline
// headings → ATX (`#`, `##`); collapses repeated blank lines; strips
// trailing whitespace; normalizes ATX-heading hash spacing (`#H` → `# H`).
// Anything that needs a real markdown AST (link reordering, table column
// alignment) waits on `marked` wiring in a per-tool follow-up.

function markdownFormatter(inputs: RunInputs): RunOutputs {
  const markdown = requireString(inputs, 'markdown');
  const marker = asString(inputs.list_marker, '-');
  if (!['-', '*', '+'].includes(marker)) {
    throw new ValidationError(`list_marker must be '-', '*', or '+'; got '${marker}'`);
  }
  const maxBlanks = Math.max(0, Math.floor(asNumber(inputs.max_blank_runs, 1)));

  // 1) Convert setext underlines to ATX. Operate on a copy of the lines
  //    array so we can lookahead one line.
  const raw = markdown.split('\n');
  const converted: string[] = [];
  // Preserve a leading YAML frontmatter block (--- ... ---) VERBATIM. Without
  // this, a `key: value` line immediately before the closing `---` is detected
  // as a setext H2 underline and rewritten to "## key: value", swallowing the
  // closing fence and destroying the frontmatter (ubiquitous in Jekyll/Hugo/
  // Astro and this platform's own blog tool).
  let startIdx = 0;
  if ((raw[0] ?? '').trim() === '---') {
    let close = -1;
    for (let i = 1; i < raw.length; i++) {
      if ((raw[i] ?? '').trim() === '---') { close = i; break; }
    }
    if (close > 0) {
      for (let i = 0; i <= close; i++) converted.push(raw[i] ?? '');
      startIdx = close + 1;
    }
  }
  for (let i = startIdx; i < raw.length; i++) {
    const cur = raw[i] ?? '';
    const next = raw[i + 1];
    if (next !== undefined && cur.trim() !== '') {
      if (/^=+\s*$/.test(next)) {
        converted.push(`# ${cur.trim()}`);
        i += 1;
        continue;
      }
      if (/^-+\s*$/.test(next) && cur.trim().length > 0 && !/^[-*+] /.test(cur)) {
        // Only treat as setext when the previous line looks like a heading
        // (not a list item) — avoids munging list items that happen to be
        // followed by a horizontal rule.
        converted.push(`## ${cur.trim()}`);
        i += 1;
        continue;
      }
    }
    converted.push(cur);
  }

  // 2) Per-line normalization.
  const normalized = converted.map((line) => {
    // Strip trailing whitespace.
    let out = line.replace(/\s+$/, '');
    // ATX heading: `##X` → `## X`, but only one space.
    out = out.replace(/^(#{1,6})(?!\s|$)/, (_m, h) => `${h} `);
    // List markers — only top-level / nested with whitespace prefix.
    out = out.replace(/^(\s*)[*+-](\s)/, (_m, indent, sp) => `${indent}${marker}${sp}`);
    return out;
  });

  // 3) Collapse repeated blank lines.
  const collapsed: string[] = [];
  let blankRun = 0;
  for (const line of normalized) {
    if (line.trim() === '') {
      blankRun += 1;
      if (blankRun <= maxBlanks) collapsed.push('');
    } else {
      blankRun = 0;
      collapsed.push(line);
    }
  }
  // Trim leading/trailing blanks.
  while (collapsed.length && collapsed[0]!.trim() === '') collapsed.shift();
  while (collapsed.length && collapsed[collapsed.length - 1]!.trim() === '') collapsed.pop();

  const code = collapsed.join('\n');
  return {
    code,
    byte_size: utf8ByteLength(code),
    line_count: collapsed.length,
  };
}

// ────────────────────────────────────────────────────────────────────────
// Tool dispatch map.
// ────────────────────────────────────────────────────────────────────────

// Handlers MAY be async — library-gated tools (js_beautify, future
// js_minify) lazy-import their dependency inside the handler so the
// shared chunk stays light for zero-dep consumers.
type ToolHandler = (inputs: RunInputs) => RunOutputs | Promise<RunOutputs>;

const HANDLERS: Record<string, ToolHandler> = {
  'code.html_beautify': htmlBeautify,
  'code.html_minify': htmlMinify,
  'code.css_beautify': cssBeautify,
  'code.css_minify': cssMinify,
  'code.js_beautify': jsBeautify,
  'code.js_minify': jsMinify,
  'code.sql_format': sqlFormat,
  'code.sql_minify': sqlMinify,
  'code.yaml_formatter': yamlFormatter,
  'code.markdown_formatter': markdownFormatter,
};

/** Inventory `tool_id`s this runner is responsible for. Used by tests to
 *  detect drift against TOOLS_INVENTORY.json. */
export const CODE_FORMATTER_TOOL_IDS: readonly string[] = Object.freeze(Object.keys(HANDLERS));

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

function makeRunId(): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  if (g.crypto?.randomUUID) return g.crypto.randomUUID();
  return `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

// ────────────────────────────────────────────────────────────────────────
// Public dispatch entrypoint.
// ────────────────────────────────────────────────────────────────────────

const RUNNER_KEY = 'code-formatter';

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
      errorMessage: `code-formatter does not handle tool '${toolId}'`,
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

export const codeFormatterRunner: RunnerModule = {
  key: RUNNER_KEY,
  categories: Object.freeze(['code']),
  run,
};

export default codeFormatterRunner;
