// Smoke tests for image.image_filters.
// Render-only — the handler depends on Canvas which doesn't run cleanly in jsdom.
import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import ImageFiltersPage from '@/pages/tools/image/image-filters/ImageFiltersPage';
import { SHIPPED_TOOL_PAGES } from '@/pages/tools/_shipped';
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
const CAT: PublicCategory = { id: 'c', slug: 'image', name: 'X', icon: 'Y', description: '', sort_order: 1, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'image.image_filters', slug: 'image-filters', category_id: 'c', name: 'Filters', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 1, is_active: true };
CAT.tools = [TOOL];
function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/image/image-filters']}>
        <ImageFiltersPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}
beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
  // Radix Slider depends on ResizeObserver, which jsdom doesn't implement.
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  }
});

describe('ImageFiltersPage', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['image.image_filters']).toBeDefined(); });
  it('renders the run button and all 8 filter sliders', () => {
    renderPage();
    expect(screen.getByTestId('ifilt-run')).toBeInTheDocument();
    for (const k of ['brightness', 'contrast', 'saturate', 'grayscale', 'sepia', 'invert', 'hue_rotate', 'blur']) {
      expect(screen.getByTestId(`ifilt-${k}`)).toBeInTheDocument();
    }
  });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).image_filters as Record<string, unknown>;
    expect(block).toBeDefined();
    expect(block).toHaveProperty('title');
    expect(block).toHaveProperty('controls');
  });
});
