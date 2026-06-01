import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import CsvFormatPage from '@/pages/tools/json-data/csv-format/CsvFormatPage';
import { SHIPPED_TOOL_PAGES, getShippedToolPage } from '@/pages/tools/_shipped';
import { findShippedToolFallback } from '@/pages/tools/_shipped/fallback-manifest';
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

const FIXTURE_CATEGORY: PublicCategory = {
  id: 'cat_json_data', slug: 'json-data', name: 'JSON / Data', icon: 'Braces',
  description: 'JSON tools.', sort_order: 20,
  is_active: true, metadata: null, tools: [],
};
const FIXTURE_TOOL: PublicTool = {
  id: 'json_data.csv_format', slug: 'csv-format', category_id: 'cat_json_data',
  name: 'CSV Format', description_md: 'Align CSV columns.',
  input_type: 'csv', output_type: 'csv', plan_gate: 'free',
  metadata: null, sort_order: 15, is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/json-data/csv-format']}>
        <CsvFormatPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('CsvFormatPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['json_data.csv_format']).toBeDefined();
    expect(getShippedToolPage('json_data.csv_format')).toBeDefined();
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('json-data', 'csv-format')).not.toBeNull();
  });
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /CSV Format/i, level: 1 })).toBeInTheDocument();
  });
  it('runner-direct: pads cells to column width', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('json_data-runner');
    const result = await runner!.run({
      toolId: 'json_data.csv_format',
      inputs: { csv: 'name,age\nAlice,30\nBob,25' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const text = result.outputs.text as string;
    const lines = text.split('\n');
    // All lines should share the same width once padded.
    expect(lines.length).toBe(3);
    expect(lines[0]!.length).toBe(lines[1]!.length);
    expect(lines[1]!.length).toBe(lines[2]!.length);
  });
  it('runner-direct: tab delimiter via literal "\\t"', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('json_data-runner');
    const result = await runner!.run({
      toolId: 'json_data.csv_format',
      inputs: { csv: 'a\tb\nc\td', delimiter: '\\t' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect((result.outputs.text as string).split('\n').length).toBe(2);
  });
  it('exposes locale leaf keys', () => {
    const block = (toolsEn as Record<string, unknown>).csv_format as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'csv_label', 'delimiter_label', 'delimiter_help']) {
      expect(block).toHaveProperty(k);
    }
  });
});
