import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import PatternGeneratorPage from '@/pages/tools/css/pattern-generator/PatternGeneratorPage';
import { SHIPPED_TOOL_PAGES } from '@/pages/tools/_shipped';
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

const CAT: PublicCategory = {
  id: 'cat_css', slug: 'css', name: 'CSS', icon: 'Square',
  description: '.', sort_order: 60, is_active: true, metadata: null, tools: [],
};
const TOOL: PublicTool = {
  id: 'css.pattern_generator', slug: 'pattern-generator', category_id: 'cat_css',
  name: 'Pattern Generator', description_md: '.',
  input_type: 'css', output_type: 'css', plan_gate: 'free',
  metadata: null, sort_order: 53, is_active: true,
};
CAT.tools = [TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/css/pattern-generator']}>
        <PatternGeneratorPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('PatternGeneratorPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['css.pattern_generator']).toBeDefined();
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('css', 'pattern-generator')).not.toBeNull();
  });
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Pattern Generator/i, level: 1 })).toBeInTheDocument();
  });
  it('runner-direct: stripes pattern returns background-image', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('css-runner');
    const result = await runner!.run({ toolId: 'css.pattern_generator', inputs: { pattern: 'stripes', color_a: '#fff', color_b: '#000', size: 20 } });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.css).toContain('background-image');
    expect(result.outputs.pattern).toBe('stripes');
  });
  it('runner-direct: invalid pattern → VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('css-runner');
    const result = await runner!.run({ toolId: 'css.pattern_generator', inputs: { pattern: 'kaleidoscope' } });
    expect(result.ok).toBe(false);
  });
  it('exposes 5 pattern options', () => {
    const block = (toolsEn as Record<string, unknown>).pattern_generator as Record<string, unknown>;
    const opts = block.pattern_options as Record<string, string>;
    for (const p of ['stripes', 'checkered', 'dots', 'grid', 'diagonal']) expect(opts).toHaveProperty(p);
  });
});
