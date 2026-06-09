// Smoke tests for Temperature Converter (math.temperature_converter).
import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import TemperatureConverterPage from '@/pages/tools/math/temperature-converter/TemperatureConverterPage';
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
const CAT: PublicCategory = { id: 'c', slug: 'math', name: 'Math', icon: 'Calc', description: '', sort_order: 40, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'math.temperature_converter', slug: 'temperature-converter', category_id: 'c', name: 'Temperature Converter', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 40, is_active: true };
CAT.tools = [TOOL];
function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/math/temperature-converter']}>
        <TemperatureConverterPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}
beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('TemperatureConverterPage', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['math.temperature_converter']).toBeDefined(); });
  it('renders header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Temperature/i, level: 1 })).toBeInTheDocument();
  });
  it('runs conversion on default value', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByTestId('tc-run'));
    await waitFor(() => expect(screen.getByTestId('tc-result')).toBeInTheDocument(), { timeout: 2000 });
  });
  it('runner returns ok=true', async () => {
    const { getRunner } = await import('@/lib/runners');
    const r = getRunner('math-runner');
    const result = await r!.run({
      toolId: 'math.temperature_converter',
      inputs: { value: 1, from: 'c', to: 'f' },
    });
    expect(result.ok).toBe(true);
  });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).temperature_converter as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description']) expect(block).toHaveProperty(k);
  });
});
