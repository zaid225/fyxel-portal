// Smoke tests for IPv4 (networking.ipv4_to_ipv6).
import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import Ipv4ToIpv6Page from '@/pages/tools/networking/ipv4-to-ipv6/Ipv4ToIpv6Page';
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
const CAT: PublicCategory = { id: 'c', slug: 'networking', name: 'Networking', icon: 'Network', description: '', sort_order: 90, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'networking.ipv4_to_ipv6', slug: 'ipv4-to-ipv6', category_id: 'c', name: 'IPv4', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 90, is_active: true };
CAT.tools = [TOOL];
function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/networking/ipv4-to-ipv6']}>
        <Ipv4ToIpv6Page category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}
beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('Ipv4ToIpv6Page', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['networking.ipv4_to_ipv6']).toBeDefined(); });
  it('renders header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /IPv4/i, level: 1 })).toBeInTheDocument();
  });
  it('runner returns ok=true', async () => {
    const { getRunner } = await import('@/lib/runners');
    const r = getRunner('networking-runner');
    const result = await r!.run({ toolId: 'networking.ipv4_to_ipv6', inputs: { ipv4: '192.168.1.1' } });
    expect(result.ok).toBe(true);
  });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).ipv4_to_ipv6 as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description']) expect(block).toHaveProperty(k);
  });
});
