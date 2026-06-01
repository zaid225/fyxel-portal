import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';

import RandomColorUtilityPage from '@/pages/tools/generators/random-color-utility/RandomColorUtilityPage';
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

const CAT: PublicCategory = { id: 'cat_generators', slug: 'generators', name: 'Generators', icon: 'Sparkles', description: '.', sort_order: 50, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'generators.random_color_utility', slug: 'random-color-utility', category_id: 'cat_generators', name: 'Random Color Utility', description_md: '.', input_type: 'none', output_type: 'json', plan_gate: 'free', metadata: null, sort_order: 10, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/generators/random-color-utility']}>
        <RandomColorUtilityPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('RandomColorUtilityPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['generators.random_color_utility']).toBeDefined();
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('generators', 'random-color-utility')).not.toBeNull();
  });
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Random Color/i, level: 1 })).toBeInTheDocument();
  });
});
