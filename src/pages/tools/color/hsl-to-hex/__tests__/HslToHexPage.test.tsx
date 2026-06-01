import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import HslToHexPage from '@/pages/tools/color/hsl-to-hex/HslToHexPage';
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
  id: 'color.hsl_to_hex', slug: 'hsl-to-hex', category_id: 'cat_color',
  name: 'HSL to Hex', description_md: '.',
  input_type: 'color', output_type: 'color', plan_gate: 'free',
  metadata: null, sort_order: 43, is_active: true,
};
CAT.tools = [TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/color/hsl-to-hex']}>
        <HslToHexPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('HslToHexPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['color.hsl_to_hex']).toBeDefined();
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('color', 'hsl-to-hex')).not.toBeNull();
  });
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /HSL to Hex/i, level: 1 })).toBeInTheDocument();
  });
  it('runner-direct: hsl() string → hex', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('color-converter-runner');
    const result = await runner!.run({ toolId: 'color.hsl_to_hex', inputs: { hsl: 'hsl(0, 0%, 100%)' } });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect((result.outputs.hex as string).toLowerCase()).toBe('#ffffff');
  });
  it('runner-direct: object form { h, s, l }', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('color-converter-runner');
    const result = await runner!.run({ toolId: 'color.hsl_to_hex', inputs: { h: 0, s: 0, l: 0 } });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect((result.outputs.hex as string).toLowerCase()).toBe('#000000');
  });
  it('exposes locale leaf keys', () => {
    const block = (toolsEn as Record<string, unknown>).hsl_to_hex as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'hsl_label', 'help', 'copy_hex']) expect(block).toHaveProperty(k);
  });
});
