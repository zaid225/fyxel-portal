import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import HexToRgbPage from '@/pages/tools/color/hex-to-rgb/HexToRgbPage';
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
  id: 'cat_color', slug: 'color', name: 'Color', icon: 'Palette',
  description: 'Color tools.', sort_order: 50, is_active: true, metadata: null, tools: [],
};
const FIXTURE_TOOL: PublicTool = {
  id: 'color.hex_to_rgb', slug: 'hex-to-rgb', category_id: 'cat_color',
  name: 'Hex to RGB', description_md: 'Hex → RGB.',
  input_type: 'color', output_type: 'color', plan_gate: 'free',
  metadata: null, sort_order: 40, is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/color/hex-to-rgb']}>
        <HexToRgbPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('HexToRgbPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['color.hex_to_rgb']).toBeDefined();
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('color', 'hex-to-rgb')).not.toBeNull();
  });
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Hex to RGB/i, level: 1 })).toBeInTheDocument();
  });
  it('runner-direct: 6-digit hex → r/g/b channels', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('color-converter-runner');
    const result = await runner!.run({
      toolId: 'color.hex_to_rgb',
      inputs: { hex: '#3b82f6' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.r).toBe(59);
    expect(result.outputs.g).toBe(130);
    expect(result.outputs.b).toBe(246);
    expect(typeof result.outputs.rgb).toBe('string');
  });
  it('runner-direct: 3-digit shorthand expands', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('color-converter-runner');
    const result = await runner!.run({
      toolId: 'color.hex_to_rgb',
      inputs: { hex: '#fff' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.r).toBe(255);
    expect(result.outputs.g).toBe(255);
    expect(result.outputs.b).toBe(255);
  });
  it('exposes locale leaf keys', () => {
    const block = (toolsEn as Record<string, unknown>).hex_to_rgb as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'hex_label', 'help', 'copy_rgb']) expect(block).toHaveProperty(k);
  });
});
