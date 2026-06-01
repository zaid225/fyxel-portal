// Smoke tests for the CSV → HTML Table page (file_conversion.csv_to_html_table).
import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import CsvToHtmlTablePage from '@/pages/tools/file-conversion/csv-to-html-table/CsvToHtmlTablePage';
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
const TOOL: PublicTool = { id: 'file_conversion.csv_to_html_table', slug: 'csv-to-html-table', category_id: 'c', name: 'CSV to HTML Table', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 70, is_active: true };
CAT.tools = [TOOL];
function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/file-conversion/csv-to-html-table']}>
        <CsvToHtmlTablePage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}
beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('CsvToHtmlTablePage', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['file_conversion.csv_to_html_table']).toBeDefined(); });
  it('renders header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /HTML Table/i, level: 1 })).toBeInTheDocument();
  });
  it('converts CSV → HTML table', async () => {
    const user = userEvent.setup();
    renderPage();
    fireEvent.change(await screen.findByTestId('cht-csv') as HTMLTextAreaElement, {
      target: { value: 'name,role\nAda,admin\nLinus,user' },
    });
    await user.click(screen.getByTestId('cht-run'));
    await waitFor(() => expect(screen.getByTestId('cht-html')).toBeInTheDocument(), { timeout: 2000 });
    const html = screen.getByTestId('cht-html').textContent ?? '';
    expect(html).toMatch(/<table/);
    expect(html).toMatch(/<th/);
  });
  it('runner returns ok=true', async () => {
    const { getRunner } = await import('@/lib/runners');
    const r = getRunner('file-conversion-runner');
    const result = await r!.run({ toolId: 'file_conversion.csv_to_html_table', inputs: { csv: 'a,b\n1,2' } });
    expect(result.ok).toBe(true);
  });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).csv_to_html_table as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'csv_label', 'delimiter_label', 'class_label', 'header_label']) {
      expect(block).toHaveProperty(k);
    }
  });
});
