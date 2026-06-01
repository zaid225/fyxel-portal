// Smoke tests for FontPairFinderPage (TOOL-color.font_pair_finder).
import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import FontPairFinderPage from '@/pages/tools/color/font-pair-finder/FontPairFinderPage';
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
  id: 'color.font_pair_finder',
  slug: 'font-pair-finder',
  category_id: 'cat_color',
  name: 'Google Fonts Pair Finder',
  description_md: 'Font pairs.',
  input_type: 'form',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 101,
  is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/color/font-pair-finder']}>
        <FontPairFinderPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

describe('FontPairFinderPage — registry', () => {
  it('is registered + fallback resolves + prior color fallbacks no regression', () => {
    expect(SHIPPED_TOOL_PAGES['color.font_pair_finder']).toBeDefined();
    expect(getShippedToolPage('color.font_pair_finder')).toBeDefined();
    expect(findShippedToolFallback('color', 'font-pair-finder')).not.toBeNull();
    expect(findShippedToolFallback('color', 'tailwind-color-picker')).not.toBeNull();
    expect(findShippedToolFallback('color', 'color-converter')).not.toBeNull();
  });
});

describe('FontPairFinderPage — runner contracts (direct)', () => {
  it('empty inputs return the full pairs array + count', async () => {
    const { colorConverterRunner } = await import('@/lib/runners/color-converter-runner');
    const result = await colorConverterRunner.run({
      toolId: 'color.font_pair_finder',
      inputs: {},
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(Array.isArray(result.outputs.pairs)).toBe(true);
    expect((result.outputs.pairs as unknown[]).length).toBeGreaterThan(5);
    expect(typeof result.outputs.count).toBe('number');
  });

  it('style=serif filters down to serif-style pairs', async () => {
    const { colorConverterRunner } = await import('@/lib/runners/color-converter-runner');
    const result = await colorConverterRunner.run({
      toolId: 'color.font_pair_finder',
      inputs: { style: 'serif' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    const pairs = result.outputs.pairs as Array<{ style: string }>;
    expect(pairs.every((p) => p.style === 'serif')).toBe(true);
  });

  it('font substring filter narrows the results', async () => {
    const { colorConverterRunner } = await import('@/lib/runners/color-converter-runner');
    const result = await colorConverterRunner.run({
      toolId: 'color.font_pair_finder',
      inputs: { font: 'inter' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    const pairs = result.outputs.pairs as Array<{ heading: string; body: string }>;
    // Every result must mention 'inter' in heading OR body.
    expect(pairs.every((p) =>
      p.heading.toLowerCase().includes('inter') || p.body.toLowerCase().includes('inter'),
    )).toBe(true);
  });

  it('unknown style → VALIDATION_FAILED', async () => {
    const { colorConverterRunner } = await import('@/lib/runners/color-converter-runner');
    const result = await colorConverterRunner.run({
      toolId: 'color.font_pair_finder',
      inputs: { style: 'pixelart' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected fail');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('FontPairFinderPage — render', () => {
  it('auto-loads the catalog on first paint', async () => {
    renderPage();
    await waitFor(
      () => {
        expect(screen.getByTestId('font-pair-row-0')).toBeInTheDocument();
      },
      { timeout: 4000 },
    );
    expect(screen.getByTestId('font-pair-heading-0')).toBeInTheDocument();
    expect(screen.getByTestId('font-pair-body-0')).toBeInTheDocument();
  });
});

describe('FontPairFinderPage — locale parity', () => {
  it('every key the page reads exists', () => {
    const b = (toolsEn as Record<string, unknown>).font_pair_finder as Record<string, unknown>;
    for (const k of [
      'title',
      'description',
      'filter_heading',
      'style_label',
      'any_style',
      'font_label',
      'font_placeholder',
      'run_cta',
      'reset_cta',
      'error_title',
      'results_heading',
      'no_results',
    ]) {
      expect(typeof b[k]).toBe('string');
    }
    const styleOpts = b.style_options as Record<string, unknown>;
    for (const opt of ['serif', 'sans', 'display', 'mono']) {
      expect(typeof styleOpts[opt]).toBe('string');
    }
  });
});
