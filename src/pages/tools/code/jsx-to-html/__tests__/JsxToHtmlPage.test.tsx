import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import JsxToHtmlPage from '@/pages/tools/code/jsx-to-html/JsxToHtmlPage';
import { SHIPPED_TOOL_PAGES, getShippedToolPage } from '@/pages/tools/_shipped';
import { findShippedToolFallback } from '@/pages/tools/_shipped/fallback-manifest';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';
import toolsEn from '../../../../../../public/locales/en-US/tools.json';

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(ICU).use(initReactI18next).init({
    lng: 'en-US', fallbackLng: 'en-US', ns: ['tools'], defaultNS: 'tools',
    resources: { 'en-US': { tools: toolsEn } },
    interpolation: { escapeValue: false }, react: { useSuspense: false },
  });
  return i18n;
}

const FIXTURE_CATEGORY: PublicCategory = {
  id: 'cat_code', slug: 'code', name: 'Code & Dev Tools', icon: 'Code',
  description: 'Dev tools.', sort_order: 30, is_active: true, metadata: null, tools: [],
};
const FIXTURE_TOOL: PublicTool = {
  id: 'code.jsx_to_html', slug: 'jsx-to-html', category_id: 'cat_code',
  name: 'JSX to HTML', description_md: 'JSX → HTML.',
  input_type: 'jsx', output_type: 'html', plan_gate: 'free',
  metadata: null, sort_order: 22, is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/code/jsx-to-html']}>
        <JsxToHtmlPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('JsxToHtmlPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['code.jsx_to_html']).toBeDefined();
    expect(getShippedToolPage('code.jsx_to_html')).toBeDefined();
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('code', 'jsx-to-html')).not.toBeNull();
  });
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /JSX to HTML/i, level: 1 })).toBeInTheDocument();
  });
  it('runner-direct: rewrites className→class and htmlFor→for', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-runner');
    const result = await runner!.run({
      toolId: 'code.jsx_to_html',
      inputs: { jsx: '<label htmlFor="x" className="btn">Hi</label>' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const html = result.outputs.html as string;
    expect(html).toContain('class=');
    expect(html).toContain('for=');
    expect(html).not.toContain('className');
    expect(html).not.toContain('htmlFor');
  });
  it('missing jsx → VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-runner');
    // @ts-expect-error — exercise requireString
    const result = await runner!.run({ toolId: 'code.jsx_to_html', inputs: {} });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
  it('exposes locale leaf keys', () => {
    const block = (toolsEn as Record<string, unknown>).jsx_to_html as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'jsx_label', 'help']) expect(block).toHaveProperty(k);
  });
});
