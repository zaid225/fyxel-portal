// Smoke tests for the HTML Beautifier page (TOOL-code.html_beautify).
//
// What this pins (per task acceptance — phase-5-tool-builds-p0)
// ─────────────────────────────────────────────────────────────────────────
//   1. Shipped-registry sanity: `code.html_beautify` resolves to a mapped
//      lazy page; coexists with all prior shipped tools. FIRST `code.*`
//      tool in the registry — also pins the new `pages/tools/code/`
//      page-folder convention.
//   2. Header renders with the tool name from the shell.
//   3. Default-indent happy path: `<div><p>hi</p></div>` → output is
//      multi-line, contains a `<div>` open tag at depth 0, and a `<p>`
//      open tag with 2-space indent at depth 1 (default indent_size=2).
//   4. Output chips: line-count, byte-size, and duration chips all
//      visible after a successful run; carry the runner's authoritative
//      values, not hardcoded UI strings.
//   5. 4-space indent path (driven via the runner directly because Radix
//      Select trigger is awkward to drive through userEvent in JSDOM):
//      same input → `<p>` tag now has 4-space indent.
//   6. Tab-indent path (runner direct): same input → `<p>` tag is
//      preceded by a literal `\t`. Pins that the page's `indent: '\t'`
//      mapping for the `'tab'` option is the contract the runner expects.
//   7. Empty-input error: page click with `html=''` → runner returns
//      `VALIDATION_FAILED`, error alert is visible, and the placeholder
//      output panel is still shown (not a stale prior output).
//   8. Verbatim contract: the runner preserves `<script>` content
//      verbatim — pins the documented invariant so a regression that
//      reformats inline JS will trip CI.
//   9. Pre-first-run state: placeholder is visible, output / chips
//      absent before Beautify is clicked.
//  10. Locale parity: `tools.html_beautify` exposes every key the page
//      reads via `t(...)`. Indent options expose `2`, `4`, `tab`.

import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import HtmlBeautifyPage from '@/pages/tools/code/html-beautify/HtmlBeautifyPage';
import {
  SHIPPED_TOOL_PAGES,
  getShippedToolPage,
} from '@/pages/tools/_shipped';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';
import toolsEn from '../../../../../../public/locales/en-US/tools.json';

// ─────────────────────────────────────────────────────────────────────────
// Test harness.
// ─────────────────────────────────────────────────────────────────────────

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
  id: 'code.html_beautify',
  slug: 'html-beautify',
  category_id: 'cat_code',
  name: 'HTML Beautifier',
  description_md: 'Format HTML.',
  input_type: 'form',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 10,
  is_active: true,
};

FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/code/html-beautify']}>
        <HtmlBeautifyPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

// ─────────────────────────────────────────────────────────────────────────
// Tests.
// ─────────────────────────────────────────────────────────────────────────

describe('HtmlBeautifyPage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['code.html_beautify']).toBeDefined();
    expect(getShippedToolPage('code.html_beautify')).toBeDefined();
    expect(getShippedToolPage('code.does_not_exist')).toBeUndefined();
  });

  it('coexists with prior shipped text + json_data + encoding_security tools', () => {
    expect(SHIPPED_TOOL_PAGES['text.case_converter']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['json_data.json_format']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['encoding_security.base64_encode']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['encoding_security.md5_hash']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['encoding_security.password_generator']).toBeDefined();
    // 8 text + 5 json_data + 12 encoding_security + 1 code = 26 after this
    // ship. Assert >= 25 to stay forward-compatible with concurrent ships.
    expect(Object.keys(SHIPPED_TOOL_PAGES).length).toBeGreaterThanOrEqual(25);
  });
});

describe('HtmlBeautifyPage — happy path', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', { name: /HTML Beautifier/i, level: 1 }),
    ).toBeInTheDocument();
  });

  it('beautifies `<div><p>hi</p></div>` with 2-space indent by default', async () => {
    const user = userEvent.setup();
    renderPage();

    // `userEvent.type` interprets `[` / `]` / `{` / `}` as keyboard
    // descriptors — HTML markup has angle brackets which are safe, but
    // we still use synthetic change events to mirror how real users
    // paste markup (and to avoid one-char-at-a-time event noise).
    const input = (await screen.findByTestId('html-beautify-input')) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: '<div><p>hi</p></div>' } });

    await user.click(screen.getByTestId('html-beautify-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('html-beautify-output')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    const output = screen.getByTestId('html-beautify-output').textContent ?? '';
    // Multi-line + opening `<div>` at depth 0.
    expect(output).toContain('\n');
    expect(output).toMatch(/^<div>/);
    // `<p>` indented by 2 spaces (default indent_size=2 → depth 1).
    expect(output).toMatch(/\n  <p>/);
    expect(output).toContain('</div>');
  });

  it('surfaces line-count, byte-size, and duration chips after a successful run', async () => {
    const user = userEvent.setup();
    renderPage();

    const input = (await screen.findByTestId('html-beautify-input')) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: '<div><p>hi</p></div>' } });
    await user.click(screen.getByTestId('html-beautify-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('html-beautify-output')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    expect(screen.getByTestId('html-beautify-lines')).toBeInTheDocument();
    expect(screen.getByTestId('html-beautify-bytes')).toBeInTheDocument();
    expect(screen.getByTestId('html-beautify-duration')).toBeInTheDocument();
    // Line count for `<div><p>hi</p></div>` is 5 tokens / 5 lines:
    // <div> / <p> / hi / </p> / </div>. The chip ICU substitutes the
    // value so we look for the digit substring.
    expect(screen.getByTestId('html-beautify-lines').textContent).toContain('5');
  });
});

describe('HtmlBeautifyPage — indent contract', () => {
  it('runner emits 4-space-indented output when indent_size=4', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-formatter');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'code.html_beautify',
      inputs: { html: '<div><p>hi</p></div>', indent_size: 4 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(String(result.outputs.code)).toMatch(/\n {4}<p>/);
  });

  it('runner emits tab-indented output when indent="\\t"', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-formatter');
    const result = await runner!.run({
      toolId: 'code.html_beautify',
      inputs: { html: '<div><p>hi</p></div>', indent: '\t' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(String(result.outputs.code)).toContain('\t<p>');
  });

  it('runner preserves verbatim `<script>` content (no reformatting inside)', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-formatter');
    const result = await runner!.run({
      toolId: 'code.html_beautify',
      inputs: { html: '<head><script>const a=1;\nconst b=2;</script></head>' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(String(result.outputs.code)).toContain('const a=1;\nconst b=2;');
  });
});

describe('HtmlBeautifyPage — error contract', () => {
  it('shows an error alert when input is empty', async () => {
    const user = userEvent.setup();
    renderPage();

    // Leave the textarea empty — htmlBeautify's `requireString('html')`
    // raises VALIDATION_FAILED.
    await user.click(screen.getByTestId('html-beautify-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('html-beautify-error')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    // Placeholder still rendered — no stale prior output crept in.
    expect(
      screen.getByTestId('html-beautify-output-placeholder'),
    ).toBeInTheDocument();
  });

  it('runner returns VALIDATION_FAILED when the required html input is missing', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-formatter');

    const result = await runner!.run({
      toolId: 'code.html_beautify',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('HtmlBeautifyPage — pre-first-run placeholder', () => {
  it('shows the placeholder (not the output pre) before Beautify is clicked', async () => {
    renderPage();
    expect(
      await screen.findByTestId('html-beautify-output-placeholder'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('html-beautify-output')).not.toBeInTheDocument();
    expect(screen.queryByTestId('html-beautify-bytes')).not.toBeInTheDocument();
    expect(screen.queryByTestId('html-beautify-lines')).not.toBeInTheDocument();
    expect(screen.queryByTestId('html-beautify-duration')).not.toBeInTheDocument();
  });
});

describe('HtmlBeautifyPage — locale parity', () => {
  it('exposes every key the page reads from tools.html_beautify', () => {
    const block = (toolsEn as Record<string, unknown>).html_beautify as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of [
      'title',
      'description',
      'html_label',
      'html_placeholder',
      'html_help',
      'indent_label',
      'indent_help',
      'indent_options',
      'run_cta',
      'lines',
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
