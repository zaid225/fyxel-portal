// Smoke tests for networking.http_request_inspector.
// Render-only — the handler depends on a backend round-trip (api.post), so we
// don't drive a real run here; we only assert the page mounts, is registered,
// and that the i18n block exists.
import { describe, it, expect, beforeAll, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

vi.mock('@clerk/clerk-react', () => ({
  useAuth: () => ({ getToken: async () => null }),
}));

import HttpRequestInspectorPage from '@/pages/tools/networking/http-request-inspector/HttpRequestInspectorPage';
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
const TOOL: PublicTool = { id: 'networking.http_request_inspector', slug: 'http-request-inspector', category_id: 'c', name: 'Http Request Inspector', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 1, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/networking/http-request-inspector']}>
        <HttpRequestInspectorPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('HttpRequestInspectorPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['networking.http_request_inspector']).toBeDefined();
  });
  it('renders the URL input + run button', () => {
    renderPage();
    expect(screen.getByTestId('hri-url')).toBeTruthy();
    expect(screen.getByTestId('hri-run')).toBeTruthy();
  });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).http_request_inspector as Record<string, unknown>;
    expect(block).toBeDefined();
    expect(block).toHaveProperty('title');
    expect(block).toHaveProperty('url_label');
    expect(block).toHaveProperty('result_timing');
  });
});
