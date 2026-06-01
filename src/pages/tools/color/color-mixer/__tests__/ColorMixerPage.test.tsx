import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import ColorMixerPage from '@/pages/tools/color/color-mixer/ColorMixerPage';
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

const CAT: PublicCategory = {
  id: 'cat_color', slug: 'color', name: 'Color', icon: 'Palette',
  description: '.', sort_order: 50, is_active: true, metadata: null, tools: [],
};
const TOOL: PublicTool = {
  id: 'color.color_mixer', slug: 'color-mixer', category_id: 'cat_color',
  name: 'Color Mixer', description_md: '.',
  input_type: 'color', output_type: 'color', plan_gate: 'free',
  metadata: null, sort_order: 46, is_active: true,
};
CAT.tools = [TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/color/color-mixer']}>
        <ColorMixerPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('ColorMixerPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['color.color_mixer']).toBeDefined();
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('color', 'color-mixer')).not.toBeNull();
  });
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Color Mixer/i, level: 1 })).toBeInTheDocument();
  });
  it('runner-direct: 50/50 mix of black + white in RGB → mid grey', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('color-converter-runner');
    const result = await runner!.run({
      toolId: 'color.color_mixer',
      inputs: { color1: '#000', color2: '#fff', ratio: 0.5, mode: 'rgb' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    // Mid grey hex (~127 or 128)
    expect((result.outputs.hex as string).toLowerCase()).toMatch(/#(7f|80)(7f|80)(7f|80)/);
  });
  it('exposes 2 mode options', () => {
    const block = (toolsEn as Record<string, unknown>).color_mixer as Record<string, unknown>;
    expect(block).toBeDefined();
    const modes = block.mode_options as Record<string, string>;
    for (const m of ['rgb', 'hsl']) expect(modes).toHaveProperty(m);
  });
});
