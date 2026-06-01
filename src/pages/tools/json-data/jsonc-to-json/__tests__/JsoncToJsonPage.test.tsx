import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import JsoncToJsonPage from '@/pages/tools/json-data/jsonc-to-json/JsoncToJsonPage';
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
  id: 'json_data.jsonc_to_json', slug: 'jsonc-to-json', category_id: 'cat_json_data',
  name: 'JSONC to JSON', description_md: 'Strip JSONC comments.',
  input_type: 'jsonc', output_type: 'json', plan_gate: 'free',
  metadata: null, sort_order: 14, is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/json-data/jsonc-to-json']}>
        <JsoncToJsonPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('JsoncToJsonPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['json_data.jsonc_to_json']).toBeDefined();
    expect(getShippedToolPage('json_data.jsonc_to_json')).toBeDefined();
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('json-data', 'jsonc-to-json')).not.toBeNull();
  });
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /JSONC to JSON/i, level: 1 })).toBeInTheDocument();
  });
  it('runner-direct: strips line comments + trailing commas', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('json_data-runner');
    const result = await runner!.run({
      toolId: 'json_data.jsonc_to_json',
      inputs: { jsonc: '// settings\n{\n  "tabSize": 2,\n}' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const text = result.outputs.text as string;
    expect(text).not.toContain('//');
    expect(text).toContain('"tabSize"');
    expect(text).toContain('2');
    // Trailing comma should have been stripped.
    expect(text).not.toMatch(/,\s*}/);
  });
  it('runner-direct: invalid after strip → VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('json_data-runner');
    const result = await runner!.run({
      toolId: 'json_data.jsonc_to_json',
      inputs: { jsonc: '{not valid even after comment strip' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
  it('exposes locale leaf keys', () => {
    const block = (toolsEn as Record<string, unknown>).jsonc_to_json as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'jsonc_label', 'help']) {
      expect(block).toHaveProperty(k);
    }
  });
});
