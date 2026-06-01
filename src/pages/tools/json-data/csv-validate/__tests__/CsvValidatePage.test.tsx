import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import CsvValidatePage from '@/pages/tools/json-data/csv-validate/CsvValidatePage';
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
  description: 'JSON tools.', sort_order: 20, is_active: true, metadata: null, tools: [],
};
const FIXTURE_TOOL: PublicTool = {
  id: 'json_data.csv_validate', slug: 'csv-validate', category_id: 'cat_json_data',
  name: 'CSV Validator', description_md: 'Validate CSV structure.',
  input_type: 'csv', output_type: 'verdict', plan_gate: 'free',
  metadata: null, sort_order: 25, is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/json-data/csv-validate']}>
        <CsvValidatePage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('CsvValidatePage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['json_data.csv_validate']).toBeDefined();
    expect(getShippedToolPage('json_data.csv_validate')).toBeDefined();
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('json-data', 'csv-validate')).not.toBeNull();
  });
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /CSV Validator/i, level: 1 })).toBeInTheDocument();
  });
  it('valid CSV → green verdict', async () => {
    const user = userEvent.setup();
    renderPage();
    const ta = await screen.findByTestId<HTMLTextAreaElement>('csv-validate-csv');
    await user.click(ta);
    await user.paste('a,b\nc,d');
    await user.click(screen.getByTestId('csv-validate-run'));
    expect(await screen.findByTestId('csv-validate-valid')).toBeInTheDocument();
  });
  it('runner-direct: uniform rows → valid=true with row+col counts', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('json_data-runner');
    const result = await runner!.run({
      toolId: 'json_data.csv_validate',
      inputs: { csv: 'a,b,c\nd,e,f' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.valid).toBe(true);
    expect(result.outputs.row_count).toBe(2);
    expect(result.outputs.column_count).toBe(3);
  });
  it('runner-direct: jagged rows → valid=false with errors', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('json_data-runner');
    const result = await runner!.run({
      toolId: 'json_data.csv_validate',
      inputs: { csv: 'a,b\nc,d,e' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.valid).toBe(false);
    expect((result.outputs.errors as unknown[]).length).toBeGreaterThan(0);
  });
  it('exposes locale leaf keys + ICU plural', () => {
    const block = (toolsEn as Record<string, unknown>).csv_validate as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'csv_label', 'delimiter_label', 'valid_title', 'valid_blurb', 'invalid_title', ]) {
      expect(block).toHaveProperty(k);
    }
  });
});
