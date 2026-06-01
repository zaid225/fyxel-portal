// Smoke tests for RSA Keypair Generator (encoding_security.rsa_keypair_generator).
// Uses Web Crypto SubtleCrypto.generateKey — runner exercise skipped in jsdom
// (slow + extension-API mocking would dwarf the page test); page render + registry +
// locale parity provide sufficient surface coverage.
import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import RsaKeypairGeneratorPage from '@/pages/tools/encoding-security/rsa-keypair-generator/RsaKeypairGeneratorPage';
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
const CAT: PublicCategory = { id: 'c', slug: 'encoding-security', name: 'ES', icon: 'Lock', description: '', sort_order: 50, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'encoding_security.rsa_keypair_generator', slug: 'rsa-keypair-generator', category_id: 'c', name: 'RSA Keypair Generator', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 50, is_active: true };
CAT.tools = [TOOL];
function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/encoding-security/rsa-keypair-generator']}>
        <RsaKeypairGeneratorPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}
beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('RsaKeypairGeneratorPage', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['encoding_security.rsa_keypair_generator']).toBeDefined(); });
  it('renders header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /RSA/i, level: 1 })).toBeInTheDocument();
  });
  it('renders the size selector + generate button', async () => {
    renderPage();
    expect(await screen.findByTestId('rsa-size')).toBeInTheDocument();
    expect(screen.getByTestId('rsa-run')).toBeInTheDocument();
  });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).rsa_keypair_generator as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'size_label', 'run_cta', 'public_label', 'private_label']) {
      expect(block).toHaveProperty(k);
    }
  });
});
