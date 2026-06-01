import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import GlitchGeneratorPage from '@/pages/tools/css/glitch-generator/GlitchGeneratorPage';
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
  id: 'css.glitch_generator', slug: 'glitch-generator', category_id: 'cat_css',
  name: 'Glitch Generator', description_md: '.',
  input_type: 'css', output_type: 'css', plan_gate: 'free',
  metadata: null, sort_order: 54, is_active: true,
};
CAT.tools = [TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/css/glitch-generator']}>
        <GlitchGeneratorPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('GlitchGeneratorPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['css.glitch_generator']).toBeDefined();
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('css', 'glitch-generator')).not.toBeNull();
  });
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Glitch/i, level: 1 })).toBeInTheDocument();
  });
  it('runner-direct: returns CSS with keyframes', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('css-runner');
    const result = await runner!.run({ toolId: 'css.glitch_generator', inputs: { text: 'HELLO' } });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.css).toContain('@keyframes');
    expect(result.outputs.text).toBe('HELLO');
  });
  it('exposes locale leaf keys', () => {
    const block = (toolsEn as Record<string, unknown>).glitch_generator as Record<string, unknown>;
    for (const k of ['title', 'text_label', 'color_a_label', 'color_b_label', 'duration_label']) expect(block).toHaveProperty(k);
  });
});
