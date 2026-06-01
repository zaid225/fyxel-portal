// Smoke tests for the CSS Beautifier page (TOOL-code.css_beautify).
//
// What this pins (per task acceptance — phase-5-tool-builds-p0)
// ─────────────────────────────────────────────────────────────────────────
//   1. Shipped-registry sanity: `code.css_beautify` resolves to a mapped
//      lazy page; coexists with HtmlBeautifyPage (the family member that
//      opened the code-formatter runner chunk).
//   2. Header renders with the tool name from the shell.
//   3. Default-indent happy path: `.a{color:red;background:#fff;}` →
//      output is multi-line, contains `.a {` opener and `  color:red;`
//      indented declaration with the 2-space default.
//   4. Output chips: rule-count, byte-size, and duration chips visible
//      after a successful run; rule-count carries the runner's open-brace
//      count (1 for a single-rule input).
//   5. 4-space indent path (runner direct, because Radix Select trigger
//      is awkward in JSDOM): same input → declarations indented with 4
//      spaces.
//   6. Tab-indent path (runner direct): same input → declarations
//      preceded by a literal `\t`. Pins the page's `indent: '\t'`
//      mapping for the `'tab'` option is the contract the runner expects.
//   7. Comment preservation: `/* keep */` markers survive the
//      tokenize→reflow pipeline verbatim — pins the documented invariant
//      so a regression that strips comments will trip CI.
//   8. Multi-rule rule_count: `.a{x:1;}.b{y:2;}` → rule_count = 2. Pins
//      that the chip reflects the runner's `{`-count metric, not output
//      line count (the distinguishing chip from HtmlBeautifyPage's
//      `line_count`).
//   9. Empty-input error: page click with `css=''` → runner returns
//      `VALIDATION_FAILED`, error alert visible, placeholder output
//      panel still rendered (not a stale prior output).
//  10. Pre-first-run state: placeholder visible, output / chips absent
//      before Beautify is clicked.
//  11. Locale parity: `tools.css_beautify` exposes every key the page
//      reads via `t(...)`. Indent options expose `2`, `4`, `tab`.

import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import CssBeautifyPage from '@/pages/tools/code/css-beautify/CssBeautifyPage';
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
  id: 'code.css_beautify',
  slug: 'css-beautify',
  category_id: 'cat_code',
  name: 'CSS Beautifier',
  description_md: 'Format CSS.',
  input_type: 'form',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 20,
  is_active: true,
};

FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/code/css-beautify']}>
        <CssBeautifyPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('CssBeautifyPage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['code.css_beautify']).toBeDefined();
    expect(getShippedToolPage('code.css_beautify')).toBeDefined();
    expect(getShippedToolPage('code.does_not_exist')).toBeUndefined();
  });

  it('coexists with the prior code-formatter family member (html_beautify)', () => {
    expect(SHIPPED_TOOL_PAGES['code.html_beautify']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['code.css_beautify']).toBeDefined();
    // After this ship: 8 text + 6 json_data + 11 encoding_security + 2
    // code = 27. Assert >= 26 to stay forward-compatible.
    expect(Object.keys(SHIPPED_TOOL_PAGES).length).toBeGreaterThanOrEqual(26);
  });
});

describe('CssBeautifyPage — happy path', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', { name: /CSS Beautifier/i, level: 1 }),
    ).toBeInTheDocument();
  });

  it('beautifies `.a{color:red;background:#fff;}` with 2-space indent by default', async () => {
    const user = userEvent.setup();
    renderPage();

    const input = (await screen.findByTestId('css-beautify-input')) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: '.a{color:red;background:#fff;}' } });

    await user.click(screen.getByTestId('css-beautify-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('css-beautify-output')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    const output = screen.getByTestId('css-beautify-output').textContent ?? '';
    // Selector opener with brace then 2-space-indented declaration on the
    // next line — mirrors the existing runner test contract.
    expect(output).toMatch(/\.a \{\n {2}color:red;/);
    expect(output).toContain('background:#fff;');
    expect(output).toContain('}');
  });

  it('surfaces rule-count, byte-size, and duration chips after a successful run', async () => {
    const user = userEvent.setup();
    renderPage();

    const input = (await screen.findByTestId('css-beautify-input')) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: '.a{color:red;}' } });
    await user.click(screen.getByTestId('css-beautify-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('css-beautify-output')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    expect(screen.getByTestId('css-beautify-rules')).toBeInTheDocument();
    expect(screen.getByTestId('css-beautify-bytes')).toBeInTheDocument();
    expect(screen.getByTestId('css-beautify-duration')).toBeInTheDocument();
    // Single rule (single `{`) — chip ICU substitutes the value so we
    // look for the digit substring.
    expect(screen.getByTestId('css-beautify-rules').textContent).toContain('1');
  });
});

describe('CssBeautifyPage — indent contract', () => {
  it('runner emits 4-space-indented declarations when indent_size=4', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-formatter');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'code.css_beautify',
      inputs: { css: '.a{color:red;}', indent_size: 4 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(String(result.outputs.code)).toMatch(/\.a \{\n {4}color:red;/);
  });

  it('runner emits tab-indented declarations when indent="\\t"', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-formatter');
    const result = await runner!.run({
      toolId: 'code.css_beautify',
      inputs: { css: '.a{color:red;}', indent: '\t' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(String(result.outputs.code)).toContain('\tcolor:red;');
  });

  it('runner preserves `/* … */` comments verbatim across the reflow', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-formatter');
    const result = await runner!.run({
      toolId: 'code.css_beautify',
      inputs: { css: '/* keep me */.a{color:red;}' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(String(result.outputs.code)).toContain('/* keep me */');
  });
});

describe('CssBeautifyPage — rule_count contract', () => {
  it('runner reports rule_count=2 for two top-level rules (chip distinguishes vs html_beautify line_count)', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-formatter');
    const result = await runner!.run({
      toolId: 'code.css_beautify',
      inputs: { css: '.a{x:1;}.b{y:2;}' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.rule_count).toBe(2);
    // line_count must NOT exist on the css_beautify output — that would
    // mean the runner accidentally returned the html_beautify shape.
    expect(result.outputs.line_count).toBeUndefined();
  });
});

describe('CssBeautifyPage — error contract', () => {
  it('shows an error alert when input is empty', async () => {
    const user = userEvent.setup();
    renderPage();

    // Leave the textarea empty — cssBeautify's `requireString('css')`
    // raises VALIDATION_FAILED.
    await user.click(screen.getByTestId('css-beautify-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('css-beautify-error')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    expect(
      screen.getByTestId('css-beautify-output-placeholder'),
    ).toBeInTheDocument();
  });

  it('runner returns VALIDATION_FAILED when the required css input is missing', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-formatter');

    const result = await runner!.run({
      toolId: 'code.css_beautify',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('CssBeautifyPage — pre-first-run placeholder', () => {
  it('shows the placeholder (not the output pre) before Beautify is clicked', async () => {
    renderPage();
    expect(
      await screen.findByTestId('css-beautify-output-placeholder'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('css-beautify-output')).not.toBeInTheDocument();
    expect(screen.queryByTestId('css-beautify-bytes')).not.toBeInTheDocument();
    expect(screen.queryByTestId('css-beautify-rules')).not.toBeInTheDocument();
    expect(screen.queryByTestId('css-beautify-duration')).not.toBeInTheDocument();
  });
});

describe('CssBeautifyPage — locale parity', () => {
  it('exposes every key the page reads from tools.css_beautify', () => {
    const block = (toolsEn as Record<string, unknown>).css_beautify as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of [
      'title',
      'description',
      'css_label',
      'css_placeholder',
      'css_help',
      'indent_label',
      'indent_help',
      'indent_options',
      'run_cta',
      'rules',
      'bytes',
    ]) {
      expect(block).toHaveProperty(k);
    }

    const opts = block.indent_options as Record<string, unknown>;
    expect(opts).toHaveProperty('2');
    expect(opts).toHaveProperty('4');
    expect(opts).toHaveProperty('tab');
    expect(Object.keys(opts)).toHaveLength(3);
  });
});
