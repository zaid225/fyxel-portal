// Smoke tests for Credit Card Validator (encoding_security.credit_card_validator).
import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import CreditCardValidatorPage from '@/pages/tools/encoding-security/credit-card-validator/CreditCardValidatorPage';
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
const CAT: PublicCategory = { id: 'c', slug: 'encoding-security', name: 'ES', icon: 'Lock', description: '', sort_order: 50, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'encoding_security.credit_card_validator', slug: 'credit-card-validator', category_id: 'c', name: 'Credit Card Validator', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 50, is_active: true };
CAT.tools = [TOOL];
function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/encoding-security/credit-card-validator']}>
        <CreditCardValidatorPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}
beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('CreditCardValidatorPage', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['encoding_security.credit_card_validator']).toBeDefined(); });
  it('renders header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Credit Card/i, level: 1 })).toBeInTheDocument();
  });
  it('validates a Luhn-valid Visa test number', async () => {
    const user = userEvent.setup();
    renderPage();
    // 4532015112830366 is Luhn-valid Visa (test card)
    fireEvent.change(await screen.findByTestId('cc-number') as HTMLInputElement, { target: { value: '4532015112830366' } });
    await user.click(screen.getByTestId('cc-run'));
    await waitFor(() => expect(screen.getByTestId('cc-verdict')).toBeInTheDocument(), { timeout: 2000 });
    expect(screen.getByTestId('cc-verdict').getAttribute('data-valid')).toBe('true');
  });
  it('runner returns is_valid for a Luhn-valid number', async () => {
    const { getRunner } = await import('@/lib/runners');
    const r = getRunner('encoding_security-runner');
    const result = await r!.run({ toolId: 'encoding_security.credit_card_validator', inputs: { number: '4532015112830366' } });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.valid).toBe(true);
  });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).credit_card_validator as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description']) expect(block).toHaveProperty(k);
  });
});
