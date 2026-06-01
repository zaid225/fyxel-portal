// Smoke tests for the JSON → HTML Table page (file_conversion.json_to_html_table).
import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import JsonToHtmlTablePage from '@/pages/tools/file-conversion/json-to-html-table/JsonToHtmlTablePage';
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
const TOOL: PublicTool = { id: 'file_conversion.json_to_html_table', slug: 'json-to-html-table', category_id: 'c', name: 'JSON to HTML Table', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 70, is_active: true };
CAT.tools = [TOOL];
function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/file-conversion/json-to-html-table']}>
        <JsonToHtmlTablePage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}
beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('JsonToHtmlTablePage', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['file_conversion.json_to_html_table']).toBeDefined(); });
  it('renders header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /HTML Table/i, level: 1 })).toBeInTheDocument();
  });
  it('runner returns ok=true for valid JSON array', async () => {
    const { getRunner } = await import('@/lib/runners');
    const r = getRunner('file-conversion-runner');
    const result = await r!.run({ toolId: 'file_conversion.json_to_html_table', inputs: { json: '[{"a":1,"b":2}]' } });
    expect(result.ok).toBe(true);
  });
  it('runner VALIDATION_FAILED on invalid JSON', async () => {
    const { getRunner } = await import('@/lib/runners');
    const r = getRunner('file-conversion-runner');
    const result = await r!.run({ toolId: 'file_conversion.json_to_html_table', inputs: { json: '[not json' } });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).json_to_html_table as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'json_label', 'json_help', 'class_label']) {
      expect(block).toHaveProperty(k);
    }
  });
});
