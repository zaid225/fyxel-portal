import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import RgbToHexPage from '@/pages/tools/color/rgb-to-hex/RgbToHexPage';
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
  id: 'color.rgb_to_hex', slug: 'rgb-to-hex', category_id: 'cat_color',
  name: 'RGB to Hex', description_md: 'RGB → Hex.',
  input_type: 'color', output_type: 'color', plan_gate: 'free',
  metadata: null, sort_order: 41, is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/color/rgb-to-hex']}>
        <RgbToHexPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('RgbToHexPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['color.rgb_to_hex']).toBeDefined();
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('color', 'rgb-to-hex')).not.toBeNull();
  });
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /RGB to Hex/i, level: 1 })).toBeInTheDocument();
  });
  it('runner-direct: rgb() string → hex', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('color-converter-runner');
    const result = await runner!.run({
      toolId: 'color.rgb_to_hex',
      inputs: { rgb: 'rgb(59, 130, 246)' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(typeof result.outputs.hex).toBe('string');
    expect((result.outputs.hex as string).toLowerCase()).toContain('3b82f6');
  });
  it('runner-direct: bare comma-separated values → hex', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('color-converter-runner');
    const result = await runner!.run({
      toolId: 'color.rgb_to_hex',
      inputs: { rgb: '255, 255, 255' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect((result.outputs.hex as string).toLowerCase()).toMatch(/^#?(ffffff|ffffffff)$/);
  });
  it('runner-direct: unparseable input → VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('color-converter-runner');
    const result = await runner!.run({
      toolId: 'color.rgb_to_hex',
      inputs: { rgb: 'totally not rgb' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
  it('exposes locale leaf keys', () => {
    const block = (toolsEn as Record<string, unknown>).rgb_to_hex as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'rgb_label', 'help', 'copy_hex']) expect(block).toHaveProperty(k);
  });
});
