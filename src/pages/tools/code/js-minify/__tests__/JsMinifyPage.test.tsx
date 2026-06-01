// Smoke tests for JsMinifyPage (TOOL-code.js_minify).
import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import JsMinifyPage from '@/pages/tools/code/js-minify/JsMinifyPage';
import { SHIPPED_TOOL_PAGES, getShippedToolPage } from '@/pages/tools/_shipped';
import { findShippedToolFallback } from '@/pages/tools/_shipped/fallback-manifest';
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
  description: 'Code tools.',
  sort_order: 40,
  is_active: true,
  metadata: null,
  tools: [],
};
const FIXTURE_TOOL: PublicTool = {
  id: 'code.js_minify',
  slug: 'js-minify',
  category_id: 'cat_code',
  name: 'JS Minifier',
  description_md: 'Minify JS.',
  input_type: 'textarea',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 14,
  is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/code/js-minify']}>
        <JsMinifyPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('JsMinifyPage — registry', () => {
  it('is registered + fallback resolves + prior code fallbacks no regression', () => {
    expect(SHIPPED_TOOL_PAGES['code.js_minify']).toBeDefined();
    expect(getShippedToolPage('code.js_minify')).toBeDefined();
    expect(findShippedToolFallback('code', 'js-minify')).not.toBeNull();
    expect(findShippedToolFallback('code', 'js-beautify')).not.toBeNull();
    expect(findShippedToolFallback('code', 'html-minify')).not.toBeNull();
  });
});

describe('JsMinifyPage — render + happy path', () => {
  it('shrinks `const greeting = "hello"; console.log(greeting);` via terser', async () => {
    const user = userEvent.setup();
    renderPage();
    expect(screen.getByTestId('js-minify-output-placeholder')).toBeInTheDocument();

    const ta = (await screen.findByTestId('js-minify-code')) as HTMLTextAreaElement;
    fireEvent.change(ta, {
      target: { value: 'const greeting = "hello world!";\nconsole.log(greeting);' },
    });
    await user.click(screen.getByTestId('js-minify-run'));

    const out = await screen.findByTestId('js-minify-output');
    // Default mangle=true → variable name dropped/renamed; console.log preserved.
    expect(out.textContent).toContain('console.log');
    expect(screen.getByTestId('js-minify-original-chip')).toBeInTheDocument();
    expect(screen.getByTestId('js-minify-minified-chip')).toBeInTheDocument();
    expect(screen.getByTestId('js-minify-reduction-chip')).toBeInTheDocument();
  });
});

describe('JsMinifyPage — runner contracts (direct)', () => {
  it('mangle=true (default) renames identifiers + reduction > 0', async () => {
    const { codeFormatterRunner } = await import('@/lib/runners/code-formatter');
    const result = await codeFormatterRunner.run({
      toolId: 'code.js_minify',
      inputs: { code: 'function add(first, second) { return first + second; }\nadd(1, 2);' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    // Mangled — long parameter names should not appear in output.
    expect(result.outputs.code as string).not.toContain('first');
    expect(result.outputs.code as string).not.toContain('second');
    expect(result.outputs.reduction_pct as number).toBeGreaterThan(0);
  });

  it('mangle=false preserves parameter names', async () => {
    const { codeFormatterRunner } = await import('@/lib/runners/code-formatter');
    const result = await codeFormatterRunner.run({
      toolId: 'code.js_minify',
      inputs: {
        code: 'function add(firstParam, secondParam) { return firstParam + secondParam; }\nadd(1, 2);',
        mangle: false,
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.code as string).toContain('firstParam');
    expect(result.outputs.code as string).toContain('secondParam');
  });

  it('compress=false skips dead-code elimination + constant folding', async () => {
    const { codeFormatterRunner } = await import('@/lib/runners/code-formatter');
    const result = await codeFormatterRunner.run({
      toolId: 'code.js_minify',
      inputs: {
        code: 'if (false) { console.log("never"); }\nconsole.log("always");',
        compress: false,
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    // Without compress, the dead branch survives.
    expect(result.outputs.code as string).toContain('never');
  });

  it('invalid JavaScript → VALIDATION_FAILED', async () => {
    const { codeFormatterRunner } = await import('@/lib/runners/code-formatter');
    const result = await codeFormatterRunner.run({
      toolId: 'code.js_minify',
      inputs: { code: 'function {{{ broken syntax' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected fail');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('missing code → VALIDATION_FAILED', async () => {
    const { codeFormatterRunner } = await import('@/lib/runners/code-formatter');
    const result = await codeFormatterRunner.run({
      toolId: 'code.js_minify',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected fail');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('JsMinifyPage — locale parity', () => {
  it('every key the page reads exists', () => {
    const b = (toolsEn as Record<string, unknown>).js_minify as Record<string, unknown>;
    for (const k of [
      'title',
      'description',
      'code_label',
      'code_placeholder',
      'code_help',
      'mangle_label',
      'mangle_help',
      'compress_label',
      'compress_help',
      'ecma_label',
      'ecma_help',
      'run_cta',
      'code_aria',
      'download_cta',
      'original_chip',
      'minified_chip',
      'reduction_chip',
    ]) {
      expect(typeof b[k]).toBe('string');
    }
    const ecmaOpts = b.ecma_options as Record<string, unknown>;
    for (const opt of ['5', '2015', '2016', '2017', '2018', '2019', '2020']) {
      expect(typeof ecmaOpts[opt]).toBe('string');
    }
  });
});
