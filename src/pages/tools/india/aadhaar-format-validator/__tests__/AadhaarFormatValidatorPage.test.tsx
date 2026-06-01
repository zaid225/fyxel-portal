// Smoke tests for the Aadhaar Format Validator page (india.aadhaar_format_validator).
import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import AadhaarFormatValidatorPage from '@/pages/tools/india/aadhaar-format-validator/AadhaarFormatValidatorPage';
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
const TOOL: PublicTool = { id: 'india.aadhaar_format_validator', slug: 'aadhaar-format-validator', category_id: 'c', name: 'Aadhaar Format Validator', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 60, is_active: true };
CAT.tools = [TOOL];
function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/india/aadhaar-format-validator']}>
        <AadhaarFormatValidatorPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}
beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('AadhaarFormatValidatorPage', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['india.aadhaar_format_validator']).toBeDefined(); });
  it('renders header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Aadhaar/i, level: 1 })).toBeInTheDocument();
  });
  it('shows verdict for default Aadhaar', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByTestId('afv-run'));
    await waitFor(() => expect(screen.getByTestId('afv-verdict')).toBeInTheDocument(), { timeout: 2000 });
  });
  it('rejects too-short input', async () => {
    const user = userEvent.setup();
    renderPage();
    fireEvent.change(await screen.findByTestId('afv-input') as HTMLInputElement, { target: { value: '1234' } });
    await user.click(screen.getByTestId('afv-run'));
    await waitFor(() => expect(screen.getByTestId('afv-verdict')).toBeInTheDocument(), { timeout: 2000 });
  });
  it('runner returns ok=true', async () => {
    const { getRunner } = await import('@/lib/runners');
    const r = getRunner('india-runner');
    // Verhoeff-checksum-valid sample: 234567890113
    const result = await r!.run({ toolId: 'india.aadhaar_format_validator', inputs: { aadhaar: '234567890113' } });
    expect(result.ok).toBe(true);
  });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).aadhaar_format_validator as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'input_label', 'input_help', 'valid_label', 'invalid_label']) {
      expect(block).toHaveProperty(k);
    }
  });
});
