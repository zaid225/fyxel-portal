// Smoke tests for the Domain Valuation hub (`domains.valuation`).
// Render-only: verifies registration, the signed-out sign-in gate, the
// signed-in search form's basic affordances, and locale parity — mirrors
// the render-avoidance-where-safe pattern used by sibling tool page tests
// (e.g. DomainExtractorPage.test.tsx) plus the vi.mock('@/hooks/useAuth')
// pattern used across the shell test suite (QuotaUpsellActions.test.tsx,
// ProxyToolShell.error.test.tsx) since useAuth reads Clerk hooks that throw
// outside a real ClerkProvider.
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClientProvider, QueryClient } from '@tanstack/react-query';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import domainsEn from '../../../../../public/locales/en-US/domains.json';
import toolsEn from '../../../../../public/locales/en-US/tools.json';
import { SHIPPED_TOOL_PAGES } from '@/pages/tools/_shipped';

let mockAuth: {
  isAuthenticated: boolean;
  isLoading: boolean;
  getAuthToken: () => Promise<string | null>;
};

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => mockAuth }));
vi.mock('@/lib/domainsApi', async () => {
  const actual = await vi.importActual<typeof import('@/lib/domainsApi')>('@/lib/domainsApi');
  return {
    ...actual,
    getDomainQuota: vi.fn().mockResolvedValue({ used: 2, limit: 10, remaining: 8 }),
    valueDomains: vi.fn(),
    getDeepAnalysis: vi.fn(),
  };
});

import DomainsHubPageUnderTest from '@/pages/tools/domains/DomainsHubPage';

function makeI18n(): I18nInstance {
  const instance = i18next.createInstance();
  void instance
    .use(ICU)
    .use(initReactI18next)
    .init({
      lng: 'en-US',
      fallbackLng: 'en-US',
      ns: ['domains', 'tools'],
      defaultNS: 'domains',
      resources: { 'en-US': { domains: domainsEn, tools: toolsEn } },
      interpolation: { escapeValue: false },
      react: { useSuspense: false },
    });
  return instance;
}

function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={['/tools/domains']}>
          <DomainsHubPageUnderTest />
        </MemoryRouter>
      </QueryClientProvider>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('DomainsHubPage registration', () => {
  it('is registered under domains.valuation', () => {
    expect(SHIPPED_TOOL_PAGES['domains.valuation']).toBeDefined();
  });
});

describe('DomainsHubPage — signed out', () => {
  it('shows the sign-in prompt instead of the search form', () => {
    mockAuth = { isAuthenticated: false, isLoading: false, getAuthToken: async () => null };
    renderPage();
    expect(screen.getByTestId('domains-signin-prompt')).toBeInTheDocument();
    expect(screen.queryByTestId('domains-input')).not.toBeInTheDocument();
  });

  it('always renders the tool slug chip (PRD-19 §25)', () => {
    mockAuth = { isAuthenticated: false, isLoading: false, getAuthToken: async () => null };
    renderPage();
    expect(screen.getByTestId('domains-slug-chip')).toHaveTextContent('domain-valuation');
  });
});

describe('DomainsHubPage — signed in', () => {
  it('renders the search form and count chip', () => {
    mockAuth = { isAuthenticated: true, isLoading: false, getAuthToken: async () => 'test-token' };
    renderPage();
    expect(screen.getByTestId('domains-input')).toBeInTheDocument();
    expect(screen.getByTestId('domains-count-chip')).toHaveTextContent('0 of 10');
    expect(screen.getByTestId('domains-submit')).toBeDisabled();
  });
});

describe('domains.json locale parity', () => {
  it('has the keys the page reads', () => {
    expect(domainsEn).toHaveProperty('title');
    expect(domainsEn).toHaveProperty('input');
    expect((domainsEn as Record<string, { submit_cta?: string }>).input).toHaveProperty('submit_cta');
    expect(domainsEn).toHaveProperty('deep');
    expect(domainsEn).toHaveProperty('table');
  });
});
