import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import JsonFlattenPage from '@/pages/tools/json-data/json-flatten/JsonFlattenPage';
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
  id: 'json_data.json_flatten', slug: 'json-flatten', category_id: 'cat_json_data',
  name: 'JSON Flatten', description_md: 'Flatten JSON to dot-paths.',
  input_type: 'json', output_type: 'json', plan_gate: 'free',
  metadata: null, sort_order: 11, is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/json-data/json-flatten']}>
        <JsonFlattenPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('JsonFlattenPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['json_data.json_flatten']).toBeDefined();
    expect(getShippedToolPage('json_data.json_flatten')).toBeDefined();
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('json-data', 'json-flatten')).not.toBeNull();
  });
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /JSON Flatten/i, level: 1 })).toBeInTheDocument();
  });
  it('runner-direct: flattens nested object', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('json_data-runner');
    const result = await runner!.run({
      toolId: 'json_data.json_flatten',
      inputs: { json: '{"a":{"b":1}}' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const flat = result.outputs.flat as Record<string, unknown>;
    expect(flat['a.b']).toBe(1);
  });
  it('runner-direct: handles arrays with bracket notation', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('json_data-runner');
    const result = await runner!.run({
      toolId: 'json_data.json_flatten',
      inputs: { json: '{"items":[1,2]}' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const flat = result.outputs.flat as Record<string, unknown>;
    // Flatten uses bracket notation for array indices.
    expect(Object.keys(flat).some((k) => k.includes('items') && /\[0\]/.test(k))).toBe(true);
  });
  it('invalid JSON → VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('json_data-runner');
    const result = await runner!.run({
      toolId: 'json_data.json_flatten',
      inputs: { json: 'nope' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
  it('exposes locale leaf keys + ICU plural', () => {
    const block = (toolsEn as Record<string, unknown>).json_flatten as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'json_label', 'help', 'keys_chip', ]) {
      expect(block).toHaveProperty(k);
    }
  });
});
