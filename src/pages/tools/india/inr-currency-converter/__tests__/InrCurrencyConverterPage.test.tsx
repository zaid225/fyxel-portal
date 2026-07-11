// Tests for india.inr_currency_converter: registration/locale smoke +
// schema-driven amount validation (Task C-FE-net-india) + structured output
// rendering (converted amount prominently + rate + as_of date).
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

const { mockRun } = vi.hoisted(() => ({ mockRun: vi.fn() }));
vi.mock('@/lib/runners/proxy-runner', () => ({ proxyRunner: { run: mockRun } }));

import InrCurrencyConverterPage from '@/pages/tools/india/inr-currency-converter/InrCurrencyConverterPage';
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
const CAT: PublicCategory = { id: 'c', slug: 'india', name: 'india', icon: 'X', description: '', sort_order: 1, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'india.inr_currency_converter', slug: 'inr-currency-converter', category_id: 'c', name: 'Inr Currency Converter', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 1, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/india/inr-currency-converter']}>
        <InrCurrencyConverterPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});
beforeEach(() => { mockRun.mockReset(); });

describe('InrCurrencyConverterPage', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['india.inr_currency_converter']).toBeDefined(); });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).inr_currency_converter as Record<string, unknown>;
    expect(block).toBeDefined();
    expect(block).toHaveProperty('title');
  });
});

describe('InrCurrencyConverterPage — validation', () => {
  it('enables Run for the default amount', async () => {
    renderPage();
    expect(await screen.findByTestId('icc-run')).toBeEnabled();
    expect(screen.queryByTestId('icc-a-error')).not.toBeInTheDocument();
  });

  it('shows an inline error and keeps Run disabled for a zero/negative amount', async () => {
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('icc-a');
    await user.clear(input);
    await user.type(input, '0');
    await waitFor(() => {
      expect(screen.getByTestId('icc-a-error')).toBeInTheDocument();
    });
    expect(screen.getByTestId('icc-run')).toBeDisabled();
  });

  it('clears the error and re-enables Run for a valid positive amount', async () => {
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('icc-a');
    await user.clear(input);
    await user.type(input, '0');
    await waitFor(() => expect(screen.getByTestId('icc-run')).toBeDisabled());
    await user.clear(input);
    await user.type(input, '500');
    await waitFor(() => expect(screen.getByTestId('icc-run')).toBeEnabled());
    expect(screen.queryByTestId('icc-a-error')).not.toBeInTheDocument();
  });
});

describe('InrCurrencyConverterPage — structured output', () => {
  it('submits the coerced numeric amount and renders the converted amount, rate, and as_of date', async () => {
    mockRun.mockResolvedValue({
      ok: true,
      outputs: { amount: 1000, from: 'INR', to: 'USD', rate: 0.012, converted: 12, as_of: '2026-07-11T00:00:00Z' },
      errorCode: null, errorMessage: null, durationMs: 5,
    });
    const user = userEvent.setup();
    renderPage();
    await screen.findByTestId('icc-a');
    await waitFor(() => expect(screen.getByTestId('icc-run')).toBeEnabled());
    await user.click(screen.getByTestId('icc-run'));

    await waitFor(() => {
      expect(mockRun).toHaveBeenCalledWith(expect.objectContaining({
        inputs: { amount: 1000, from: 'INR', to: 'USD' },
      }));
    });
    expect(await screen.findByTestId('icc-out')).toHaveTextContent('12');
    expect(screen.getByTestId('icc-out')).toHaveTextContent('USD');
    expect(screen.getByTestId('icc-rate')).toHaveTextContent('0.012000');
    expect(screen.getByTestId('icc-as-of')).toHaveTextContent('2026-07-11');
  });
});
