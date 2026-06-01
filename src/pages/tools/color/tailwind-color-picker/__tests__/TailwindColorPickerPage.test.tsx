// Smoke tests for TailwindColorPickerPage (TOOL-color.tailwind_color_picker).
import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import TailwindColorPickerPage from '@/pages/tools/color/tailwind-color-picker/TailwindColorPickerPage';
import { SHIPPED_TOOL_PAGES, getShippedToolPage } from '@/pages/tools/_shipped';
import { findShippedToolFallback } from '@/pages/tools/_shipped/fallback-manifest';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';
import toolsEn from '../../../../../../public/locales/en-US/tools.json';

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(ICU).use(initReactI18next).init({
    lng: 'en-US',
    fallbackLng: 'en-US',
    ns: ['tools'],
    defaultNS: 'tools',
    resources: { 'en-US': { tools: toolsEn } },
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });
  return i18n;
}

const FIXTURE_CATEGORY: PublicCategory = {
  id: 'cat_color',
  slug: 'color',
  name: 'Color',
  icon: 'Palette',
  description: 'Color tools.',
  sort_order: 50,
  is_active: true,
  metadata: null,
  tools: [],
};
const FIXTURE_TOOL: PublicTool = {
  id: 'color.tailwind_color_picker',
  slug: 'tailwind-color-picker',
  category_id: 'cat_color',
  name: 'Tailwind Color Picker',
  description_md: 'Tailwind palette.',
  input_type: 'form',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 100,
  is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/color/tailwind-color-picker']}>
        <TailwindColorPickerPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

describe('TailwindColorPickerPage — registry', () => {
  it('is registered + fallback resolves + prior color fallbacks no regression', () => {
    expect(SHIPPED_TOOL_PAGES['color.tailwind_color_picker']).toBeDefined();
    expect(getShippedToolPage('color.tailwind_color_picker')).toBeDefined();
    expect(findShippedToolFallback('color', 'tailwind-color-picker')).not.toBeNull();
    expect(findShippedToolFallback('color', 'color-converter')).not.toBeNull();
    expect(findShippedToolFallback('color', 'contrast-checker')).not.toBeNull();
  });
});

describe('TailwindColorPickerPage — runner contracts (direct)', () => {
  it('empty inputs return the palette array', async () => {
    const { colorConverterRunner } = await import('@/lib/runners/color-converter-runner');
    const result = await colorConverterRunner.run({
      toolId: 'color.tailwind_color_picker',
      inputs: {},
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    const palette = result.outputs.palette as Array<{ name: string; hex_500: string }>;
    expect(Array.isArray(palette)).toBe(true);
    expect(palette.length).toBeGreaterThanOrEqual(20);
    expect(palette.find((p) => p.name === 'blue')).toBeDefined();
  });

  it('name only returns all shades for that hue', async () => {
    const { colorConverterRunner } = await import('@/lib/runners/color-converter-runner');
    const result = await colorConverterRunner.run({
      toolId: 'color.tailwind_color_picker',
      inputs: { name: 'blue' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.name).toBe('blue');
    expect(result.outputs.shades).toBeDefined();
    expect(typeof (result.outputs.shades as Record<string, string>)['500']).toBe('string');
  });

  it('name + shade returns the exact color', async () => {
    const { colorConverterRunner } = await import('@/lib/runners/color-converter-runner');
    const result = await colorConverterRunner.run({
      toolId: 'color.tailwind_color_picker',
      inputs: { name: 'blue', shade: 500 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.name).toBe('blue');
    expect(result.outputs.shade).toBe(500);
    expect(typeof result.outputs.hex).toBe('string');
    expect(typeof result.outputs.rgb).toBe('string');
    expect(typeof result.outputs.hsl).toBe('string');
  });

  it('hex color returns nearest match', async () => {
    const { colorConverterRunner } = await import('@/lib/runners/color-converter-runner');
    const result = await colorConverterRunner.run({
      toolId: 'color.tailwind_color_picker',
      inputs: { color: '#3b82f6' }, // blue-500
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    const nearest = result.outputs.nearest as { name: string; shade: number };
    expect(nearest.name).toBe('blue');
    expect(nearest.shade).toBe(500);
  });

  it('unknown name → VALIDATION_FAILED', async () => {
    const { colorConverterRunner } = await import('@/lib/runners/color-converter-runner');
    const result = await colorConverterRunner.run({
      toolId: 'color.tailwind_color_picker',
      inputs: { name: 'nonexistent-hue' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected fail');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('TailwindColorPickerPage — render', () => {
  it('renders the lookup form with idle placeholder', async () => {
    renderPage();
    expect(
      await screen.findByTestId('tailwind-color-placeholder'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('tailwind-color-name')).toBeInTheDocument();
    expect(screen.getByTestId('tailwind-color-shade')).toBeInTheDocument();
    expect(screen.getByTestId('tailwind-color-hex')).toBeInTheDocument();
  });
});

describe('TailwindColorPickerPage — locale parity', () => {
  it('every key the page reads exists', () => {
    const b = (toolsEn as Record<string, unknown>).tailwind_color_picker as Record<string, unknown>;
    for (const k of [
      'title',
      'description',
      'lookup_heading',
      'name_label',
      'any_name',
      'shade_label',
      'any_shade',
      'hex_label',
      'help',
      'run_cta',
      'error_title',
      'palette_heading',
      'placeholder',
      'nearest_heading',
      'your_input',
      'nearest_match',
      'distance_chip',
    ]) {
      expect(typeof b[k]).toBe('string');
    }
  });
});
