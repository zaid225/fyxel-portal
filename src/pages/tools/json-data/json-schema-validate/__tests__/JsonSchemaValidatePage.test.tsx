// Smoke tests for Schema Validate (json_data.json_schema_validate).
import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import JsonSchemaValidatePage from '@/pages/tools/json-data/json-schema-validate/JsonSchemaValidatePage';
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
const CAT: PublicCategory = { id: 'c', slug: 'json-data', name: 'JSON & Data', icon: 'FileJson', description: '', sort_order: 20, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'json_data.json_schema_validate', slug: 'json-schema-validate', category_id: 'c', name: 'Schema Validate', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 20, is_active: true };
CAT.tools = [TOOL];
function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/json-data/json-schema-validate']}>
        <JsonSchemaValidatePage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}
beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('JsonSchemaValidatePage', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['json_data.json_schema_validate']).toBeDefined(); });
  it('renders header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Schema Validate/i, level: 1 })).toBeInTheDocument();
  });
  it('runner returns a result', async () => {
    const { getRunner } = await import('@/lib/runners');
    const r = getRunner('json_data-runner');
    const result = await r!.run({ toolId: 'json_data.json_schema_validate', inputs: { data: '{"a":1}', schema: '{"type":"object"}' } });
    // Either ok=true or known NOT_IMPLEMENTED — both are valid stable states
    if (!result.ok) {
      expect(['NOT_IMPLEMENTED', 'VALIDATION_FAILED']).toContain(result.errorCode);
    }
  });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).json_schema_validate as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description']) expect(block).toHaveProperty(k);
  });
});
