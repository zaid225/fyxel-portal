import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import ColorPickerPage from '@/pages/tools/color/color-picker/ColorPickerPage';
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
  id: 'color.color_picker', slug: 'color-picker', category_id: 'cat_color',
  name: 'Color Picker', description_md: '.',
  input_type: 'color', output_type: 'color', plan_gate: 'free',
  metadata: null, sort_order: 49, is_active: true,
};
CAT.tools = [TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/color/color-picker']}>
        <ColorPickerPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('ColorPickerPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['color.color_picker']).toBeDefined();
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('color', 'color-picker')).not.toBeNull();
  });
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Color Picker/i, level: 1 })).toBeInTheDocument();
  });
  it('runner-direct: hex input → describeColor with hex/rgb/hsl', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('color-converter-runner');
    const result = await runner!.run({ toolId: 'color.color_picker', inputs: { color: '#3b82f6' } });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(typeof result.outputs.hex).toBe('string');
    expect(typeof result.outputs.rgb).toBe('string');
    expect(typeof result.outputs.hsl).toBe('string');
  });
  it('runner-direct: empty color uses default (#3b82f6)', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('color-converter-runner');
    const result = await runner!.run({ toolId: 'color.color_picker', inputs: {} });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(typeof result.outputs.hex).toBe('string');
  });
  it('exposes locale leaf keys', () => {
    const block = (toolsEn as Record<string, unknown>).color_picker as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'color_label', 'help']) expect(block).toHaveProperty(k);
  });
});
