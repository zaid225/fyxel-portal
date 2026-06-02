// Tests for ToolShareMount (SHARING-01 dispatcher slice).
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === 'undefined') {
    class Stub { observe(): void {} unobserve(): void {} disconnect(): void {} }
    (globalThis as unknown as { ResizeObserver: typeof Stub }).ResizeObserver = Stub;
  }
});

vi.mock('@clerk/clerk-react', () => ({
  useAuth: () => ({ isSignedIn: false, isLoaded: true, userId: null }),
  useUser: () => ({ isSignedIn: false, isLoaded: true, user: null }),
}));

import { ToolShareMount } from '../ToolShareMount';
import sharingEn from '../../../../public/locales/en-US/sharing.json';

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(ICU).use(initReactI18next).init({
    lng: 'en-US', fallbackLng: 'en-US', ns: ['sharing'], defaultNS: 'sharing',
    resources: { 'en-US': { sharing: sharingEn } },
    interpolation: { escapeValue: false }, react: { useSuspense: false },
  });
  return i18n;
}

function renderWithProviders(node: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <I18nextProvider i18n={makeI18n()}>
        <MemoryRouter>{node}</MemoryRouter>
      </I18nextProvider>
    </QueryClientProvider>,
  );
}

describe('ToolShareMount', () => {
  it('renders the mount and the Share button in idle state', () => {
    renderWithProviders(<ToolShareMount toolId="tool_123" toolSlug="case-converter" toolName="Case Converter" />);
    expect(screen.getByTestId('tool-share-mount')).toBeInTheDocument();
    expect(screen.getByTestId('tool-share-button')).toBeInTheDocument();
  });

  it('shows the i18n label "Share this tool"', () => {
    renderWithProviders(<ToolShareMount toolId="tool_123" toolSlug="case-converter" toolName="Case Converter" />);
    expect(screen.getByTestId('tool-share-button').textContent).toMatch(/Share this tool/);
  });

  it('exposes the locale namespace contract (button_label + viewer.*)', () => {
    expect((sharingEn as Record<string, unknown>).button_label).toBeDefined();
    const viewer = (sharingEn as Record<string, unknown>).viewer as Record<string, unknown>;
    expect(viewer).toBeDefined();
    for (const k of ['shared_result_chip', 'open_tool', 'browse_tools', 'inputs_heading', 'outputs_heading', 'revoked_title', 'notfound_title', 'error_title']) {
      expect(viewer).toHaveProperty(k);
    }
  });
});
