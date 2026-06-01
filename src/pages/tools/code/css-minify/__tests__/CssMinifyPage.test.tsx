// Smoke tests for CssMinifyPage (TOOL-code.css_minify).
import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import CssMinifyPage from '@/pages/tools/code/css-minify/CssMinifyPage';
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
  id: 'code.css_minify',
  slug: 'css-minify',
  category_id: 'cat_code',
  name: 'CSS Minifier',
  description_md: 'Minify CSS.',
  input_type: 'textarea',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 12,
  is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/code/css-minify']}>
        <CssMinifyPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('CssMinifyPage — registry', () => {
  it('is registered + fallback resolves + prior fallbacks no regression', () => {
    expect(SHIPPED_TOOL_PAGES['code.css_minify']).toBeDefined();
    expect(getShippedToolPage('code.css_minify')).toBeDefined();
    expect(findShippedToolFallback('code', 'css-minify')).not.toBeNull();
    expect(findShippedToolFallback('code', 'css-beautify')).not.toBeNull();
    expect(findShippedToolFallback('code', 'html-minify')).not.toBeNull();
  });
});

describe('CssMinifyPage — render + happy path', () => {
  it('shows placeholder pre-run and minifies CSS on click', async () => {
    const user = userEvent.setup();
    renderPage();
    expect(
      await screen.findByRole('heading', { name: /CSS Minifier/i, level: 1 }),
    ).toBeInTheDocument();
    expect(screen.getByTestId('css-minify-output-placeholder')).toBeInTheDocument();

    const ta = (await screen.findByTestId('css-minify-css')) as HTMLTextAreaElement;
    fireEvent.change(ta, {
      target: { value: '.x {\n  color: red;\n  padding: 0px;\n}\n' },
    });
    await user.click(screen.getByTestId('css-minify-run'));

    const out = await screen.findByTestId('css-minify-output');
    expect(out.textContent).toContain('.x{');
    // Default elide_zero_units=true → 0px collapses to 0.
    expect(out.textContent).toMatch(/padding:0[^p]/);
    expect(screen.getByTestId('css-minify-original-chip')).toBeInTheDocument();
    expect(screen.getByTestId('css-minify-minified-chip')).toBeInTheDocument();
  });
});

describe('CssMinifyPage — runner contracts (direct)', () => {
  it('default elide_zero_units=true collapses 0px → 0', async () => {
    const { codeFormatterRunner } = await import('@/lib/runners/code-formatter');
    const result = await codeFormatterRunner.run({
      toolId: 'code.css_minify',
      inputs: { css: 'a { margin: 0px; }' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.code as string).toContain('margin:0');
    expect(result.outputs.code as string).not.toContain('0px');
  });

  it('elide_zero_units=false preserves 0px', async () => {
    const { codeFormatterRunner } = await import('@/lib/runners/code-formatter');
    const result = await codeFormatterRunner.run({
      toolId: 'code.css_minify',
      inputs: { css: 'a { margin: 0px; }', elide_zero_units: false },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.code as string).toContain('0px');
  });

  it('missing css → VALIDATION_FAILED', async () => {
    const { codeFormatterRunner } = await import('@/lib/runners/code-formatter');
    const result = await codeFormatterRunner.run({
      toolId: 'code.css_minify',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected fail');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('CssMinifyPage — locale parity', () => {
  it('every key the page reads exists', () => {
    const b = (toolsEn as Record<string, unknown>).css_minify as Record<string, unknown>;
    for (const k of [
      'title',
      'description',
      'css_label',
      'css_placeholder',
      'css_help',
      'keep_comments_label',
      'keep_comments_help',
      'elide_zero_label',
      'elide_zero_help',
      'run_cta',
      'code_aria',
      'download_cta',
      'original_chip',
      'minified_chip',
      'reduction_chip',
    ]) {
      expect(typeof b[k]).toBe('string');
    }
  });
});
