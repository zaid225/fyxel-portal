import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';

import SvgBlobGeneratorPage from '@/pages/tools/svg/svg-blob-generator/SvgBlobGeneratorPage';
import { SHIPPED_TOOL_PAGES } from '@/pages/tools/_shipped';
import { findShippedToolFallback } from '@/pages/tools/_shipped/fallback-manifest';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';
import toolsEn from '../../../../../../public/locales/en-US/tools.json';

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(initReactI18next).init({
    lng: 'en-US', fallbackLng: 'en-US', ns: ['tools'], defaultNS: 'tools',
    resources: { 'en-US': { tools: toolsEn } },
    interpolation: { escapeValue: false }, react: { useSuspense: false },
  });
  return i18n;
}

const CAT: PublicCategory = { id: 'cat_svg', slug: 'svg', name: 'SVG', icon: 'Shapes', description: '.', sort_order: 60, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'svg.svg_blob_generator', slug: 'svg-blob-generator', category_id: 'cat_svg', name: 'SVG Blob Generator', description_md: '.', input_type: 'svg', output_type: 'svg', plan_gate: 'free', metadata: null, sort_order: 4, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/svg/svg-blob-generator']}>
        <SvgBlobGeneratorPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('SvgBlobGeneratorPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['svg.svg_blob_generator']).toBeDefined();
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('svg', 'svg-blob-generator')).not.toBeNull();
  });
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Blob/i, level: 1 })).toBeInTheDocument();
  });
  it('runner-direct: returns code + path', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('svg-client-runner');
    const result = await runner!.run({ toolId: 'svg.svg_blob_generator', inputs: { points: 8, randomness: 0.3, size: 200, seed: 'test', fill_color: '#7C3AED' } });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.code).toContain('<svg');
    expect(result.outputs.code).toContain('<path');
    expect(result.outputs.byte_size).toBeGreaterThan(0);
  });
});
