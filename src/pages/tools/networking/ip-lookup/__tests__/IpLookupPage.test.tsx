// Smoke tests for IP Lookup (networking.ip_lookup).
// Render-only — the handler fetches from external APIs (DNS-over-HTTPS, RDAP,
// whois proxy) and can't run reliably in the jsdom test environment.
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import IpLookupPage from '@/pages/tools/networking/ip-lookup/IpLookupPage';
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
const TOOL: PublicTool = { id: 'networking.ip_lookup', slug: 'ip-lookup', category_id: 'c', name: 'IP Lookup', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 90, is_active: true };
CAT.tools = [TOOL];
function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/networking/ip-lookup']}>
        <IpLookupPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

describe('IpLookupPage', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['networking.ip_lookup']).toBeDefined(); });
  it('renders header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /IP Lookup/i, level: 1 })).toBeInTheDocument();
  });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).ip_lookup as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description']) expect(block).toHaveProperty(k);
  });
});
