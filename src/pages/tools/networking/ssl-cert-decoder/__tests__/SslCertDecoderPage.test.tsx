// Smoke tests for networking.ssl_cert_decoder.
import { describe, it, expect, beforeAll } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import SslCertDecoderPage from '@/pages/tools/networking/ssl-cert-decoder/SslCertDecoderPage';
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
const CAT: PublicCategory = { id: 'c', slug: 'networking', name: 'networking', icon: 'X', description: '', sort_order: 1, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'networking.ssl_cert_decoder', slug: 'ssl-cert-decoder', category_id: 'c', name: 'Ssl Cert Decoder', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 1, is_active: true };
CAT.tools = [TOOL];
void MemoryRouter; void SslCertDecoderPage; void render;
beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('SslCertDecoderPage', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['networking.ssl_cert_decoder']).toBeDefined(); });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).ssl_cert_decoder as Record<string, unknown>;
    expect(block).toBeDefined();
    expect(block).toHaveProperty('title');
  });
});
