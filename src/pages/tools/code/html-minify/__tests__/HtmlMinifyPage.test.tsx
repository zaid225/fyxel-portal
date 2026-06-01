// Smoke tests for HtmlMinifyPage (TOOL-code.html_minify).
import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import HtmlMinifyPage from '@/pages/tools/code/html-minify/HtmlMinifyPage';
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
  id: 'code.html_minify',
  slug: 'html-minify',
  category_id: 'cat_code',
  name: 'HTML Minifier',
  description_md: 'Minify HTML.',
  input_type: 'textarea',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 11,
  is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/code/html-minify']}>
        <HtmlMinifyPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('HtmlMinifyPage — registry', () => {
  it('is registered + fallback resolves + prior code fallbacks no regression', () => {
    expect(SHIPPED_TOOL_PAGES['code.html_minify']).toBeDefined();
    expect(getShippedToolPage('code.html_minify')).toBeDefined();
    expect(findShippedToolFallback('code', 'html-minify')).not.toBeNull();
    expect(findShippedToolFallback('code', 'html-beautify')).not.toBeNull();
    expect(findShippedToolFallback('code', 'css-beautify')).not.toBeNull();
  });
});

describe('HtmlMinifyPage — render + happy path', () => {
  it('shows placeholder pre-run and minifies HTML on click', async () => {
    const user = userEvent.setup();
    renderPage();
    expect(
      await screen.findByRole('heading', { name: /HTML Minifier/i, level: 1 }),
    ).toBeInTheDocument();
    expect(screen.getByTestId('html-minify-output-placeholder')).toBeInTheDocument();

    const ta = (await screen.findByTestId('html-minify-html')) as HTMLTextAreaElement;
    fireEvent.change(ta, {
      target: { value: '<html>\n  <body>\n    <h1>Hi</h1>\n  </body>\n</html>' },
    });
    await user.click(screen.getByTestId('html-minify-run'));

    const out = await screen.findByTestId('html-minify-output');
    expect(out.textContent).toContain('<h1>Hi</h1>');
    expect(screen.getByTestId('html-minify-original-chip')).toBeInTheDocument();
    expect(screen.getByTestId('html-minify-minified-chip')).toBeInTheDocument();
    expect(screen.getByTestId('html-minify-reduction-chip')).toBeInTheDocument();
  });
});

describe('HtmlMinifyPage — runner contracts (direct)', () => {
  it('default run strips comments and collapses whitespace', async () => {
    const { codeFormatterRunner } = await import('@/lib/runners/code-formatter');
    const result = await codeFormatterRunner.run({
      toolId: 'code.html_minify',
      inputs: { html: '<!-- hi --><p>  one  </p>' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.code as string).not.toContain('<!--');
    expect(typeof result.outputs.byte_size).toBe('number');
    expect(typeof result.outputs.original_byte_size).toBe('number');
    expect(typeof result.outputs.reduction_pct).toBe('number');
  });

  it('keep_comments=true preserves <!-- --> blocks', async () => {
    const { codeFormatterRunner } = await import('@/lib/runners/code-formatter');
    const result = await codeFormatterRunner.run({
      toolId: 'code.html_minify',
      inputs: { html: '<!-- KEEP --><p>x</p>', keep_comments: true },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.code as string).toContain('KEEP');
  });

  it('missing html → VALIDATION_FAILED', async () => {
    const { codeFormatterRunner } = await import('@/lib/runners/code-formatter');
    const result = await codeFormatterRunner.run({
      toolId: 'code.html_minify',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected fail');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('HtmlMinifyPage — locale parity', () => {
  it('every key the page reads exists', () => {
    const b = (toolsEn as Record<string, unknown>).html_minify as Record<string, unknown>;
    for (const k of [
      'title',
      'description',
      'html_label',
      'html_placeholder',
      'html_help',
      'keep_comments_label',
      'keep_comments_help',
      'collapse_attrs_label',
      'collapse_attrs_help',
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
