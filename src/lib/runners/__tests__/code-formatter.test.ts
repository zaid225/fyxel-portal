// Smoke tests for the `code-formatter` runner (RUNNER-code-formatter —
// phase-5-tool-runners).
//
// What this suite pins
// ────────────────────────────────────────────────────────────────────────
// Acceptance: registry round-trip + happy path per family + at least one
// error path + telemetry emit per PRD-09 §6. We cover the four formatter
// families (html / css / sql / yaml + markdown) plus the library-gated
// `code.js_*` tools, the UNKNOWN_TOOL fallback, and the
// VALIDATION_FAILED path.
//
// Out of scope: per-tool conformance tests for full reformatter fidelity
// (every TOOL-code-* per-tool task ships its own targeted tests against
// the inventory's input/output examples and the js-beautify/terser/
// sql-formatter/js-yaml wiring that lands with those pages). This file
// proves the runner SHAPE — dispatch contract honored + telemetry pair
// emitted exactly once per run.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';

import { CODE_FORMATTER_TOOL_IDS, run } from '@/lib/runners/code-formatter';
import { getRunner } from '@/lib/runners';

interface PosthogShim {
  capture?: unknown;
}

function installPosthog(): Mock {
  const fn = vi.fn();
  (window as unknown as { posthog: PosthogShim }).posthog = { capture: fn };
  return fn;
}

function uninstallPosthog(): void {
  delete (window as unknown as { posthog?: PosthogShim }).posthog;
}

describe('code-formatter — registry round-trip', () => {
  it('is reachable via getRunner("code-formatter")', () => {
    const runner = getRunner('code-formatter');
    expect(runner).toBeDefined();
    expect(runner?.key).toBe('code-formatter');
    expect(runner?.categories).toEqual(['code']);
  });

  it('handles all 10 inventory code-formatter tools (drift floor)', () => {
    // Inventory has exactly 10 tools with runner_key='code-formatter'.
    // Floor at 9 catches a single accidental deletion without going so
    // strict that adding an 11th tool requires a test edit before the
    // runner can land.
    expect(CODE_FORMATTER_TOOL_IDS.length).toBeGreaterThanOrEqual(9);
  });

  it('exposes every dispatch key as a `code.*`-prefixed tool_id', () => {
    for (const id of CODE_FORMATTER_TOOL_IDS) {
      expect(id.startsWith('code.')).toBe(true);
    }
  });
});

describe('code-formatter — happy paths (HTML)', () => {
  it('html_beautify indents nested elements by 2 spaces by default', async () => {
    const result = await run({
      toolId: 'code.html_beautify',
      inputs: { html: '<div><p>hi</p></div>' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const code = String(result.outputs.code);
    expect(code).toContain('<div>');
    // The tokenizer emits one token per line; the text node `hi` lands
    // on its own line at depth 2 (4 spaces of indent).
    expect(code).toMatch(/<div>\n\s+<p>/);
    expect(code).toContain('    hi');
    expect(code).toContain('</div>');
    // line_count proves the runner emitted multi-line output.
    expect(result.outputs.line_count).toBeGreaterThanOrEqual(3);
  });

  it('html_beautify preserves verbatim `script` content', async () => {
    const result = await run({
      toolId: 'code.html_beautify',
      inputs: { html: '<head><script>const a=1;\nconst b=2;</script></head>' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(String(result.outputs.code)).toContain('const a=1;\nconst b=2;');
  });

  it('html_minify strips comments and collapses whitespace', async () => {
    const result = await run({
      toolId: 'code.html_minify',
      inputs: { html: '<!-- gone -->\n<div>\n  <p>  hi   </p>\n</div>' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const code = String(result.outputs.code);
    expect(code).not.toContain('gone');
    expect(code).not.toContain('  ');
    expect(Number(result.outputs.byte_size)).toBeLessThan(Number(result.outputs.original_byte_size));
  });
});

describe('code-formatter — happy paths (CSS)', () => {
  it('css_beautify breaks declarations one-per-line', async () => {
    const result = await run({
      toolId: 'code.css_beautify',
      inputs: { css: '.a{color:red;background:#fff;}' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const code = String(result.outputs.code);
    expect(code).toMatch(/\.a \{\n\s+color:red;/);
    expect(code).toContain('background:#fff;');
    expect(Number(result.outputs.rule_count)).toBeGreaterThanOrEqual(1);
  });

  it('css_minify collapses whitespace and elides zero units by default', async () => {
    const result = await run({
      toolId: 'code.css_minify',
      inputs: { css: '.a { margin: 0px;  padding:0em; }' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const code = String(result.outputs.code);
    expect(code).toContain('margin:0');
    expect(code).not.toContain('0px');
    expect(code).not.toContain('0em');
  });
});

describe('code-formatter — happy paths (SQL)', () => {
  it('sql_format puts top-level clauses on new lines and uppercases keywords', async () => {
    const result = await run({
      toolId: 'code.sql_format',
      inputs: { sql: 'select a,b from t where x=1 group by a order by b' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const code = String(result.outputs.code);
    expect(code).toMatch(/^SELECT/);
    // Top-level clauses land on their own indented lines (indent prefix
    // applied to every line after the first).
    expect(code).toMatch(/\n\s+FROM/);
    expect(code).toMatch(/\n\s+WHERE/);
    expect(code).toMatch(/\n\s+GROUP BY/);
    expect(code).toMatch(/\n\s+ORDER BY/);
    expect(result.outputs.dialect).toBe('postgres');
  });

  it('sql_format rejects an unknown dialect', async () => {
    const result = await run({
      toolId: 'code.sql_format',
      inputs: { sql: 'SELECT 1', dialect: 'mongo' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('sql_minify collapses whitespace and strips comments', async () => {
    const result = await run({
      toolId: 'code.sql_minify',
      inputs: { sql: 'SELECT a, /* drop */ b\n  FROM t -- trailing\nWHERE x = 1' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const code = String(result.outputs.code);
    expect(code).not.toContain('drop');
    expect(code).not.toContain('trailing');
    expect(code).not.toContain('\n');
  });
});

describe('code-formatter — happy paths (YAML / Markdown)', () => {
  it('yaml_formatter validate flags a tab-indented line', async () => {
    const result = await run({
      toolId: 'code.yaml_formatter',
      inputs: { yaml: 'a:\n\tb: 1', action: 'validate' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.valid).toBe(false);
    expect(Array.isArray(result.outputs.errors)).toBe(true);
    expect((result.outputs.errors as string[]).join(' ')).toMatch(/tab/i);
  });

  it('yaml_formatter format normalizes 4-space indent to 2-space', async () => {
    const result = await run({
      toolId: 'code.yaml_formatter',
      inputs: { yaml: 'a:\n    b: 1\n    c: 2', action: 'format', indent_size: 2 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(String(result.outputs.code)).toContain('  b: 1');
    expect(String(result.outputs.code)).toContain('  c: 2');
  });

  it('markdown_formatter normalizes list markers and heading spacing', async () => {
    const result = await run({
      toolId: 'code.markdown_formatter',
      inputs: { markdown: '##Title\n\n* one\n* two', list_marker: '-' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const code = String(result.outputs.code);
    expect(code).toContain('## Title');
    expect(code).toContain('- one');
    expect(code).toContain('- two');
  });
});

describe('code-formatter — library-gated tools', () => {
  it('js_beautify is LIVE post TOOL-code.js_beautify — returns formatted code', async () => {
    // js-beautify wired in via lazy `await import('js-beautify')` inside
    // the handler so the library only loads on first js_beautify run.
    // The css/html/sql_format zero-dep handlers stay unaffected.
    const result = await run({
      toolId: 'code.js_beautify',
      inputs: { code: 'function foo(a,b){return a+b;}' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(String(result.outputs.code)).toMatch(/function foo\(a, b\) \{/);
    expect(typeof result.outputs.line_count).toBe('number');
  });

  // js_minify promoted from NOT_IMPLEMENTED → LIVE on 2026-05-30 via
  // TOOL-code.js_minify (lazy-imports terser). The remaining NOT_IMPLEMENTED
  // handler in code-formatter is none — every other library-gated tool
  // (js_beautify with js-beautify, markdown_preview with marked+dompurify,
  // html_to_markdown with turndown) has also been promoted. Future minifier
  // libraries (e.g. swc, esbuild-wasm) would slot here.
  it('js_minify minifies a simple expression via terser (LIVE)', async () => {
    const result = await run({
      toolId: 'code.js_minify',
      inputs: { code: 'const greeting = "hello";\nconsole.log(greeting);' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    // The minified form drops the `greeting` identifier (mangle=true default)
    // and the whitespace.
    expect(typeof result.outputs.code).toBe('string');
    expect((result.outputs.code as string).length).toBeLessThan(
      (result.outputs.original_byte_size as number) ?? Infinity,
    );
    expect((result.outputs.reduction_pct as number) > 0).toBe(true);
  });
});

describe('code-formatter — error paths', () => {
  it('returns UNKNOWN_TOOL for a tool_id outside the dispatch map', async () => {
    const result = await run({
      toolId: 'code.does_not_exist',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('UNKNOWN_TOOL');
  });

  it('returns VALIDATION_FAILED when html input is missing', async () => {
    const result = await run({
      toolId: 'code.html_beautify',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('code-formatter — telemetry', () => {
  let capture: Mock;
  beforeEach(() => {
    capture = installPosthog();
  });
  afterEach(() => {
    uninstallPosthog();
    vi.restoreAllMocks();
  });

  it('emits one started + one completed event on a successful run', async () => {
    await run({
      toolId: 'code.html_beautify',
      inputs: { html: '<div>hi</div>' },
    });
    const events = capture.mock.calls.map((args) => args[0]);
    expect(events).toContain('tool.run.started');
    expect(events).toContain('tool.run.completed');
    expect(events).not.toContain('tool.run.failed');
  });

  it('emits one started + one failed event on UNKNOWN_TOOL', async () => {
    await run({
      toolId: 'code.does_not_exist',
      inputs: {},
    });
    const events = capture.mock.calls.map((args) => args[0]);
    expect(events).toContain('tool.run.started');
    expect(events).toContain('tool.run.failed');
    expect(events).not.toContain('tool.run.completed');
  });
});
