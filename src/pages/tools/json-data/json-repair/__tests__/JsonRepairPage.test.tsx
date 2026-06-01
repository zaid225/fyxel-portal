import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import JsonRepairPage from '@/pages/tools/json-data/json-repair/JsonRepairPage';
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
  id: 'json_data.json_repair', slug: 'json-repair', category_id: 'cat_json_data',
  name: 'JSON Repair', description_md: 'Heuristic JSON fixer.',
  input_type: 'json', output_type: 'json', plan_gate: 'free',
  metadata: null, sort_order: 13, is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/json-data/json-repair']}>
        <JsonRepairPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('JsonRepairPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['json_data.json_repair']).toBeDefined();
    expect(getShippedToolPage('json_data.json_repair')).toBeDefined();
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('json-data', 'json-repair')).not.toBeNull();
  });
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /JSON Repair/i, level: 1 })).toBeInTheDocument();
  });
  it('runner-direct: repairs trailing commas + single quotes', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('json_data-runner');
    const result = await runner!.run({
      toolId: 'json_data.json_repair',
      inputs: { broken_json: "{'name':'Nexvert',}" },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.repaired).toBe(true);
    const text = result.outputs.text as string;
    expect(text).toContain('"name"');
    expect(text).toContain('"Nexvert"');
  });
  it('runner-direct: strict=true throws on unfixable input', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('json_data-runner');
    const result = await runner!.run({
      toolId: 'json_data.json_repair',
      inputs: { broken_json: 'totally unparseable @@##', strict: true },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
  it('exposes locale leaf keys', () => {
    const block = (toolsEn as Record<string, unknown>).json_repair as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'broken_label', 'help', 'status_repaired', 'status_partial']) {
      expect(block).toHaveProperty(k);
    }
  });
});
