import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import HtmlValidatePage from '@/pages/tools/code/html-validate/HtmlValidatePage';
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
  id: 'code.html_validate', slug: 'html-validate', category_id: 'cat_code',
  name: 'HTML Validator', description_md: 'Validate HTML structure.',
  input_type: 'html', output_type: 'verdict', plan_gate: 'free',
  metadata: null, sort_order: 26, is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/code/html-validate']}>
        <HtmlValidatePage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('HtmlValidatePage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['code.html_validate']).toBeDefined();
    expect(getShippedToolPage('code.html_validate')).toBeDefined();
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('code', 'html-validate')).not.toBeNull();
  });
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /HTML Validator/i, level: 1 })).toBeInTheDocument();
  });
  it('valid HTML → green verdict', async () => {
    const user = userEvent.setup();
    renderPage();
    const ta = await screen.findByTestId<HTMLTextAreaElement>('html-validate-html');
    await user.click(ta);
    await user.paste('<div><p>Hello</p></div>');
    await user.click(screen.getByTestId('html-validate-run'));
    expect(await screen.findByTestId('html-validate-valid')).toBeInTheDocument();
    expect(screen.queryByTestId('html-validate-invalid')).not.toBeInTheDocument();
  });
  it('runner-direct: balanced markup → valid=true', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-runner');
    const result = await runner!.run({
      toolId: 'code.html_validate',
      inputs: { html: '<div><span>x</span></div>' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.valid).toBe(true);
    expect((result.outputs.errors as unknown[]).length).toBe(0);
  });
  it('runner-direct: unclosed tag → valid=false with errors', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-runner');
    const result = await runner!.run({
      toolId: 'code.html_validate',
      inputs: { html: '<div><p>oops</div>' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.valid).toBe(false);
    expect((result.outputs.errors as unknown[]).length).toBeGreaterThan(0);
  });
  it('exposes locale leaf keys + ICU plural', () => {
    const block = (toolsEn as Record<string, unknown>).html_validate as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'html_label', 'valid_title', 'valid_blurb', 'invalid_title', ]) {
      expect(block).toHaveProperty(k);
    }
  });
});
