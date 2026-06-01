// Smoke tests for the .env → JSON page (file_conversion.env_to_json).
import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import EnvToJsonPage from '@/pages/tools/file-conversion/env-to-json/EnvToJsonPage';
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
const CAT: PublicCategory = { id: 'c', slug: 'file-conversion', name: 'File Conversion', icon: 'FileCog', description: '', sort_order: 70, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'file_conversion.env_to_json', slug: 'env-to-json', category_id: 'c', name: 'Env to JSON', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 70, is_active: true };
CAT.tools = [TOOL];
function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/file-conversion/env-to-json']}>
        <EnvToJsonPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}
beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('EnvToJsonPage', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['file_conversion.env_to_json']).toBeDefined(); });
  it('renders header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /JSON/i, level: 1 })).toBeInTheDocument();
  });
  it('converts a basic .env block to JSON', async () => {
    const user = userEvent.setup();
    renderPage();
    fireEvent.change(await screen.findByTestId('etj-env') as HTMLTextAreaElement, {
      target: { value: 'API_KEY=abc123\nDEBUG=true' },
    });
    await user.click(screen.getByTestId('etj-run'));
    await waitFor(() => expect(screen.getByTestId('etj-json')).toBeInTheDocument(), { timeout: 2000 });
    const out = screen.getByTestId('etj-json').textContent ?? '';
    expect(out).toContain('"API_KEY"');
    expect(out).toContain('"abc123"');
  });
  it('runner returns ok=true', async () => {
    const { getRunner } = await import('@/lib/runners');
    const r = getRunner('file-conversion-runner');
    const result = await r!.run({ toolId: 'file_conversion.env_to_json', inputs: { env: 'A=1' } });
    expect(result.ok).toBe(true);
  });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).env_to_json as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'env_label', 'env_help', 'count_chip']) expect(block).toHaveProperty(k);
  });
});
