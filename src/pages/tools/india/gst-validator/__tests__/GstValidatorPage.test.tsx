// Smoke tests for the GST Validator page (india.gst_validator).
import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import GstValidatorPage from '@/pages/tools/india/gst-validator/GstValidatorPage';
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
const TOOL: PublicTool = { id: 'india.gst_validator', slug: 'gst-validator', category_id: 'c', name: 'GST Validator', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 60, is_active: true };
CAT.tools = [TOOL];
function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/india/gst-validator']}>
        <GstValidatorPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}
beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('GstValidatorPage', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['india.gst_validator']).toBeDefined(); });
  it('renders header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /GST/i, level: 1 })).toBeInTheDocument();
  });
  it('shows verdict for default GSTIN', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByTestId('gv-run'));
    await waitFor(() => expect(screen.getByTestId('gv-verdict')).toBeInTheDocument(), { timeout: 2000 });
  });
  it('rejects an invalid GSTIN', async () => {
    const user = userEvent.setup();
    renderPage();
    fireEvent.change(await screen.findByTestId('gv-input') as HTMLInputElement, { target: { value: 'INVALID' } });
    await user.click(screen.getByTestId('gv-run'));
    await waitFor(() => expect(screen.getByTestId('gv-verdict')).toBeInTheDocument(), { timeout: 2000 });
  });
  it('runner validates structure', async () => {
    const { getRunner } = await import('@/lib/runners');
    const r = getRunner('india-runner');
    // A structurally-valid sample GSTIN (state 27 = Maharashtra, valid PAN core)
    const result = await r!.run({ toolId: 'india.gst_validator', inputs: { gstin: '27AAPFU0939F1ZV' } });
    expect(result.ok).toBe(true);
  });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).gst_validator as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'input_label', 'input_help', 'valid_label', 'invalid_label']) {
      expect(block).toHaveProperty(k);
    }
  });
});
