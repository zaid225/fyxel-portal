import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';

import JsonToPythonPage from '@/pages/tools/code/json-to-python/JsonToPythonPage';
import { SHIPPED_TOOL_PAGES } from '@/pages/tools/_shipped';
import { findShippedToolFallback } from '@/pages/tools/_shipped/fallback-manifest';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';
import toolsEn from '../../../../../../public/locales/en-US/tools.json';

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(initReactI18next).init({
    lng: 'en-US', fallbackLng: 'en-US', ns: ['tools'], defaultNS: 'tools',
    resources: { 'en-US': { tools: toolsEn } },
    interpolation: { escapeValue: false }, react: { useSuspense: false },
  });
  return i18n;
}

const CAT: PublicCategory = { id: 'cat_code', slug: 'code', name: 'Code', icon: 'Code', description: '.', sort_order: 30, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'code.json_to_python', slug: 'json-to-python', category_id: 'cat_code', name: 'JSON to Python', description_md: '.', input_type: 'json', output_type: 'code', plan_gate: 'free', metadata: null, sort_order: 31, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/code/json-to-python']}>
        <JsonToPythonPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('JsonToPythonPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['code.json_to_python']).toBeDefined();
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('code', 'json-to-python')).not.toBeNull();
  });
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Python|JSON to Python/i, level: 1 })).toBeInTheDocument();
  });
  it('runner-direct: emits a TypedDict class', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('json-to-code');
    const result = await runner!.run({ toolId: 'code.json_to_python', inputs: { json: '{"id":1,"name":"Alice"}', root_name: 'User' } });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.code).toContain('TypedDict');
    expect(result.outputs.code).toContain('User');
  });
});
