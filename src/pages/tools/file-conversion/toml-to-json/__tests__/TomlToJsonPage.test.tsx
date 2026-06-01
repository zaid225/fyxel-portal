// Smoke tests for file_conversion.toml_to_json.
import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import TomlToJsonPage from '@/pages/tools/file-conversion/toml-to-json/TomlToJsonPage';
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
const CAT: PublicCategory = { id: 'c', slug: 'file-conversion', name: 'X', icon: 'Y', description: '', sort_order: 1, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'file_conversion.toml_to_json', slug: 'toml-to-json', category_id: 'c', name: 'TOML', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 1, is_active: true };
CAT.tools = [TOOL];
function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/file-conversion/toml-to-json']}>
        <TomlToJsonPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}
beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('TomlToJsonPage', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['file_conversion.toml_to_json']).toBeDefined(); });
  it('renders header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /TOML/i, level: 1 })).toBeInTheDocument();
  });
  it('runner returns ok=true', async () => {
    const { getRunner } = await import('@/lib/runners');
    const r = getRunner('file-conversion-runner');
    const result = await r!.run({ toolId: 'file_conversion.toml_to_json', inputs: { text: 'a = 1' } });
    expect(result.ok).toBe(true);
  });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).toml_to_json as Record<string, unknown>;
    expect(block).toBeDefined();
    expect(block).toHaveProperty('title');
  });
});
