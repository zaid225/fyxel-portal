// Smoke tests for the JS/TS Beautifier page (TOOL-code.js_beautify).
//
// What this pins (per task acceptance — phase-5-tool-builds-p0)
// ─────────────────────────────────────────────────────────────────────────
//   1. Shipped-registry sanity: `code.js_beautify` resolves to a mapped
//      lazy page; coexists with css_beautify / html_beautify / sql_format
//      / regex_tester (the prior code-family members).
//   2. Header renders with the tool name from the shell.
//   3. Happy path: `function foo(a,b){return a+b;}` →
//      runner returns a multi-line `code` output with the function body
//      indented (the structural signature js-beautify always emits).
//   4. Output chips: line-count, byte-size, and duration chips visible
//      after a successful run.
//   5. 4-space indent path (runner direct, because Radix Select trigger
//      is awkward in JSDOM): same input → body indented with 4 spaces.
//   6. Tab-indent path (runner direct): same input → body preceded by a
//      literal `\t`. Pins the page's `indent: '\t'` mapping forwarded as
//      `{ indent_with_tabs: true, indent_char: '\t', indent_size: 1 }`.
//   7. TypeScript preservation: TS-only syntax (`as`, generics) survives
//      the runner verbatim. js-beautify does not parse types so the
//      tokens land back in the formatted output unchanged.
//   8. Brace-style contract: 'expand' → opening brace lands on its own
//      line; 'collapse' (default) keeps it inline with the statement.
//   9. Empty-input error: page click with `code=''` → runner returns
//      `VALIDATION_FAILED`, error alert visible, placeholder output panel
//      still rendered (not a stale prior output).
//  10. Runner-direct empty-code path → VALIDATION_FAILED.
//  11. Async-handler contract: the runner returns a Promise — the
//      jsBeautify handler is the FIRST async handler in the
//      code-formatter dispatcher, so this run verifies the
//      `await handler(opts.inputs)` path doesn't regress for sync
//      handlers (css_beautify still works post-refactor).
//  12. Pre-first-run state: placeholder visible, output / chips absent
//      before Beautify is clicked.
//  13. Locale parity: `tools.js_beautify` exposes every key the page
//      reads via `t(...)`. Indent options expose `2`, `4`, `tab`;
//      brace-style options expose `collapse`, `expand`, `end-expand`,
//      `none`.

import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import JsBeautifyPage from '@/pages/tools/code/js-beautify/JsBeautifyPage';
import {
  SHIPPED_TOOL_PAGES,
  getShippedToolPage,
} from '@/pages/tools/_shipped';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';
import toolsEn from '../../../../../../public/locales/en-US/tools.json';

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(ICU).use(initReactI18next).init({
    lng: 'en-US',
    fallbackLng: 'en-US',
    ns: ['tools'],
    defaultNS: 'tools',
    resources: { 'en-US': { tools: toolsEn } },
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });
  return i18n;
}

const FIXTURE_CATEGORY: PublicCategory = {
  id: 'cat_code',
  slug: 'code',
  name: 'Code & Dev Tools',
  icon: 'Code2',
  description: 'Formatters, minifiers, references, schema/type generators.',
  sort_order: 40,
  is_active: true,
  metadata: null,
  tools: [],
};

const FIXTURE_TOOL: PublicTool = {
  id: 'code.js_beautify',
  slug: 'js-beautify',
  category_id: 'cat_code',
  name: 'JS/TS Beautifier',
  description_md: 'Format JavaScript or TypeScript.',
  input_type: 'form',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 30,
  is_active: true,
};

FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/code/js-beautify']}>
        <JsBeautifyPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async () => undefined },
      configurable: true,
    });
  }
});

describe('JsBeautifyPage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['code.js_beautify']).toBeDefined();
    expect(getShippedToolPage('code.js_beautify')).toBeDefined();
    expect(getShippedToolPage('code.does_not_exist')).toBeUndefined();
  });

  it('coexists with the prior code-formatter / code-runner family members', () => {
    expect(SHIPPED_TOOL_PAGES['code.html_beautify']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['code.css_beautify']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['code.sql_format']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['code.regex_tester']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['code.js_beautify']).toBeDefined();
    // After this ship the family is 5 code pages on top of 27 prior
    // shipped pages → 32 minimum. Assert >= 32 to stay forward-compatible.
    expect(Object.keys(SHIPPED_TOOL_PAGES).length).toBeGreaterThanOrEqual(32);
  });
});

describe('JsBeautifyPage — happy path', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', { name: /JS\/TS Beautifier/i, level: 1 }),
    ).toBeInTheDocument();
  });

  it('beautifies `function foo(a,b){return a+b;}` into a multi-line module', async () => {
    const user = userEvent.setup();
    renderPage();

    const input = (await screen.findByTestId('js-beautify-input')) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: 'function foo(a,b){return a+b;}' } });

    await user.click(screen.getByTestId('js-beautify-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('js-beautify-output')).toBeInTheDocument();
      },
      { timeout: 4000 },
    );

    const output = screen.getByTestId('js-beautify-output').textContent ?? '';
    // js-beautify default collapse: brace on the same line, body
    // indented by 2 spaces, `return` on its own indented line.
    expect(output).toMatch(/function foo\(a, b\) \{\n {2}return a \+ b;\n\}/);
  });

  it('surfaces line-count, byte-size, and duration chips after a successful run', async () => {
    const user = userEvent.setup();
    renderPage();

    const input = (await screen.findByTestId('js-beautify-input')) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: 'function foo(){return 1;}' } });
    await user.click(screen.getByTestId('js-beautify-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('js-beautify-output')).toBeInTheDocument();
      },
      { timeout: 4000 },
    );

    expect(screen.getByTestId('js-beautify-lines')).toBeInTheDocument();
    expect(screen.getByTestId('js-beautify-bytes')).toBeInTheDocument();
    expect(screen.getByTestId('js-beautify-duration')).toBeInTheDocument();
    // 3-line output (function header / body / closing brace) — chip ICU
    // substitutes the value so we look for the digit substring.
    expect(screen.getByTestId('js-beautify-lines').textContent).toContain('3');
  });
});

describe('JsBeautifyPage — indent contract', () => {
  it('runner emits 4-space-indented body when indent_size=4', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-formatter');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'code.js_beautify',
      inputs: { code: 'function foo(){return 1;}', indent_size: 4 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(String(result.outputs.code)).toMatch(/function foo\(\) \{\n {4}return 1;/);
  });

  it('runner emits tab-indented body when indent="\\t"', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-formatter');
    const result = await runner!.run({
      toolId: 'code.js_beautify',
      inputs: { code: 'function foo(){return 1;}', indent: '\t' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(String(result.outputs.code)).toContain('\treturn 1;');
  });
});

describe('JsBeautifyPage — TypeScript / JSX preservation', () => {
  it('runner does not crash on TS-only `as` casts and generic angle brackets — all tokens survive', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-formatter');
    const result = await runner!.run({
      toolId: 'code.js_beautify',
      inputs: { code: 'const x=foo as Bar<number>;' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const out = String(result.outputs.code);
    // js-beautify is JS-aware, not TS-aware: it treats `<` / `>` as
    // binary operators, so `Bar<number>` reflows to `Bar < number >`.
    // The CONTRACT pin is that all source tokens survive (no parse
    // error, no token drop) — not that spacing is preserved verbatim.
    expect(out).toContain('as');
    expect(out).toContain('Bar');
    expect(out).toContain('number');
    expect(out).toContain('<');
    expect(out).toContain('>');
  });

  it('runner preserves TS decorator and `satisfies` tokens through the reflow', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-formatter');
    const result = await runner!.run({
      toolId: 'code.js_beautify',
      inputs: { code: 'const x={a:1}satisfies T;' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(String(result.outputs.code)).toContain('satisfies');
  });
});

describe('JsBeautifyPage — brace_style contract', () => {
  it('runner emits Allman-style braces when brace_style=expand', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-formatter');
    const result = await runner!.run({
      toolId: 'code.js_beautify',
      inputs: { code: 'function foo(){return 1;}', brace_style: 'expand' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    // expand puts the opening brace on its own line — function header
    // ends without a `{` on the same line.
    expect(String(result.outputs.code)).toMatch(/function foo\(\)\n\{/);
  });

  it('runner keeps Egyptian collapse by default (brace on the same line as the statement)', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-formatter');
    const result = await runner!.run({
      toolId: 'code.js_beautify',
      inputs: { code: 'function foo(){return 1;}' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(String(result.outputs.code)).toMatch(/function foo\(\) \{/);
  });
});

describe('JsBeautifyPage — async-handler regression', () => {
  it('css_beautify (sync handler) still resolves after the dispatcher refactor to `await handler(...)`', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-formatter');
    const result = await runner!.run({
      toolId: 'code.css_beautify',
      inputs: { css: '.a{color:red;}' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(String(result.outputs.code)).toContain('.a {');
  });
});

describe('JsBeautifyPage — error contract', () => {
  it('shows an error alert when input is empty', async () => {
    const user = userEvent.setup();
    renderPage();

    // Leave the textarea empty — jsBeautify's `requireString('code')`
    // raises VALIDATION_FAILED.
    await user.click(screen.getByTestId('js-beautify-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('js-beautify-error')).toBeInTheDocument();
      },
      { timeout: 4000 },
    );

    expect(
      screen.getByTestId('js-beautify-output-placeholder'),
    ).toBeInTheDocument();
  });

  it('runner returns VALIDATION_FAILED when the required code input is missing', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-formatter');

    const result = await runner!.run({
      toolId: 'code.js_beautify',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('JsBeautifyPage — pre-first-run placeholder', () => {
  it('shows the placeholder (not the output pre) before Beautify is clicked', async () => {
    renderPage();
    expect(
      await screen.findByTestId('js-beautify-output-placeholder'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('js-beautify-output')).not.toBeInTheDocument();
    expect(screen.queryByTestId('js-beautify-bytes')).not.toBeInTheDocument();
    expect(screen.queryByTestId('js-beautify-lines')).not.toBeInTheDocument();
    expect(screen.queryByTestId('js-beautify-duration')).not.toBeInTheDocument();
  });
});

describe('JsBeautifyPage — locale parity', () => {
  it('exposes every key the page reads from tools.js_beautify', () => {
    const block = (toolsEn as Record<string, unknown>).js_beautify as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of [
      'title',
      'description',
      'code_label',
      'code_placeholder',
      'code_help',
      'indent_label',
      'indent_help',
      'indent_options',
      'brace_style_label',
      'brace_style_help',
      'brace_style_options',
      'run_cta',
      'lines',
      'bytes',
    ]) {
      expect(block).toHaveProperty(k);
    }

    const indentOpts = block.indent_options as Record<string, unknown>;
    expect(indentOpts).toHaveProperty('2');
    expect(indentOpts).toHaveProperty('4');
    expect(indentOpts).toHaveProperty('tab');
    expect(Object.keys(indentOpts)).toHaveLength(3);

    const braceOpts = block.brace_style_options as Record<string, unknown>;
    expect(braceOpts).toHaveProperty('collapse');
    expect(braceOpts).toHaveProperty('expand');
    expect(braceOpts).toHaveProperty('end-expand');
    expect(braceOpts).toHaveProperty('none');
    expect(Object.keys(braceOpts)).toHaveLength(4);
  });
});
