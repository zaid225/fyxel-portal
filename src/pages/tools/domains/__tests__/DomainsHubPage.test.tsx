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
import userEvent from '@testing-library/user-event';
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
    listPortfolios: vi.fn().mockResolvedValue([]),
    listAlerts: vi.fn().mockResolvedValue([]),
    getDomainHistory: vi.fn().mockResolvedValue([]),
    submitBulkValuation: vi.fn(),
    getPortfolioMembers: vi.fn().mockResolvedValue([]),
    requestPortfolioReport: vi.fn(),
    requestSelectionReport: vi.fn(),
    listExports: vi.fn().mockResolvedValue([]),
  };
});
vi.mock('@/lib/mediaApi', async () => {
  const actual = await vi.importActual<typeof import('@/lib/mediaApi')>('@/lib/mediaApi');
  return { ...actual, isServerMediaAvailable: () => false };
});

import DomainsHubPageUnderTest from '@/pages/tools/domains/DomainsHubPage';
import { getPortfolioMembers, listExports, listPortfolios, requestPortfolioReport, valueDomains } from '@/lib/domainsApi';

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
    expect(domainsEn).toHaveProperty('bulk');
    expect(domainsEn).toHaveProperty('portfolios');
    expect(domainsEn).toHaveProperty('alerts');
    expect(domainsEn).toHaveProperty('history');
    expect(domainsEn).toHaveProperty('public_report');
  });
});

describe('DomainsHubPage — tab switching', () => {
  beforeAll(() => {
    mockAuth = { isAuthenticated: true, isLoading: false, getAuthToken: async () => 'test-token' };
  });

  it('switches to the Bulk tab and shows its input', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByTestId('domains-tab-bulk'));
    expect(await screen.findByTestId('bulk-input')).toBeInTheDocument();
  });

  it('switches to the Portfolios tab and shows the create form', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByTestId('domains-tab-portfolios'));
    expect(await screen.findByTestId('portfolio-create-input')).toBeInTheDocument();
  });

  it('switches to the Alerts tab and shows the empty state (no portfolios)', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByTestId('domains-tab-alerts'));
    expect(await screen.findByTestId('alerts-no-portfolios')).toBeInTheDocument();
  });

  it('switches to the History tab and shows the empty state', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByTestId('domains-tab-history'));
    expect(await screen.findByText(domainsEn.history.empty_title)).toBeInTheDocument();
  });

  it('defaults to the Lookup tab on a bare /tools/domains URL', () => {
    renderPage();
    expect(screen.getByTestId('domains-tab-lookup')).toHaveAttribute('data-state', 'active');
  });
});

describe('DomainsPortfoliosTab — member list (post-1B endpoint)', () => {
  beforeAll(() => {
    mockAuth = { isAuthenticated: true, isLoading: false, getAuthToken: async () => 'test-token' };
  });

  it('fetches and renders members from GET /portfolios/:id/domains on expand', async () => {
    vi.mocked(listPortfolios).mockResolvedValueOnce([
      { id: 'pf-1', name: 'Brand names', domain_count: 1, total_marketplace_usd: 250, created_at: new Date().toISOString() },
    ]);
    vi.mocked(getPortfolioMembers).mockResolvedValueOnce([
      {
        domain_id: 'dom-1',
        domain: 'example.com',
        unicode: 'example.com',
        added_at: new Date().toISOString(),
        valuation: { auction_usd: 100, marketplace_usd: 250, brokerage_usd: 300, valued_at: new Date().toISOString(), model_version: 'v1', source: 'replicate' },
      },
    ]);
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByTestId('domains-tab-portfolios'));
    const toggle = await screen.findByTestId('portfolio-toggle-pf-1');
    await user.click(toggle);
    expect(await screen.findByTestId('portfolio-member-pf-1-example.com')).toBeInTheDocument();
    expect(getPortfolioMembers).toHaveBeenCalledWith('test-token', 'pf-1');
  });
});

describe('DomainsAlertsTab — target mode toggle', () => {
  beforeAll(() => {
    mockAuth = { isAuthenticated: true, isLoading: false, getAuthToken: async () => 'test-token' };
  });

  it('switches to Domain mode and shows the domain input instead of the portfolio picker', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByTestId('domains-tab-alerts'));
    await user.click(screen.getByTestId('alert-target-mode-domain'));
    expect(await screen.findByTestId('alert-domain-input')).toBeInTheDocument();
    expect(screen.queryByTestId('alert-target-select')).not.toBeInTheDocument();
  });
});

describe('DomainsPortfoliosTab — PDF report button', () => {
  beforeAll(() => {
    mockAuth = { isAuthenticated: true, isLoading: false, getAuthToken: async () => 'test-token' };
  });

  it('intakes the report then shows the lane-unavailable state (media lane mocked off)', async () => {
    vi.mocked(listPortfolios).mockResolvedValueOnce([
      { id: 'pf-2', name: 'Report target', domain_count: 2, total_marketplace_usd: 500, created_at: new Date().toISOString() },
    ]);
    vi.mocked(requestPortfolioReport).mockResolvedValueOnce({ export_record_id: 'exp-1' });
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByTestId('domains-tab-portfolios'));
    // The report action is now a format menu (PDF | DOCX) — open it, then pick PDF.
    const pdfButton = await screen.findByTestId('portfolio-pdf-report-pf-2');
    await user.click(pdfButton);
    const pdfItem = await screen.findByTestId('portfolio-pdf-report-format-pdf-pf-2');
    await user.click(pdfItem);
    expect(await screen.findByTestId('portfolio-pdf-lane-unavailable-pf-2')).toBeInTheDocument();
    expect(requestPortfolioReport).toHaveBeenCalledWith('test-token', 'pf-2', {
      idempotency_key: expect.any(String),
      format: 'report_pdf',
    });
  });
});

describe('DomainsReportsTab', () => {
  beforeAll(() => {
    mockAuth = { isAuthenticated: true, isLoading: false, getAuthToken: async () => 'test-token' };
  });

  it('shows the empty state when there are no exports', async () => {
    vi.mocked(listExports).mockResolvedValueOnce([]);
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByTestId('domains-tab-reports'));
    expect(await screen.findByText(domainsEn.reports_panel.empty_title)).toBeInTheDocument();
  });

  it('renders a done export with a download button', async () => {
    vi.mocked(listExports).mockResolvedValueOnce([
      {
        id: 'exp-9',
        format: 'report_pdf',
        status: 'done',
        label: 'portfolio',
        created_at: new Date().toISOString(),
        completed_at: new Date().toISOString(),
        error: null,
      },
    ]);
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByTestId('domains-tab-reports'));
    expect(await screen.findByTestId('reports-panel-row-exp-9')).toBeInTheDocument();
    expect(screen.getByTestId('reports-panel-download-exp-9')).toBeInTheDocument();
  });
});

describe('DomainsLookupTab — multi-select combined report', () => {
  beforeAll(() => {
    mockAuth = { isAuthenticated: true, isLoading: false, getAuthToken: async () => 'test-token' };
  });

  it('shows the selection-report toolbar once a row is checked', async () => {
    vi.mocked(valueDomains).mockResolvedValueOnce({
      results: [
        {
          input: 'example.com',
          domain: 'example.com',
          domain_id: 'dom-1',
          unicode: 'example.com',
          auction_usd: 100,
          marketplace_usd: 250,
          brokerage_usd: 300,
          cached: true,
          valued_at: new Date().toISOString(),
          model_version: 'v1',
          source: 'replicate',
        },
      ],
      quota: { used: 1, limit: 10, remaining: 9 },
    });
    const user = userEvent.setup();
    renderPage();
    await user.type(screen.getByTestId('domains-input'), 'example.com');
    await user.click(screen.getByTestId('domains-submit'));
    await screen.findByTestId('domains-row-example.com');
    await user.click(screen.getByTestId('domains-select-example.com'));
    expect(await screen.findByTestId('selection-report-bar')).toBeInTheDocument();
    expect(screen.getByTestId('selection-report-bar')).toHaveTextContent('1');
  });
});
