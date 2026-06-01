// Smoke tests for Robots (seo.robots_txt_generator).
import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import RobotsTxtGeneratorPage from '@/pages/tools/seo/robots-txt-generator/RobotsTxtGeneratorPage';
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
const CAT: PublicCategory = { id: 'c', slug: 'seo', name: 'SEO', icon: 'Search', description: '', sort_order: 100, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'seo.robots_txt_generator', slug: 'robots-txt-generator', category_id: 'c', name: 'Robots', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 100, is_active: true };
CAT.tools = [TOOL];
function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/seo/robots-txt-generator']}>
        <RobotsTxtGeneratorPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}
beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('RobotsTxtGeneratorPage', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['seo.robots_txt_generator']).toBeDefined(); });
  it('renders header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Robots/i, level: 1 })).toBeInTheDocument();
  });
  it('runner returns ok=true', async () => {
    const { getRunner } = await import('@/lib/runners');
    const r = getRunner('seo-runner');
    const result = await r!.run({ toolId: 'seo.robots_txt_generator', inputs: { rules: [{ user_agent: '*', disallow: ['/admin'] }] } });
    expect(result.ok).toBe(true);
  });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).robots_txt_generator as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description']) expect(block).toHaveProperty(k);
  });
});
