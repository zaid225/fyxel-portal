// Smoke tests for Compound Interest (math.compound_interest_calculator).
import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import CompoundInterestCalculatorPage from '@/pages/tools/math/compound-interest-calculator/CompoundInterestCalculatorPage';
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
const CAT: PublicCategory = { id: 'c', slug: 'math', name: 'Math', icon: 'Calc', description: '', sort_order: 40, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'math.compound_interest_calculator', slug: 'compound-interest-calculator', category_id: 'c', name: 'Compound Interest', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 40, is_active: true };
CAT.tools = [TOOL];
function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/math/compound-interest-calculator']}>
        <CompoundInterestCalculatorPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}
beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('CompoundInterestCalculatorPage', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['math.compound_interest_calculator']).toBeDefined(); });
  it('renders header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Compound Interest/i, level: 1 })).toBeInTheDocument();
  });
  it('produces a result on default inputs', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByTestId('ci-run'));
    await waitFor(() => expect(screen.getByTestId('ci-final')).toBeInTheDocument(), { timeout: 2000 });
  });
  it('runner returns ok=true', async () => {
    const { getRunner } = await import('@/lib/runners');
    const r = getRunner('math-runner');
    const result = await r!.run({ toolId: 'math.compound_interest_calculator', inputs: { principal: 1000, rate: 5, years: 10, compounds_per_year: 12 } });
    expect(result.ok).toBe(true);
  });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).compound_interest_calculator as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description']) expect(block).toHaveProperty(k);
  });
});
