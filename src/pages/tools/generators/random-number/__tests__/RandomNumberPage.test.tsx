import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';

import RandomNumberPage from '@/pages/tools/generators/random-number/RandomNumberPage';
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
const TOOL: PublicTool = { id: 'generators.random_number', slug: 'random-number', category_id: 'cat_generators', name: 'Random Number', description_md: '.', input_type: 'none', output_type: 'number', plan_gate: 'free', metadata: null, sort_order: 12, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/generators/random-number']}>
        <RandomNumberPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('RandomNumberPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['generators.random_number']).toBeDefined();
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('generators', 'random-number')).not.toBeNull();
  });
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Random Number/i, level: 1 })).toBeInTheDocument();
  });
  it('runner-direct: draws integers within range', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('random-data');
    const result = await runner!.run({ toolId: 'generators.random_number', inputs: { min: 1, max: 10, count: 5 } });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    const nums = result.outputs.numbers as number[];
    expect(nums).toHaveLength(5);
    for (const n of nums) {
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(10);
    }
  });
});
