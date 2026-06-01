import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import ColorPalettePage from '@/pages/tools/color/color-palette/ColorPalettePage';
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
  id: 'color.color_palette', slug: 'color-palette', category_id: 'cat_color',
  name: 'Color Palette', description_md: '.',
  input_type: 'color', output_type: 'palette', plan_gate: 'free',
  metadata: null, sort_order: 44, is_active: true,
};
CAT.tools = [TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/color/color-palette']}>
        <ColorPalettePage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('ColorPalettePage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['color.color_palette']).toBeDefined();
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('color', 'color-palette')).not.toBeNull();
  });
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Color Palette/i, level: 1 })).toBeInTheDocument();
  });
  it('runner-direct: triadic returns 3 swatches', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('color-converter-runner');
    const result = await runner!.run({ toolId: 'color.color_palette', inputs: { color: '#3b82f6', scheme: 'triadic', count: 3 } });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect((result.outputs.palette as string[]).length).toBe(3);
  });
  it('exposes 6 scheme options + count keys', () => {
    const block = (toolsEn as Record<string, unknown>).color_palette as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'color_label', 'scheme_label', 'scheme_options', 'count_label']) expect(block).toHaveProperty(k);
    const schemes = block.scheme_options as Record<string, string>;
    for (const s of ['complementary', 'analogous', 'triadic', 'tetradic', 'split-complementary', 'monochromatic']) expect(schemes).toHaveProperty(s);
  });
});
