import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import TsvToJsonPage from '@/pages/tools/json-data/tsv-to-json/TsvToJsonPage';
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
  id: 'json_data.tsv_to_json', slug: 'tsv-to-json', category_id: 'cat_json_data',
  name: 'TSV to JSON', description_md: 'Convert TSV → JSON.',
  input_type: 'tsv', output_type: 'json', plan_gate: 'free',
  metadata: null, sort_order: 17, is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/json-data/tsv-to-json']}>
        <TsvToJsonPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('TsvToJsonPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['json_data.tsv_to_json']).toBeDefined();
    expect(getShippedToolPage('json_data.tsv_to_json')).toBeDefined();
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('json-data', 'tsv-to-json')).not.toBeNull();
  });
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /TSV to JSON/i, level: 1 })).toBeInTheDocument();
  });
  it('runner-direct: header on → array of objects', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('json_data-runner');
    const result = await runner!.run({
      toolId: 'json_data.tsv_to_json',
      inputs: { tsv: 'name\tage\nAlice\t30\nBob\t25' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.row_count).toBe(2);
    const data = result.outputs.json as Record<string, string>[];
    expect(data[0]).toEqual({ name: 'Alice', age: '30' });
    expect(data[1]).toEqual({ name: 'Bob', age: '25' });
  });
  it('runner-direct: header off → array of arrays', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('json_data-runner');
    const result = await runner!.run({
      toolId: 'json_data.tsv_to_json',
      inputs: { tsv: 'a\tb\nc\td', has_header: false },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const data = result.outputs.json as string[][];
    expect(data[0]).toEqual(['a', 'b']);
    expect(data[1]).toEqual(['c', 'd']);
  });
  it('exposes locale leaf keys + ICU plural', () => {
    const block = (toolsEn as Record<string, unknown>).tsv_to_json as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'tsv_label', 'has_header_label', 'has_header_help', 'rows_chip', ]) {
      expect(block).toHaveProperty(k);
    }
  });
});
