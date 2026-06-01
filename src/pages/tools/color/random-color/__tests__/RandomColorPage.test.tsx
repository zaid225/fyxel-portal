import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import RandomColorPage from '@/pages/tools/color/random-color/RandomColorPage';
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
  id: 'color.random_color', slug: 'random-color', category_id: 'cat_color',
  name: 'Random Color', description_md: '.',
  input_type: 'none', output_type: 'palette', plan_gate: 'free',
  metadata: null, sort_order: 48, is_active: true,
};
CAT.tools = [TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/color/random-color']}>
        <RandomColorPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('RandomColorPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['color.random_color']).toBeDefined();
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('color', 'random-color')).not.toBeNull();
  });
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Random Color/i, level: 1 })).toBeInTheDocument();
  });
  it('runner-direct: count=3 yields 3 colors', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('random-data');
    const result = await runner!.run({ toolId: 'color.random_color', inputs: { count: 3, type: 'hex' } });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect((result.outputs.colors as string[]).length).toBe(3);
  });
  it('runner-direct: invalid type → VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('random-data');
    const result = await runner!.run({ toolId: 'color.random_color', inputs: { count: 1, type: 'cmyk' } });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
  it('exposes 3 type options', () => {
    const block = (toolsEn as Record<string, unknown>).random_color as Record<string, unknown>;
    expect(block).toBeDefined();
    const types = block.type_options as Record<string, string>;
    for (const t of ['hex', 'rgb', 'hsl']) expect(types).toHaveProperty(t);
  });
});
