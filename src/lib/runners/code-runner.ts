// Code & Dev Tools category runner (RUNNER-code-runner — phase-5).
//
// Responsibilities
// ────────────────────────────────────────────────────────────────────────
// Implements the 20 code-category tools in `planning/TOOLS_INVENTORY.json`
// whose `runner_key` resolves to `code-runner` (i.e. the 33 code tools
// minus the 13 hub-routed overrides — code-formatter for HTML/CSS/JS/SQL
// beautify+minify+SQL+YAML+markdown formatters, and json-to-code for
// JSON→TS/Go/Python). Every tool dispatches to a pure-TS handler in this
// module — no network calls and only zero-dep runtime APIs (`RegExp`,
// `DOMParser`, `XPathEvaluator`, `Intl` etc.). The DOM-touching handlers
// (`xpath_tester`) degrade gracefully under jsdom + Node so the same
// module shape works in the Vitest harness.
//
// Library-gated tools (NOT_IMPLEMENTED on entry)
// ────────────────────────────────────────────────────────────────────────
// 4 tools genuinely need a JS library that we don't want to pull into the
// portal bundle until their per-tool UI page lands. Each NOT_IMPLEMENTED
// message names the specific library so the follow-up TOOL-* task can
// grep + `pnpm add`:
//
//   - `code.markdown_preview`   — needs `marked` + `dompurify` (rendering
//                                  unsanitized markdown to the DOM is a
//                                  XSS surface; gating on DOMPurify forces
//                                  the per-tool task to wire both libs)
//   - `code.code_to_image`      — needs `html2canvas` (~50 KB) or
//                                  `dom-to-image-more`; the runner can
//                                  format the snippet text but the bitmap
//                                  rasterizer must own the canvas/blob path
//   - `code.code_formatter`     — hub tool spanning 19 languages; needs
//                                  `prettier` + per-language parser plugins.
//                                  Mirror of code-formatter hub runner —
//                                  task `RUNNER-code-formatter` owns the
//                                  prettier wiring; this runner returns
//                                  NOT_IMPLEMENTED with the hub sentinel
//   - `code.json_to_code_hub`   — hub tool spanning 13 languages; needs
//                                  `quicktype-core` (~250 KB) for accurate
//                                  schema inference. `RUNNER-json-to-code`
//                                  owns the integration
//
// Live tools (no library deps)
// ────────────────────────────────────────────────────────────────────────
// 16 tools ship LIVE: lookup-table references (http_status_reference,
// http_method_reference), regex utilities (regex_tester, regex_to_english),
// shell/config converters (curl_converter, docker_run_to_compose,
// chmod_calculator, cron_generator, gitignore_generator), light parsers
// (code_diff, html_to_jsx, jsx_to_html, css_to_tailwind, json_to_zod,
// html_validate, xpath_tester). Every handler is pure-TS and side-effect
// free aside from `xpath_tester` which uses the host DOMParser when present.
//
// Why all 20 in one file
// ────────────────────────────────────────────────────────────────────────
// Same rationale as text-runner / json_data-runner / encoding_security-runner:
// one Vite chunk per runner keeps the dispatcher's lazy-import boundary
// surface flat. Median handler is <30 LoC of pure logic; the lookup tables
// for http_*_reference + gitignore presets account for ~250 of the LoC.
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

function requireString(inputs: RunInputs, key: string): string {
  const v = inputs[key];
  if (typeof v !== 'string') {
    throw new ValidationError(`Required input '${key}' must be a string`);
  }
  return v;
}

// ────────────────────────────────────────────────────────────────────────
// Per-tool handlers.
// ────────────────────────────────────────────────────────────────────────

// code.markdown_preview — LIVE (lazy-imports `marked` + `dompurify`)
//
// Renders user-supplied Markdown to sanitized HTML safe for `dangerouslySet
// InnerHTML`. Same library pair as text-runner.markdownToHtml, but kept as
// a separate lazy-import here so the code-runner chunk stays light when only
// non-markdown tools are loaded.
//
// Output: { html: string, byte_size: number, char_count: number }.
async function markdownPreview(inputs: RunInputs): Promise<RunOutputs> {
  const markdown = requireString(inputs, 'markdown');
  const allowImages =
    inputs.allow_images === true || inputs.allow_images === 'true' || inputs.allow_images === undefined;
  const allowLinks =
    inputs.allow_links === true || inputs.allow_links === 'true' || inputs.allow_links === undefined;

  const markedMod = await import('marked');
  const dompurifyMod = await import('dompurify');

  // marked: `marked.parse(md)` is the canonical sync call in v18+. Both
  // ESM default and namespace exports are common — check both.
  const marked = (markedMod as { marked?: unknown }).marked ?? (markedMod as { default?: unknown }).default ?? markedMod;
  const parseFn = (marked as { parse?: (src: string) => string }).parse;
  if (typeof parseFn !== 'function') {
    throw new NotImplementedError(
      `'marked' module did not expose a 'parse' function; check the install (got keys: ${Object.keys(markedMod).join(', ')})`,
    );
  }
  const rawHtml = parseFn(markdown);

  // dompurify default export is the factory in browsers; in node it needs
  // a JSDOM window. Under Vite + jsdom test env we get a usable instance.
  const DOMPurify = (dompurifyMod as { default?: unknown }).default ?? dompurifyMod;
  const purifier = typeof DOMPurify === 'function' ? (DOMPurify as (w?: Window) => { sanitize: (s: string, c?: Record<string, unknown>) => string })(globalThis as unknown as Window) : (DOMPurify as { sanitize: (s: string, c?: Record<string, unknown>) => string });
  if (typeof purifier.sanitize !== 'function') {
    throw new NotImplementedError(
      `'dompurify' module did not expose a 'sanitize' method; check the install (got keys: ${Object.keys(dompurifyMod).join(', ')})`,
    );
  }

  // Allowlist tightens on the toggles. By default everything dompurify
  // ships as safe is allowed; the toggles strip <img> / <a href> only.
  const forbidTags: string[] = [];
  const forbidAttrs: string[] = [];
  if (!allowImages) forbidTags.push('img');
  if (!allowLinks) forbidAttrs.push('href');

  const html = purifier.sanitize(rawHtml, {
    FORBID_TAGS: forbidTags.length ? forbidTags : undefined,
    FORBID_ATTR: forbidAttrs.length ? forbidAttrs : undefined,
  }) as string;

  return {
    html,
    byte_size: new TextEncoder().encode(html).length,
    char_count: html.length,
  };
}

// code.code_diff — line-level LCS diff (no external lib)
function codeDiff(inputs: RunInputs): RunOutputs {
  const left = requireString(inputs, 'left');
  const right = requireString(inputs, 'right');
  const ignoreWhitespace = inputs.ignore_whitespace === true || inputs.ignore_whitespace === 'true';

  const norm = (s: string): string => (ignoreWhitespace ? s.replace(/\s+/g, ' ').trim() : s);

  const a = left.split(/\r?\n/);
  const b = right.split(/\r?\n/);
  const na = a.length;
  const nb = b.length;

  // LCS length table.
  const dp: number[][] = Array.from({ length: na + 1 }, () => new Array(nb + 1).fill(0));
  for (let i = 1; i <= na; i++) {
    for (let j = 1; j <= nb; j++) {
      if (norm(a[i - 1]!) === norm(b[j - 1]!)) {
        dp[i]![j] = dp[i - 1]![j - 1]! + 1;
      } else {
        dp[i]![j] = Math.max(dp[i - 1]![j]!, dp[i]![j - 1]!);
      }
    }
  }

  type Hunk = { type: 'equal' | 'remove' | 'add'; line: string; leftLine: number | null; rightLine: number | null };
  const hunks: Hunk[] = [];
  let i = na;
  let j = nb;
  while (i > 0 && j > 0) {
    if (norm(a[i - 1]!) === norm(b[j - 1]!)) {
      hunks.push({ type: 'equal', line: a[i - 1]!, leftLine: i, rightLine: j });
      i--;
      j--;
    } else if (dp[i - 1]![j]! >= dp[i]![j - 1]!) {
      hunks.push({ type: 'remove', line: a[i - 1]!, leftLine: i, rightLine: null });
      i--;
    } else {
      hunks.push({ type: 'add', line: b[j - 1]!, leftLine: null, rightLine: j });
      j--;
    }
  }
  while (i > 0) {
    hunks.push({ type: 'remove', line: a[i - 1]!, leftLine: i, rightLine: null });
    i--;
  }
  while (j > 0) {
    hunks.push({ type: 'add', line: b[j - 1]!, leftLine: null, rightLine: j });
    j--;
  }
  hunks.reverse();

  const adds = hunks.filter((h) => h.type === 'add').length;
  const removes = hunks.filter((h) => h.type === 'remove').length;
  return { hunks, stats: { added: adds, removed: removes, unchanged: hunks.length - adds - removes } };
}

// code.html_to_jsx
function htmlToJsx(inputs: RunInputs): RunOutputs {
  const html = requireString(inputs, 'html');
  // Attribute rewrites — JSX-canonical set covering the cases users hit.
  const ATTR_MAP: Record<string, string> = {
    class: 'className',
    for: 'htmlFor',
    tabindex: 'tabIndex',
    readonly: 'readOnly',
    maxlength: 'maxLength',
    minlength: 'minLength',
    cellpadding: 'cellPadding',
    cellspacing: 'cellSpacing',
    rowspan: 'rowSpan',
    colspan: 'colSpan',
    autocomplete: 'autoComplete',
    autofocus: 'autoFocus',
    spellcheck: 'spellCheck',
    contenteditable: 'contentEditable',
    crossorigin: 'crossOrigin',
    enctype: 'encType',
    formaction: 'formAction',
    novalidate: 'noValidate',
  };
  // Tags that must self-close in JSX.
  const VOID_TAGS = new Set([
    'area',
    'base',
    'br',
    'col',
    'embed',
    'hr',
    'img',
    'input',
    'link',
    'meta',
    'param',
    'source',
    'track',
    'wbr',
  ]);

  // Convert HTML comments first so they don't trip the tag regex.
  let jsx = html.replace(/<!--([\s\S]*?)-->/g, (_m, body) => `{/*${body}*/}`);

  // Rewrite attributes inside opening tags. Match `tag attr1="..." attr2='...'>`
  jsx = jsx.replace(/<([a-zA-Z][a-zA-Z0-9-]*)([^>]*?)(\/?)>/g, (_m, tag, attrs: string, slash) => {
    let rewritten = attrs;
    // Inline `style="prop: value; …"` → `style={{prop: 'value'}}`.
    rewritten = rewritten.replace(/\sstyle\s*=\s*"([^"]*)"/g, (_full, css: string) => {
      const obj: Record<string, string> = {};
      for (const decl of css.split(';')) {
        const [k, ...rest] = decl.split(':');
        if (!k || rest.length === 0) continue;
        const prop = k.trim().replace(/-([a-z])/g, (_d, c: string) => c.toUpperCase());
        const value = rest.join(':').trim();
        if (prop && value) obj[prop] = value;
      }
      const entries = Object.entries(obj).map(([k, v]) => `${k}: '${v}'`);
      return ` style={{${entries.join(', ')}}}`;
    });
    // Rewrite normalized HTML attribute names.
    rewritten = rewritten.replace(/\s([a-zA-Z-]+)(\s*=\s*("[^"]*"|'[^']*'|[^\s>]+))?/g, (_match, raw: string, valuePart?: string) => {
      const lower = raw.toLowerCase();
      const mapped = ATTR_MAP[lower];
      const name = mapped ?? raw;
      const value = valuePart ?? '';
      return ` ${name}${value}`;
    });
    const tagLower = tag.toLowerCase();
    const isVoid = VOID_TAGS.has(tagLower);
    const closer = slash || isVoid ? ' />' : '>';
    return `<${tag}${rewritten}${closer}`;
  });

  return { jsx };
}

// code.jsx_to_html
function jsxToHtml(inputs: RunInputs): RunOutputs {
  const jsx = requireString(inputs, 'jsx');
  const REVERSE_MAP: Record<string, string> = {
    className: 'class',
    htmlFor: 'for',
    tabIndex: 'tabindex',
    readOnly: 'readonly',
    maxLength: 'maxlength',
    minLength: 'minlength',
    cellPadding: 'cellpadding',
    cellSpacing: 'cellspacing',
    rowSpan: 'rowspan',
    colSpan: 'colspan',
    autoComplete: 'autocomplete',
    autoFocus: 'autofocus',
    spellCheck: 'spellcheck',
    contentEditable: 'contenteditable',
    crossOrigin: 'crossorigin',
    encType: 'enctype',
    formAction: 'formaction',
    noValidate: 'novalidate',
  };

  // JSX comments → HTML comments first.
  let html = jsx.replace(/\{\s*\/\*([\s\S]*?)\*\/\s*\}/g, (_m, body) => `<!--${body}-->`);

  // Rewrite attribute names back to lowercase HTML.
  html = html.replace(/<([a-zA-Z][a-zA-Z0-9-]*)([^>]*?)(\/?)>/g, (_m, tag, attrs: string, slash) => {
    let rewritten = attrs;
    rewritten = rewritten.replace(/\s([a-zA-Z]+)(\s*=\s*("[^"]*"|'[^']*'|\{[^}]*\}))?/g, (_match, raw: string, valuePart?: string) => {
      const mapped = REVERSE_MAP[raw] ?? raw.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
      const value = valuePart ?? '';
      return ` ${mapped}${value}`;
    });
    return `<${tag}${rewritten}${slash}>`;
  });

  return { html };
}

// code.css_to_tailwind — pragmatic mapping; covers the high-frequency utilities
function cssToTailwind(inputs: RunInputs): RunOutputs {
  const css = requireString(inputs, 'css');

  const PIXEL_SCALE: Record<string, string> = {
    '0': '0',
    '1px': 'px',
    '2px': '0.5',
    '4px': '1',
    '6px': '1.5',
    '8px': '2',
    '10px': '2.5',
    '12px': '3',
    '14px': '3.5',
    '16px': '4',
    '20px': '5',
    '24px': '6',
    '32px': '8',
    '40px': '10',
    '48px': '12',
    '64px': '16',
  };
  const COLOR_MAP: Record<string, string> = {
    transparent: 'transparent',
    black: 'black',
    white: 'white',
  };

  const mapDecl = (prop: string, value: string): string | null => {
    const p = prop.trim().toLowerCase();
    const v = value.trim().toLowerCase();
    if (p === 'display') {
      if (v === 'flex') return 'flex';
      if (v === 'grid') return 'grid';
      if (v === 'block') return 'block';
      if (v === 'inline-block') return 'inline-block';
      if (v === 'none') return 'hidden';
      return null;
    }
    if (p === 'flex-direction') {
      if (v === 'row') return 'flex-row';
      if (v === 'column') return 'flex-col';
      return null;
    }
    if (p === 'justify-content') {
      const m: Record<string, string> = {
        'flex-start': 'justify-start',
        'flex-end': 'justify-end',
        center: 'justify-center',
        'space-between': 'justify-between',
        'space-around': 'justify-around',
        'space-evenly': 'justify-evenly',
      };
      return m[v] ?? null;
    }
    if (p === 'align-items') {
      const m: Record<string, string> = {
        'flex-start': 'items-start',
        'flex-end': 'items-end',
        center: 'items-center',
        baseline: 'items-baseline',
        stretch: 'items-stretch',
      };
      return m[v] ?? null;
    }
    if (p === 'padding') {
      const k = PIXEL_SCALE[v];
      return k != null ? `p-${k}` : null;
    }
    if (p === 'margin') {
      const k = PIXEL_SCALE[v];
      return k != null ? `m-${k}` : null;
    }
    if (p === 'font-weight') {
      const m: Record<string, string> = {
        '400': 'font-normal',
        '500': 'font-medium',
        '600': 'font-semibold',
        '700': 'font-bold',
        normal: 'font-normal',
        bold: 'font-bold',
      };
      return m[v] ?? null;
    }
    if (p === 'text-align') {
      if (v === 'left' || v === 'center' || v === 'right' || v === 'justify') return `text-${v}`;
      return null;
    }
    if (p === 'border-radius') {
      const m: Record<string, string> = {
        '0': 'rounded-none',
        '2px': 'rounded-sm',
        '4px': 'rounded',
        '6px': 'rounded-md',
        '8px': 'rounded-lg',
        '12px': 'rounded-xl',
        '16px': 'rounded-2xl',
        '9999px': 'rounded-full',
        '50%': 'rounded-full',
      };
      return m[v] ?? null;
    }
    if (p === 'color' && COLOR_MAP[v]) return `text-${COLOR_MAP[v]}`;
    if (p === 'background-color' && COLOR_MAP[v]) return `bg-${COLOR_MAP[v]}`;
    return null;
  };

  // Strip outer braces if a full ruleset was pasted.
  const inner = css.replace(/^[\s\S]*?\{([\s\S]*)\}[\s\S]*$/, '$1').trim();
  const body = inner || css;

  const classes: string[] = [];
  const unmapped: string[] = [];
  for (const raw of body.split(';')) {
    const decl = raw.trim();
    if (!decl) continue;
    const idx = decl.indexOf(':');
    if (idx < 0) continue;
    const prop = decl.slice(0, idx);
    const value = decl.slice(idx + 1);
    const mapped = mapDecl(prop, value);
    if (mapped) classes.push(mapped);
    else unmapped.push(`${prop.trim()}: ${value.trim()}`);
  }

  return { classes: classes.join(' '), unmapped };
}

// code.json_to_zod — infer a Zod schema from a JSON sample
function jsonToZod(inputs: RunInputs): RunOutputs {
  const json = requireString(inputs, 'json');
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (err) {
    throw new ValidationError(`Invalid JSON: ${(err as Error).message}`);
  }
  const rootName = asString(inputs.root_name, 'Root');

  const indent = (n: number): string => '  '.repeat(n);
  const render = (val: unknown, depth: number): string => {
    if (val === null) return 'z.null()';
    if (typeof val === 'string') return 'z.string()';
    if (typeof val === 'number') return Number.isInteger(val) ? 'z.number().int()' : 'z.number()';
    if (typeof val === 'boolean') return 'z.boolean()';
    if (Array.isArray(val)) {
      if (val.length === 0) return 'z.array(z.unknown())';
      return `z.array(${render(val[0], depth)})`;
    }
    if (typeof val === 'object') {
      const entries = Object.entries(val as Record<string, unknown>);
      if (entries.length === 0) return 'z.object({})';
      const lines = entries.map(([k, v]) => {
        const key = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(k) ? k : JSON.stringify(k);
        return `${indent(depth + 1)}${key}: ${render(v, depth + 1)}`;
      });
      return `z.object({\n${lines.join(',\n')},\n${indent(depth)}})`;
    }
    return 'z.unknown()';
  };

  const schema = render(parsed, 0);
  const code = `import { z } from 'zod';\n\nexport const ${rootName}Schema = ${schema};\n\nexport type ${rootName} = z.infer<typeof ${rootName}Schema>;\n`;
  return { code };
}

// code.http_status_reference
const HTTP_STATUSES: Record<string, { name: string; category: string; description: string }> = {
  '100': { name: 'Continue', category: '1xx', description: 'Initial request received, continue.' },
  '101': { name: 'Switching Protocols', category: '1xx', description: 'Server switching protocols.' },
  '200': { name: 'OK', category: '2xx', description: 'Standard successful response.' },
  '201': { name: 'Created', category: '2xx', description: 'Resource created.' },
  '202': { name: 'Accepted', category: '2xx', description: 'Request accepted for processing.' },
  '204': { name: 'No Content', category: '2xx', description: 'Successful, no response body.' },
  '206': { name: 'Partial Content', category: '2xx', description: 'Range response.' },
  '301': { name: 'Moved Permanently', category: '3xx', description: 'Resource permanently moved.' },
  '302': { name: 'Found', category: '3xx', description: 'Temporary redirect.' },
  '304': { name: 'Not Modified', category: '3xx', description: 'Cache validation success.' },
  '307': { name: 'Temporary Redirect', category: '3xx', description: 'Redirect, preserve method.' },
  '308': { name: 'Permanent Redirect', category: '3xx', description: 'Permanent redirect, preserve method.' },
  '400': { name: 'Bad Request', category: '4xx', description: 'Malformed syntax.' },
  '401': { name: 'Unauthorized', category: '4xx', description: 'Authentication required.' },
  '403': { name: 'Forbidden', category: '4xx', description: 'Server refuses to authorize.' },
  '404': { name: 'Not Found', category: '4xx', description: 'Resource does not exist.' },
  '405': { name: 'Method Not Allowed', category: '4xx', description: 'HTTP method not supported.' },
  '409': { name: 'Conflict', category: '4xx', description: 'Request conflicts with server state.' },
  '410': { name: 'Gone', category: '4xx', description: 'Resource intentionally removed.' },
  '418': { name: "I'm a teapot", category: '4xx', description: 'RFC 2324 / RFC 7168 — HTCPCP joke.' },
  '422': { name: 'Unprocessable Entity', category: '4xx', description: 'Semantic validation failed.' },
  '429': { name: 'Too Many Requests', category: '4xx', description: 'Rate limited.' },
  '500': { name: 'Internal Server Error', category: '5xx', description: 'Generic server failure.' },
  '502': { name: 'Bad Gateway', category: '5xx', description: 'Upstream gateway error.' },
  '503': { name: 'Service Unavailable', category: '5xx', description: 'Server temporarily unavailable.' },
  '504': { name: 'Gateway Timeout', category: '5xx', description: 'Upstream gateway timeout.' },
};

function httpStatusReference(inputs: RunInputs): RunOutputs {
  const code = asString(inputs.code, '').trim();
  if (!code) {
    return { statuses: Object.entries(HTTP_STATUSES).map(([k, v]) => ({ code: k, ...v })) };
  }
  const entry = HTTP_STATUSES[code];
  if (!entry) {
    throw new ValidationError(`Unknown HTTP status code '${code}'`);
  }
  return { code, ...entry };
}

// code.http_method_reference
const HTTP_METHODS: Record<string, { safe: boolean; idempotent: boolean; cacheable: boolean; description: string }> = {
  GET: { safe: true, idempotent: true, cacheable: true, description: 'Retrieve a resource representation.' },
  HEAD: { safe: true, idempotent: true, cacheable: true, description: 'Same as GET but no response body.' },
  OPTIONS: { safe: true, idempotent: true, cacheable: false, description: 'Describe communication options for the target resource.' },
  TRACE: { safe: true, idempotent: true, cacheable: false, description: 'Loop-back test of the message path.' },
  POST: { safe: false, idempotent: false, cacheable: true, description: 'Submit data; create resource (cacheable only with explicit headers).' },
  PUT: { safe: false, idempotent: true, cacheable: false, description: 'Replace a resource at the target URI.' },
  DELETE: { safe: false, idempotent: true, cacheable: false, description: 'Delete the target resource.' },
  PATCH: { safe: false, idempotent: false, cacheable: false, description: 'Apply a partial modification.' },
  CONNECT: { safe: false, idempotent: false, cacheable: false, description: 'Establish a tunnel to the resource.' },
};

function httpMethodReference(inputs: RunInputs): RunOutputs {
  const method = asString(inputs.method, '').trim().toUpperCase();
  if (!method) {
    return { methods: Object.entries(HTTP_METHODS).map(([k, v]) => ({ method: k, ...v })) };
  }
  const entry = HTTP_METHODS[method];
  if (!entry) {
    throw new ValidationError(`Unknown HTTP method '${method}'`);
  }
  return { method, ...entry };
}

// code.regex_tester — return matches + groups
function regexTester(inputs: RunInputs): RunOutputs {
  const regex = requireString(inputs, 'regex');
  const flags = asString(inputs.flags, 'g');
  const text = requireString(inputs, 'text');

  let re: RegExp;
  try {
    re = new RegExp(regex, flags);
  } catch (err) {
    throw new ValidationError(`Invalid regex: ${(err as Error).message}`);
  }

  const globalFlag = re.flags.includes('g');
  const matches: { match: string; index: number; groups: (string | undefined)[]; named: Record<string, string | undefined> }[] = [];
  if (globalFlag) {
    for (const m of text.matchAll(re)) {
      matches.push({
        match: m[0],
        index: m.index ?? 0,
        groups: m.slice(1),
        named: { ...(m.groups ?? {}) },
      });
    }
  } else {
    const m = re.exec(text);
    if (m) {
      matches.push({
        match: m[0],
        index: m.index,
        groups: m.slice(1),
        named: { ...(m.groups ?? {}) },
      });
    }
  }
  return { count: matches.length, matches };
}

// code.regex_to_english — basic best-effort breakdown
function regexToEnglish(inputs: RunInputs): RunOutputs {
  const regex = requireString(inputs, 'regex');
  const parts: string[] = [];
  // First validate the regex.
  try {
    new RegExp(regex);
  } catch (err) {
    throw new ValidationError(`Invalid regex: ${(err as Error).message}`);
  }

  // Token walk.
  const TOKEN_DESC: { re: RegExp; desc: (m: RegExpExecArray) => string }[] = [
    { re: /^\^/, desc: () => 'Start of input' },
    { re: /^\$/, desc: () => 'End of input' },
    { re: /^\.\*/, desc: () => 'Any characters (zero or more)' },
    { re: /^\.\+/, desc: () => 'Any characters (one or more)' },
    { re: /^\\d/, desc: () => 'A digit (0-9)' },
    { re: /^\\D/, desc: () => 'A non-digit' },
    { re: /^\\w/, desc: () => 'A word character (letter, digit, underscore)' },
    { re: /^\\W/, desc: () => 'A non-word character' },
    { re: /^\\s/, desc: () => 'A whitespace character' },
    { re: /^\\S/, desc: () => 'A non-whitespace character' },
    { re: /^\\b/, desc: () => 'A word boundary' },
    { re: /^\[([^\]]+)\]/, desc: (m) => `Any character in set [${m[1]}]` },
    { re: /^\(([^)]+)\)/, desc: (m) => `Group capturing "${m[1]}"` },
    { re: /^\{(\d+)(,)?(\d*)\}/, desc: (m) => {
      // Capture the comma explicitly so {2} (exact) is distinguished from {2,}
      // (at-least) — the old /,?(\d*)/ collapsed both to the "Exactly" branch.
      if (m[2] !== ',') return `Exactly ${m[1]} times`;
      return m[3] ? `Between ${m[1]} and ${m[3]} times` : `${m[1]} or more times`;
    } },
    { re: /^\+/, desc: () => 'One or more of the previous' },
    { re: /^\*/, desc: () => 'Zero or more of the previous' },
    { re: /^\?/, desc: () => 'Optional (zero or one of the previous)' },
    { re: /^\\(.)/, desc: (m) => `Literal '${m[1]}'` },
    { re: /^([^\\^$.*+?()[\]{}|])/, desc: (m) => `Literal '${m[1]}'` },
  ];

  let rest = regex;
  let safety = 200;
  while (rest.length > 0 && safety-- > 0) {
    let matched = false;
    for (const { re, desc } of TOKEN_DESC) {
      const m = re.exec(rest);
      if (m) {
        parts.push(desc(m));
        rest = rest.slice(m[0].length);
        matched = true;
        break;
      }
    }
    if (!matched) {
      parts.push(`Token '${rest[0]}'`);
      rest = rest.slice(1);
    }
  }
  return { explanation: parts.join(' → '), parts };
}

// code.curl_converter — handles common flags
function curlConverter(inputs: RunInputs): RunOutputs {
  const curl = requireString(inputs, 'curl');
  const target = asString(inputs.target, 'fetch');

  // Tokenize. Trim leading "curl " and join multi-line bashes.
  const flat = curl.replace(/\\\n/g, ' ').trim().replace(/^curl\s+/i, '');
  const tokens: string[] = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(flat)) !== null) {
    tokens.push(m[1] ?? m[2] ?? m[3] ?? '');
  }

  let url = '';
  let method = 'GET';
  const headers: Record<string, string> = {};
  let body: string | null = null;

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!;
    if (t === '-X' || t === '--request') {
      method = (tokens[++i] ?? 'GET').toUpperCase();
    } else if (t === '-H' || t === '--header') {
      const h = tokens[++i] ?? '';
      const idx = h.indexOf(':');
      if (idx > 0) {
        const k = h.slice(0, idx).trim();
        const v = h.slice(idx + 1).trim();
        headers[k] = v;
      }
    } else if (t === '-d' || t === '--data' || t === '--data-raw' || t === '--data-binary') {
      body = tokens[++i] ?? '';
      if (method === 'GET') method = 'POST';
    } else if (t === '--url') {
      url = tokens[++i] ?? '';
    } else if (t.startsWith('-')) {
      // Unrecognized flag: if it takes a value (next token isn't a flag and
      // isn't the only URL-looking token), skip that value too — otherwise
      // `curl -A "Mozilla/5.0" https://api.example.com` grabbed the user-agent
      // string as the URL. Known no-value flags pass through harmlessly.
      const NO_VALUE_FLAGS = new Set(['-s', '-S', '-v', '-i', '-I', '-L', '-k', '--insecure', '--compressed', '--silent', '--verbose', '--location', '--include', '--head', '-f', '--fail', '-G', '--get']);
      const next = tokens[i + 1];
      if (!NO_VALUE_FLAGS.has(t) && next !== undefined && !next.startsWith('-') && !/^https?:\/\//i.test(next)) {
        i++; // consume the flag's value
      }
    } else if (!url) {
      url = t;
    }
  }

  if (!url) {
    throw new ValidationError('Could not find URL in curl command');
  }

  let code = '';
  if (target === 'fetch') {
    const init: Record<string, unknown> = { method };
    if (Object.keys(headers).length > 0) init.headers = headers;
    if (body !== null) init.body = body;
    code = `const response = await fetch(${JSON.stringify(url)}, ${JSON.stringify(init, null, 2)});\nconst data = await response.json();`;
  } else if (target === 'axios') {
    const cfg: Record<string, unknown> = { method, url };
    if (Object.keys(headers).length > 0) cfg.headers = headers;
    if (body !== null) cfg.data = body;
    code = `import axios from 'axios';\nconst response = await axios(${JSON.stringify(cfg, null, 2)});`;
  } else if (target === 'python-requests' || target === 'python') {
    const headerLit = JSON.stringify(headers, null, 2).replace(/"([A-Z][^"]*)":/g, "'$1':");
    code = `import requests\n\nresponse = requests.request(\n    method=${JSON.stringify(method)},\n    url=${JSON.stringify(url)},\n    headers=${headerLit},\n    data=${body !== null ? JSON.stringify(body) : 'None'},\n)\ndata = response.json()`;
  } else if (target === 'node') {
    code = `const https = require('https');\n// ${method} ${url}\n// (use the fetch/axios output above for production code)`;
  } else if (target === 'php') {
    code = `<?php\n$ch = curl_init(${JSON.stringify(url)});\ncurl_setopt($ch, CURLOPT_CUSTOMREQUEST, ${JSON.stringify(method)});\ncurl_setopt($ch, CURLOPT_RETURNTRANSFER, true);\n${body !== null ? `curl_setopt($ch, CURLOPT_POSTFIELDS, ${JSON.stringify(body)});\n` : ''}$response = curl_exec($ch);\ncurl_close($ch);`;
  } else {
    throw new ValidationError(`Unsupported target '${target}'`);
  }

  return { url, method, headers, body, code };
}

// code.docker_run_to_compose
function dockerRunToCompose(inputs: RunInputs): RunOutputs {
  const command = requireString(inputs, 'command');
  const flat = command.replace(/\\\n/g, ' ').trim().replace(/^docker\s+run\s+/i, '');

  const tokens: string[] = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(flat)) !== null) {
    tokens.push(m[1] ?? m[2] ?? m[3] ?? '');
  }

  let image = '';
  const ports: string[] = [];
  const volumes: string[] = [];
  const env: Record<string, string> = {};
  let name: string | null = null;
  let restart: string | null = null;
  let cmd: string[] = [];
  let imageFound = false;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!;
    if (imageFound) {
      cmd.push(t);
      continue;
    }
    if (t === '-p' || t === '--publish') {
      ports.push(tokens[++i] ?? '');
    } else if (t === '-v' || t === '--volume') {
      volumes.push(tokens[++i] ?? '');
    } else if (t === '-e' || t === '--env') {
      const kv = tokens[++i] ?? '';
      const idx = kv.indexOf('=');
      if (idx > 0) env[kv.slice(0, idx)] = kv.slice(idx + 1);
      else env[kv] = '';
    } else if (t === '--name') {
      name = tokens[++i] ?? null;
    } else if (t === '--restart') {
      restart = tokens[++i] ?? null;
    } else if (
      t === '-d' || t === '--detach' || t === '-it' || t === '-i' || t === '-t' || t === '--rm' ||
      // Common boolean flags that take NO value — previously fell into the
      // "consume next token" branch, which ate the IMAGE NAME and made valid
      // commands like `docker run --tty nginx` fail with 'Could not find image'.
      t === '--tty' || t === '--interactive' || t === '--privileged' || t === '--init' ||
      t === '-P' || t === '--publish-all' || t === '--read-only' || t === '--no-healthcheck' ||
      t === '--sig-proxy' || t === '-q' || t === '--quiet'
    ) {
      // boolean flags — drop
    } else if (t.startsWith('-')) {
      // unknown flag — try to consume potential value
      if (i + 1 < tokens.length && !tokens[i + 1]!.startsWith('-')) i++;
    } else if (!image) {
      image = t;
      imageFound = true;
    }
  }

  if (!image) {
    throw new ValidationError('Could not find image name in docker run command');
  }

  const serviceName = name ?? image.split('/').pop()?.split(':')[0] ?? 'app';
  const lines: string[] = ['version: "3.8"', 'services:', `  ${serviceName}:`, `    image: ${image}`];
  if (name) lines.push(`    container_name: ${name}`);
  if (restart) lines.push(`    restart: ${restart}`);
  if (ports.length > 0) {
    lines.push('    ports:');
    for (const p of ports) lines.push(`      - "${p}"`);
  }
  if (volumes.length > 0) {
    lines.push('    volumes:');
    for (const v of volumes) lines.push(`      - "${v}"`);
  }
  if (Object.keys(env).length > 0) {
    lines.push('    environment:');
    for (const [k, v] of Object.entries(env)) lines.push(`      ${k}: "${v}"`);
  }
  if (cmd.length > 0) {
    lines.push(`    command: ${JSON.stringify(cmd)}`);
  }
  return { yaml: lines.join('\n') + '\n', service: serviceName };
}

// code.chmod_calculator — numeric (e.g. '755') ↔ symbolic
function chmodCalculator(inputs: RunInputs): RunOutputs {
  const mode = requireString(inputs, 'mode');
  // Numeric form: 3 or 4 octal digits.
  if (/^[0-7]{3,4}$/.test(mode)) {
    // A leading 4th digit is the SPECIAL bits (setuid 4 / setgid 2 / sticky 1).
    // Previously it was sliced off and discarded, so 4755 rendered rwxr-xr-x
    // instead of rwsr-xr-x — a chmod tool silently eating the security bit.
    const special = mode.length === 4 ? Number(mode[0]) : 0;
    const setuid = !!(special & 4);
    const setgid = !!(special & 2);
    const sticky = !!(special & 1);
    const digits = mode.length === 4 ? mode.slice(1) : mode;
    const bits = digits.split('').map(Number);
    // Fold the special bit into that triplet's execute slot: s/t when execute is
    // on, S/T when it's off (standard `ls -l` notation).
    const triplet = (n: number, hasSpecial: boolean, specialChar: 's' | 't'): string => {
      const x = n & 1;
      const xc = hasSpecial ? (x ? specialChar : specialChar.toUpperCase()) : x ? 'x' : '-';
      return (n & 4 ? 'r' : '-') + (n & 2 ? 'w' : '-') + xc;
    };
    const symbolic =
      triplet(bits[0]!, setuid, 's') + triplet(bits[1]!, setgid, 's') + triplet(bits[2]!, sticky, 't');
    return {
      input_mode: mode,
      numeric: mode,
      symbolic,
      setuid,
      setgid,
      sticky,
      owner: { read: !!(bits[0]! & 4), write: !!(bits[0]! & 2), execute: !!(bits[0]! & 1) },
      group: { read: !!(bits[1]! & 4), write: !!(bits[1]! & 2), execute: !!(bits[1]! & 1) },
      others: { read: !!(bits[2]! & 4), write: !!(bits[2]! & 2), execute: !!(bits[2]! & 1) },
    };
  }
  // Symbolic form: 9 chars
  if (/^[-rwxstST]{9}$/.test(mode)) {
    const tripletNum = (s: string): number => {
      let n = 0;
      if (s[0] === 'r') n += 4;
      if (s[1] === 'w') n += 2;
      if (s[2] === 'x' || s[2] === 's' || s[2] === 't') n += 1;
      return n;
    };
    const n0 = tripletNum(mode.slice(0, 3));
    const n1 = tripletNum(mode.slice(3, 6));
    const n2 = tripletNum(mode.slice(6, 9));
    const numeric = `${n0}${n1}${n2}`;
    return {
      input_mode: mode,
      numeric,
      symbolic: mode,
      owner: { read: mode[0] === 'r', write: mode[1] === 'w', execute: mode[2] === 'x' || mode[2] === 's' },
      group: { read: mode[3] === 'r', write: mode[4] === 'w', execute: mode[5] === 'x' || mode[5] === 's' },
      others: { read: mode[6] === 'r', write: mode[7] === 'w', execute: mode[8] === 'x' || mode[8] === 't' },
    };
  }
  throw new ValidationError(
    "Mode must be 3-4 octal digits (e.g. '755') or 9 symbolic chars (e.g. 'rwxr-xr-x')",
  );
}

// code.cron_generator — validate cron + describe next N fires (light implementation)
function cronGenerator(inputs: RunInputs): RunOutputs {
  const expression = requireString(inputs, 'expression');
  const fields = expression.trim().split(/\s+/);
  if (fields.length !== 5) {
    throw new ValidationError(
      `Cron expression must have 5 fields (minute hour day-of-month month day-of-week); got ${fields.length}`,
    );
  }
  const [minute, hour, dayOfMonth, month, dayOfWeek] = fields;
  // Each field validates against a permissive regex.
  const FIELD_RE = /^(\*|(\d+(-\d+)?(\/\d+)?)(,(\d+(-\d+)?(\/\d+)?))*|\*\/\d+)$/;
  const valid = [minute, hour, dayOfMonth, month, dayOfWeek].every((f) => FIELD_RE.test(f!));
  if (!valid) {
    throw new ValidationError('One or more cron fields are malformed');
  }
  const description = describeCron(minute!, hour!, dayOfMonth!, month!, dayOfWeek!);
  return {
    expression: expression.trim(),
    fields: { minute, hour, day_of_month: dayOfMonth, month, day_of_week: dayOfWeek },
    description,
  };
}

function describeCron(m: string, h: string, dom: string, mon: string, dow: string): string {
  const part = (raw: string, name: string): string => {
    if (raw === '*') return `every ${name}`;
    if (/^\*\/(\d+)$/.test(raw)) return `every ${raw.slice(2)} ${name}s`;
    if (/^\d+$/.test(raw)) return `at ${name} ${raw}`;
    return `${name} in ${raw}`;
  };
  return [part(m, 'minute'), part(h, 'hour'), part(dom, 'day'), part(mon, 'month'), part(dow, 'weekday')].join(', ');
}

// code.gitignore_generator — language presets as static templates
const GITIGNORE_PRESETS: Record<string, string> = {
  node: '# Node\nnode_modules/\nnpm-debug.log*\n.pnp\n.pnp.js\ncoverage/\ndist/\n.DS_Store\n.env\n.env.local\n',
  python: '# Python\n__pycache__/\n*.py[cod]\n*.egg-info/\n.venv/\nvenv/\n.env\n.pytest_cache/\ndist/\nbuild/\n',
  java: '# Java\n*.class\n*.log\n*.jar\n*.war\ntarget/\n.idea/\n*.iml\n.classpath\n.project\n',
  go: '# Go\nbin/\npkg/\n*.test\n*.out\nvendor/\n',
  rust: '# Rust\ntarget/\nCargo.lock\n*.rs.bk\n',
  ruby: '# Ruby\n*.gem\n*.rbc\n.bundle\nvendor/bundle\n.byebug_history\nlog/\ntmp/\n',
  swift: '# Swift\n*.xcuserstate\nDerivedData/\nbuild/\n.swiftpm/\n',
  csharp: '# C#\nbin/\nobj/\n*.user\n*.suo\n.vs/\npackages/\n',
};

function gitignoreGenerator(inputs: RunInputs): RunOutputs {
  const raw = inputs.languages;
  const languages: string[] = Array.isArray(raw)
    ? raw.map((x) => String(x).toLowerCase())
    : typeof raw === 'string'
      ? raw.split(/[,\s]+/).filter(Boolean).map((s) => s.toLowerCase())
      : [];
  if (languages.length === 0) {
    throw new ValidationError("Provide at least one language in 'languages' (string or array)");
  }
  const sections: string[] = [];
  const unknown: string[] = [];
  for (const lang of languages) {
    const tmpl = GITIGNORE_PRESETS[lang];
    if (tmpl) sections.push(tmpl);
    else unknown.push(lang);
  }
  if (sections.length === 0) {
    throw new ValidationError(`No presets matched; supported: ${Object.keys(GITIGNORE_PRESETS).join(', ')}`);
  }
  const content = sections.join('\n');
  return { content, unknown_languages: unknown };
}

// code.code_to_image — LIVE (lazy-imports `highlight.js` ~30 KB +
// `html2canvas-pro` ~60 KB).
//
// Renders a syntax-highlighted code snippet to a PNG dataURL — the
// carbon.now.sh / ray.so use case. The runner:
//   1. Tokenizes the code via highlight.js for the requested language
//   2. Maps hljs class names to inline colors from a bundled theme palette
//      (5 themes: github-dark, github-light, monokai, dracula, nord)
//   3. Builds an offscreen <div><pre> with the highlighted HTML
//   4. Rasterizes via html2canvas-pro and returns the PNG dataURL
//
// Inputs: { code (required), language? (default 'javascript'), theme?
// (one of: github-dark, github-light, monokai, dracula, nord; legacy
// 'dark' → github-dark and 'light' → github-light still accepted),
// font_size? (number 10..28, default 14), padding? (number 8..64, default
// 32), background? (CSS color override; default from theme).
// Output: { png_data_url, width, height, byte_size, theme, language,
// font_size }.
//
// Same lazy-import-inside-handler pattern as other library-gated runners.

interface CodeImageTheme {
  background: string;
  foreground: string;
  comment: string;
  keyword: string;
  string: string;
  number: string;
  function: string;
  variable: string;
  type: string;
  tag: string;
  attribute: string;
  operator: string;
  builtIn: string;
  meta: string;
  regexp: string;
  literal: string;
  title: string;
}

const CODE_IMAGE_THEMES: Readonly<Record<string, CodeImageTheme>> = Object.freeze({
  'github-dark': {
    background: '#0d1117', foreground: '#e6edf3',
    comment: '#8b949e', keyword: '#ff7b72', string: '#a5d6ff',
    number: '#79c0ff', function: '#d2a8ff', variable: '#ffa657',
    type: '#ffa657', tag: '#7ee787', attribute: '#79c0ff',
    operator: '#ff7b72', builtIn: '#ffa657', meta: '#79c0ff',
    regexp: '#a5d6ff', literal: '#79c0ff', title: '#d2a8ff',
  },
  'github-light': {
    background: '#ffffff', foreground: '#1f2328',
    comment: '#6e7781', keyword: '#cf222e', string: '#0a3069',
    number: '#0550ae', function: '#8250df', variable: '#953800',
    type: '#953800', tag: '#116329', attribute: '#0550ae',
    operator: '#cf222e', builtIn: '#953800', meta: '#0550ae',
    regexp: '#0a3069', literal: '#0550ae', title: '#8250df',
  },
  monokai: {
    background: '#272822', foreground: '#f8f8f2',
    comment: '#75715e', keyword: '#f92672', string: '#e6db74',
    number: '#ae81ff', function: '#a6e22e', variable: '#fd971f',
    type: '#66d9ef', tag: '#f92672', attribute: '#a6e22e',
    operator: '#f92672', builtIn: '#66d9ef', meta: '#75715e',
    regexp: '#e6db74', literal: '#ae81ff', title: '#a6e22e',
  },
  dracula: {
    background: '#282a36', foreground: '#f8f8f2',
    comment: '#6272a4', keyword: '#ff79c6', string: '#f1fa8c',
    number: '#bd93f9', function: '#50fa7b', variable: '#ffb86c',
    type: '#8be9fd', tag: '#ff79c6', attribute: '#50fa7b',
    operator: '#ff79c6', builtIn: '#8be9fd', meta: '#6272a4',
    regexp: '#f1fa8c', literal: '#bd93f9', title: '#50fa7b',
  },
  nord: {
    background: '#2e3440', foreground: '#d8dee9',
    comment: '#616e88', keyword: '#81a1c1', string: '#a3be8c',
    number: '#b48ead', function: '#88c0d0', variable: '#d08770',
    type: '#8fbcbb', tag: '#81a1c1', attribute: '#8fbcbb',
    operator: '#81a1c1', builtIn: '#8fbcbb', meta: '#5e81ac',
    regexp: '#ebcb8b', literal: '#b48ead', title: '#88c0d0',
  },
});

const HLJS_CLASS_TO_THEME_KEY: Readonly<Record<string, keyof CodeImageTheme>> = Object.freeze({
  'hljs-comment': 'comment', 'hljs-quote': 'comment',
  'hljs-keyword': 'keyword', 'hljs-selector-tag': 'keyword',
  'hljs-string': 'string', 'hljs-doctag': 'string',
  'hljs-number': 'number',
  'hljs-function': 'function', 'hljs-title': 'title',
  'hljs-variable': 'variable', 'hljs-template-variable': 'variable',
  'hljs-type': 'type', 'hljs-class': 'type',
  'hljs-tag': 'tag', 'hljs-name': 'tag', 'hljs-selector-id': 'tag', 'hljs-selector-class': 'tag',
  'hljs-attr': 'attribute', 'hljs-attribute': 'attribute',
  'hljs-operator': 'operator',
  'hljs-built_in': 'builtIn',
  'hljs-meta': 'meta',
  'hljs-regexp': 'regexp',
  'hljs-literal': 'literal', 'hljs-symbol': 'literal',
  'hljs-property': 'attribute',
  'hljs-params': 'variable',
});

function escapeHtmlForCodeImage(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}

function applyInlineTheme(html: string, theme: CodeImageTheme): string {
  // highlight.js produces nested <span class="hljs-xxx">…</span>. We
  // rewrite each class-bearing span to an inline-styled span so
  // html2canvas-pro can read the colors directly from the DOM tree.
  return html.replace(/<span class="(hljs-[a-z_]+)">/g, (_match, cls: string) => {
    const key = HLJS_CLASS_TO_THEME_KEY[cls];
    if (!key) return '<span>';
    return `<span style="color:${theme[key]}">`;
  });
}

// (Above: original doc block for code_to_image preserved below for traceability.)
//
// Renders a styled `<pre><code>` snippet to a PNG dataURL. The runner
// builds an offscreen DOM element with the inline styles required for the
// chosen theme + font-size, hands it to html2canvas-pro, and returns the
// resulting canvas's PNG dataURL plus dimensions.
//
// 2026-05-30 fix: swapped from html2canvas → html2canvas-pro because
// html2canvas 1.4.1 (last release 2022) cannot parse the modern CSS
// `oklch()` / `lab()` / `color()` functions used by Tailwind v4 theme
// tokens. The portal's `:root` CSS variables resolve to oklch values, and
// even though the wrapper sets explicit hex/named colors for background +
// color, html2canvas walks `getComputedStyle()` for every property
// (border-color, accent-color, caret-color, custom properties) — those
// inherit through the theme variables and trip the parser. html2canvas-pro
// is a drop-in API-compatible fork with up-to-date color support; the
// wrapper isolation below also sets `all: initial` first to defensively
// break the CSS custom-property cascade.
//
// Inputs: { code (required), language? (default 'javascript' — display-only
// hint shown as a Badge in the page), theme? ('dark'|'light' default 'dark'),
// font_size? (number 10..28, default 14), padding? (number 8..64, default 32),
// background? (CSS color string; default derived from theme).
// Output: { png_data_url, width, height, byte_size, theme, language, font_size }.
//
// Same lazy-import-inside-handler pattern as js_beautify / qr_code_generator /
// html_to_markdown / markdown_preview / js_minify (6th instance now).
// Validation runs BEFORE the library load and BEFORE any DOM mutation.
async function codeToImage(inputs: RunInputs): Promise<RunOutputs> {
  const code = requireString(inputs, 'code');
  const language = asString(inputs.language, 'javascript').toLowerCase();

  // Resolve theme. Accept the modern theme names directly. Legacy
  // 'dark'/'light' map to the github variants for backward compat.
  const themeRaw = asString(inputs.theme, 'github-dark').toLowerCase();
  const themeName =
    themeRaw === 'dark' ? 'github-dark'
    : themeRaw === 'light' ? 'github-light'
    : (CODE_IMAGE_THEMES[themeRaw] ? themeRaw : 'github-dark');
  const palette = CODE_IMAGE_THEMES[themeName]!;

  const fontSizeRaw = Number(inputs.font_size);
  const fontSize = Number.isFinite(fontSizeRaw)
    ? Math.min(28, Math.max(10, Math.round(fontSizeRaw)))
    : 14;
  const paddingRaw = Number(inputs.padding);
  const padding = Number.isFinite(paddingRaw)
    ? Math.min(64, Math.max(8, Math.round(paddingRaw)))
    : 32;
  const defaultBg = palette.background;
  const defaultFg = palette.foreground;
  const backgroundRaw = asString(inputs.background, '').trim();
  const background =
    /^(#[0-9a-fA-F]{3,8}|rgb\(|rgba\(|hsl\(|transparent)/.test(backgroundRaw)
      ? backgroundRaw
      : defaultBg;

  // Build the offscreen container. Use a wrapper element so we can attach to
  // document.body without polluting layout (position: fixed + opacity: 0 +
  // pointer-events: none keeps it invisible). html2canvas needs the element
  // actually in the DOM tree to compute its layout.
  if (typeof document === 'undefined') {
    throw new NotImplementedError(
      'code.code_to_image requires a browser DOM (document.createElement). The runner is not invocable in a worker or Node context without a JSDOM bridge.',
    );
  }
  const wrapper = document.createElement('div');
  // Position offscreen so the live page doesn't show it. We intentionally
  // DO NOT use `opacity: 0` or `visibility: hidden` — html2canvas-pro
  // reads those computed values and propagates them to children, which
  // makes the highlighted code render as a transparent layer (only the
  // explicit canvas `backgroundColor` option ends up painted, hence the
  // earlier "blank background, no text" bug). `left: -9999px` alone
  // pushes the wrapper outside the viewport without affecting paint.
  wrapper.style.position = 'fixed';
  wrapper.style.left = '-9999px';
  wrapper.style.top = '0';
  wrapper.style.pointerEvents = 'none';
  wrapper.style.background = background;
  wrapper.style.padding = `${padding}px`;
  wrapper.style.fontFamily =
    "ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace";
  wrapper.style.fontSize = `${fontSize}px`;
  wrapper.style.lineHeight = '1.5';
  wrapper.style.color = defaultFg;
  wrapper.style.whiteSpace = 'pre';
  wrapper.style.display = 'inline-block';

  // Highlight the code with highlight.js, then post-process the resulting
  // HTML so every `<span class="hljs-xxx">` becomes `<span style="color:
  // #abc">` from the chosen theme palette. Unknown languages fall through
  // to plain-text rendering (escaped, no spans).
  let highlightedHtml: string;
  try {
    const hljsMod = await import('highlight.js');
    const hljs = (hljsMod as { default?: typeof import('highlight.js')['default'] }).default
      ?? (hljsMod as unknown as typeof import('highlight.js')['default']);
    if (hljs && typeof hljs.getLanguage === 'function' && hljs.getLanguage(language)) {
      const out = hljs.highlight(code, { language, ignoreIllegals: true });
      highlightedHtml = applyInlineTheme(out.value, palette);
    } else if (hljs && typeof hljs.highlightAuto === 'function') {
      const out = hljs.highlightAuto(code);
      highlightedHtml = applyInlineTheme(out.value, palette);
    } else {
      highlightedHtml = escapeHtmlForCodeImage(code);
    }
  } catch {
    // Defensive: if highlight.js fails (rare), fall back to plain text.
    highlightedHtml = escapeHtmlForCodeImage(code);
  }

  // Defense in depth: even though highlight.js HTML-escapes user input
  // before tokenizing and our palette substitution only injects hardcoded
  // hex colors, sanitize through DOMPurify with a strict allowlist (only
  // <span> tags, only style="color:#hex" attribute) so any future
  // regression at the highlight or substitution step can't ship a stored-
  // XSS into the rendered snippet.
  try {
    const purifyMod = await import('dompurify');
    const DOMPurify = (purifyMod as { default?: unknown }).default ?? purifyMod;
    if (DOMPurify && typeof (DOMPurify as { sanitize?: unknown }).sanitize === 'function') {
      highlightedHtml = (DOMPurify as { sanitize: (s: string, opts?: object) => string }).sanitize(
        highlightedHtml,
        {
          ALLOWED_TAGS: ['span'],
          ALLOWED_ATTR: ['style'],
          ALLOWED_URI_REGEXP: /^(?:)$/, // no URIs allowed
        },
      );
      // Belt-and-braces: strip any style declaration that isn't a single
      // `color:#hex` pair (DOMPurify can pass through other CSS shapes
      // depending on config).
      highlightedHtml = highlightedHtml.replace(
        /<span style="([^"]*)">/g,
        (_m, raw: string) =>
          /^color:\s*#[0-9a-fA-F]{3,8}\s*;?$/.test(raw.trim()) ? `<span style="${raw}">` : '<span>',
      );
    }
  } catch {
    // If DOMPurify load fails, fall through with the unsanitized but
    // already-escaped-by-highlight.js content. Safer to render than to
    // throw HANDLER_THREW for a defense-in-depth pass.
  }

  const pre = document.createElement('pre');
  pre.style.margin = '0';
  pre.style.padding = '0';
  pre.style.fontFamily = wrapper.style.fontFamily;
  pre.style.fontSize = wrapper.style.fontSize;
  pre.style.lineHeight = wrapper.style.lineHeight;
  pre.style.color = defaultFg;
  pre.style.background = 'transparent';
  pre.style.whiteSpace = 'pre';
  pre.style.tabSize = '4';
  // The HTML is built from highlight.js output (which escapes user code)
  // plus our internal palette-color inline styles — never user-supplied
  // markup. Safe to assign via innerHTML.
  pre.innerHTML = highlightedHtml;
  wrapper.appendChild(pre);
  document.body.appendChild(wrapper);

  try {
    const mod = await import('html2canvas-pro');
    const html2canvas =
      (mod as { default?: unknown }).default ?? mod;
    if (typeof html2canvas !== 'function') {
      throw new NotImplementedError(
        `'html2canvas-pro' module did not expose a default function; check the install (got keys: ${Object.keys(mod).join(', ')})`,
      );
    }
    const renderer = html2canvas as (
      el: HTMLElement,
      opts?: Record<string, unknown>,
    ) => Promise<HTMLCanvasElement>;

    const canvas = await renderer(wrapper, {
      backgroundColor: background === 'transparent' ? null : background,
      scale: 2,
      logging: false,
      useCORS: true,
    });

    const pngDataUrl = canvas.toDataURL('image/png');
    const width = canvas.width;
    const height = canvas.height;

    // Compute decoded byte size from the base64 payload (same helper shape as
    // qrCodeGenerator). Avoids allocating a Buffer.
    const commaIdx = pngDataUrl.indexOf(',');
    const b64 = commaIdx >= 0 ? pngDataUrl.slice(commaIdx + 1) : '';
    const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
    const byteSize = Math.max(0, Math.floor((b64.length * 3) / 4) - pad);

    return {
      png_data_url: pngDataUrl,
      width,
      height,
      byte_size: byteSize,
      theme: themeName,
      language,
      font_size: fontSize,
    };
  } finally {
    if (wrapper.parentNode) wrapper.parentNode.removeChild(wrapper);
  }
}

// code.html_validate — basic tag-balance + nesting check
function htmlValidate(inputs: RunInputs): RunOutputs {
  const html = requireString(inputs, 'html');
  const VOID_TAGS = new Set([
    'area',
    'base',
    'br',
    'col',
    'embed',
    'hr',
    'img',
    'input',
    'link',
    'meta',
    'param',
    'source',
    'track',
    'wbr',
  ]);

  const errors: { line: number; column: number; message: string }[] = [];
  const stack: { tag: string; line: number; column: number }[] = [];

  // Strip comments first.
  const cleaned = html.replace(/<!--[\s\S]*?-->/g, (m) => ' '.repeat(m.length));

  const tagRe = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)\b[^>]*?(\/?)>/g;
  let match: RegExpExecArray | null;

  const indexToLineCol = (idx: number): { line: number; column: number } => {
    let line = 1;
    let col = 1;
    for (let i = 0; i < idx && i < cleaned.length; i++) {
      if (cleaned[i] === '\n') {
        line++;
        col = 1;
      } else {
        col++;
      }
    }
    return { line, column: col };
  };

  while ((match = tagRe.exec(cleaned)) !== null) {
    const isClose = match[1] === '/';
    const tag = match[2]!.toLowerCase();
    const selfClose = match[3] === '/' || VOID_TAGS.has(tag);
    const pos = indexToLineCol(match.index);
    if (isClose) {
      const top = stack.pop();
      if (!top) {
        errors.push({ ...pos, message: `Unexpected closing tag </${tag}>` });
      } else if (top.tag !== tag) {
        errors.push({
          ...pos,
          message: `Mismatched closing tag </${tag}>; expected </${top.tag}> (opened at line ${top.line})`,
        });
        // Put the mismatched-open back so we don't cascade.
        stack.push(top);
      }
    } else if (!selfClose) {
      stack.push({ tag, ...pos });
    }
  }
  for (const left of stack) {
    errors.push({ line: left.line, column: left.column, message: `Unclosed tag <${left.tag}>` });
  }
  return { valid: errors.length === 0, errors };
}

// code.code_formatter — hub tool gated on prettier
function codeFormatter(_inputs: RunInputs): RunOutputs {
  throw new NotImplementedError(
    "code.code_formatter is owned by the 'code-formatter' hub runner — wire 'prettier' + per-language parser plugins in TOOL-code.code_formatter / RUNNER-code-formatter",
  );
}

// code.xpath_tester — uses DOMParser + document.evaluate when present
function xpathTester(inputs: RunInputs): RunOutputs {
  const xml = requireString(inputs, 'xml');
  const xpath = requireString(inputs, 'xpath');

  const g = globalThis as {
    DOMParser?: typeof DOMParser;
    document?: { evaluate?: (...args: unknown[]) => unknown };
    XPathEvaluator?: { new (): { evaluate: (...args: unknown[]) => unknown } };
  };

  if (!g.DOMParser) {
    throw new NotImplementedError(
      'code.xpath_tester requires a DOMParser environment (browser or jsdom); not available on this runtime',
    );
  }

  let doc: XMLDocument;
  try {
    doc = new g.DOMParser().parseFromString(xml, 'application/xml');
  } catch (err) {
    throw new ValidationError(`Failed to parse XML: ${(err as Error).message}`);
  }
  const parseErr = doc.getElementsByTagName('parsererror')[0];
  if (parseErr) {
    throw new ValidationError(`XML parse error: ${parseErr.textContent ?? 'malformed XML'}`);
  }

  const evaluator = g.XPathEvaluator ? new g.XPathEvaluator() : null;
  const evalFn = evaluator?.evaluate ?? g.document?.evaluate;
  if (!evalFn) {
    throw new NotImplementedError(
      'code.xpath_tester requires document.evaluate / XPathEvaluator — not implemented in this runtime',
    );
  }

  let result: { resultType: number; iterateNext?: () => Node | null; stringValue?: string; numberValue?: number; booleanValue?: boolean };
  try {
    // XPathResult.ANY_TYPE = 0
    result = evalFn.call(evaluator ?? g.document, xpath, doc, null, 0, null) as typeof result;
  } catch (err) {
    throw new ValidationError(`XPath evaluation failed: ${(err as Error).message}`);
  }

  const items: string[] = [];
  if (result.iterateNext) {
    let node: Node | null;
    while ((node = result.iterateNext()) !== null) {
      const xmlSerializer = (globalThis as { XMLSerializer?: { new (): { serializeToString: (n: Node) => string } } }).XMLSerializer;
      const serialized = xmlSerializer ? new xmlSerializer().serializeToString(node) : (node.textContent ?? '');
      items.push(serialized);
    }
  }
  let scalar: string | number | boolean | null = null;
  if (typeof result.stringValue === 'string') scalar = result.stringValue;
  else if (typeof result.numberValue === 'number') scalar = result.numberValue;
  else if (typeof result.booleanValue === 'boolean') scalar = result.booleanValue;

  return { result_type: result.resultType, nodes: items, scalar };
}

// code.json_to_code_hub — hub tool gated on quicktype-core
function jsonToCodeHub(_inputs: RunInputs): RunOutputs {
  throw new NotImplementedError(
    "code.json_to_code_hub is owned by the 'json-to-code' hub runner — wire 'quicktype-core' in TOOL-code.json_to_code_hub / RUNNER-json-to-code",
  );
}

// ────────────────────────────────────────────────────────────────────────
// Tool dispatch map.
// ────────────────────────────────────────────────────────────────────────

type ToolHandler = (inputs: RunInputs) => RunOutputs | Promise<RunOutputs>;

const HANDLERS: Record<string, ToolHandler> = {
  'code.markdown_preview': markdownPreview,
  'code.code_diff': codeDiff,
  'code.html_to_jsx': htmlToJsx,
  'code.jsx_to_html': jsxToHtml,
  'code.css_to_tailwind': cssToTailwind,
  'code.json_to_zod': jsonToZod,
  'code.http_status_reference': httpStatusReference,
  'code.http_method_reference': httpMethodReference,
  'code.regex_tester': regexTester,
  'code.regex_to_english': regexToEnglish,
  'code.curl_converter': curlConverter,
  'code.docker_run_to_compose': dockerRunToCompose,
  'code.chmod_calculator': chmodCalculator,
  'code.cron_generator': cronGenerator,
  'code.gitignore_generator': gitignoreGenerator,
  'code.code_to_image': codeToImage,
  'code.html_validate': htmlValidate,
  'code.code_formatter': codeFormatter,
  'code.xpath_tester': xpathTester,
  'code.json_to_code_hub': jsonToCodeHub,
};

/** Inventory-drift floor — see also the test in `__tests__/code-runner.test.ts`. */
export const CODE_RUNNER_TOOL_IDS: readonly string[] = Object.freeze(Object.keys(HANDLERS));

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

const RUNNER_KEY = 'code-runner';

/**
 * Execute a code-category tool. See module header for the telemetry contract.
 * Handlers are sync OR async — `await` the result so any future DOMParser /
 * Web Crypto handlers integrate uniformly with the existing sync ones.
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
      errorMessage: `code-runner does not handle tool '${toolId}'`,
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

export const codeRunner: RunnerModule = {
  key: RUNNER_KEY,
  categories: Object.freeze(['code']),
  run,
};
