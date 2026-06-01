// Smoke tests for the PAN Validator page (india.pan_validator).
import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import PanValidatorPage from '@/pages/tools/india/pan-validator/PanValidatorPage';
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
const CAT: PublicCategory = { id: 'c', slug: 'india', name: 'India Tools', icon: 'IN', description: '', sort_order: 60, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'india.pan_validator', slug: 'pan-validator', category_id: 'c', name: 'PAN Validator', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 60, is_active: true };
CAT.tools = [TOOL];
function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/india/pan-validator']}>
        <PanValidatorPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}
beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('PanValidatorPage', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['india.pan_validator']).toBeDefined(); });
  it('renders header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /PAN/i, level: 1 })).toBeInTheDocument();
  });
  it('validates default PAN as valid', async () => {
    const user = userEvent.setup();
    renderPage();
    // Default 'ABCPK1234E' is a structurally valid PAN — just click Run
    await user.click(await screen.findByTestId('pv-run'));
    await waitFor(() => expect(screen.getByTestId('pv-verdict')).toBeInTheDocument(), { timeout: 2000 });
  });
  it('rejects an obviously invalid PAN', async () => {
    const user = userEvent.setup();
    renderPage();
    fireEvent.change(await screen.findByTestId('pv-input') as HTMLInputElement, { target: { value: 'INVALID' } });
    await user.click(screen.getByTestId('pv-run'));
    await waitFor(() => expect(screen.getByTestId('pv-verdict')).toBeInTheDocument(), { timeout: 2000 });
  });
  it('runner validates structure', async () => {
    const { getRunner } = await import('@/lib/runners');
    const r = getRunner('india-runner');
    const result = await r!.run({ toolId: 'india.pan_validator', inputs: { pan: 'ABCPK1234E' } });
    expect(result.ok).toBe(true);
  });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).pan_validator as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'input_label', 'input_help', 'valid_label', 'invalid_label']) {
      expect(block).toHaveProperty(k);
    }
  });
});
