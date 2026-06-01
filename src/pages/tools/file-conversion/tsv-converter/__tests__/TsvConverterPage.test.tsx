// Smoke tests for the TSV Converter page (file_conversion.tsv_converter).
import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import TsvConverterPage from '@/pages/tools/file-conversion/tsv-converter/TsvConverterPage';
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
const CAT: PublicCategory = { id: 'c', slug: 'file-conversion', name: 'File Conversion', icon: 'FileCog', description: '', sort_order: 70, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'file_conversion.tsv_converter', slug: 'tsv-converter', category_id: 'c', name: 'TSV Converter', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 70, is_active: true };
CAT.tools = [TOOL];
function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/file-conversion/tsv-converter']}>
        <TsvConverterPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}
beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('TsvConverterPage', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['file_conversion.tsv_converter']).toBeDefined(); });
  it('renders header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /TSV/i, level: 1 })).toBeInTheDocument();
  });
  it('renders the TSV textarea', async () => {
    renderPage();
    expect(await screen.findByTestId('tsv-tsv')).toBeInTheDocument();
  });
  it('runner returns ok=true', async () => {
    const { getRunner } = await import('@/lib/runners');
    const r = getRunner('file-conversion-runner');
    const result = await r!.run({
      toolId: 'file_conversion.tsv_converter',
      inputs: { tsv: 'a\tb\n1\t2', target: 'csv' },
    });
    expect(result.ok).toBe(true);
  });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).tsv_converter as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'tsv_label', 'target_label', 'target_options', 'header_label']) {
      expect(block).toHaveProperty(k);
    }
  });
});
