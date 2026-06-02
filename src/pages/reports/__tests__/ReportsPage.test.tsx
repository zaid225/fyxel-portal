// Smoke tests for the /reports page (T-259, PRD-16 §10.3).
//
// Pins
//   1. Page renders with header + filters + (empty | list | error | loading).
//   2. Status + kind filters reset page to 1.
//   3. Pagination prev/next disable correctly.
//   4. Locale parity for every key the page reads.
//
// Module-level mocks let each spec set the hook output deterministically
// without standing up a QueryClient / fetch mock.

import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

vi.mock('@clerk/clerk-react', () => ({
  useAuth: () => ({ isSignedIn: true, isLoaded: true, userId: 'user_test', getToken: async () => 'tok' }),
  useUser: () => ({ isSignedIn: true, isLoaded: true, user: { id: 'user_test' } }),
}));

const reportsState = {
  data: undefined as { data: { reports: unknown[]; pagination: unknown } } | undefined,
  isLoading: false,
  isError: false,
};

vi.mock('@/hooks/useMyReports', async () => {
  const actual = await vi.importActual<typeof import('@/hooks/useMyReports')>('@/hooks/useMyReports');
  return {
    ...actual,
    useMyReports: () => reportsState,
  };
});

import ReportsPage from '@/pages/reports';
import reportsEn from '../../../../public/locales/en-US/reports.json';

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(ICU).use(initReactI18next).init({
    lng: 'en-US', fallbackLng: 'en-US', ns: ['reports'], defaultNS: 'reports',
    resources: { 'en-US': { reports: reportsEn } },
    interpolation: { escapeValue: false }, react: { useSuspense: false },
  });
  return i18n;
}

function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/reports']}>
        <ReportsPage />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

describe('ReportsPage — layout', () => {
  it('renders the page heading', () => {
    reportsState.data = { data: { reports: [], pagination: { total: 0, page: 1, limit: 20, hasMore: false } } };
    reportsState.isLoading = false;
    reportsState.isError = false;
    renderPage();
    expect(screen.getByRole('heading', { name: /My reports/i, level: 1 })).toBeInTheDocument();
  });

  it('renders the filter controls', () => {
    reportsState.data = { data: { reports: [], pagination: { total: 0, page: 1, limit: 20, hasMore: false } } };
    reportsState.isLoading = false;
    reportsState.isError = false;
    renderPage();
    expect(screen.getByTestId('reports-status-filter')).toBeInTheDocument();
    expect(screen.getByTestId('reports-kind-filter')).toBeInTheDocument();
    expect(screen.getByTestId('reports-reset-filters')).toBeInTheDocument();
  });
});

describe('ReportsPage — state branches', () => {
  it('renders empty state when reports is []', () => {
    reportsState.data = { data: { reports: [], pagination: { total: 0, page: 1, limit: 20, hasMore: false } } };
    reportsState.isLoading = false;
    reportsState.isError = false;
    renderPage();
    expect(screen.getByTestId('reports-empty')).toBeInTheDocument();
  });

  it('renders loading state when isLoading=true', () => {
    reportsState.data = undefined;
    reportsState.isLoading = true;
    reportsState.isError = false;
    renderPage();
    expect(screen.getByTestId('reports-loading')).toBeInTheDocument();
    // Reset
    reportsState.isLoading = false;
  });

  it('renders error alert when isError=true', () => {
    reportsState.data = undefined;
    reportsState.isLoading = false;
    reportsState.isError = true;
    renderPage();
    expect(screen.getByTestId('reports-error')).toBeInTheDocument();
    // Reset
    reportsState.isError = false;
  });
});

describe('ReportsPage — populated list', () => {
  it('renders one row per report with reference + status', () => {
    reportsState.data = {
      data: {
        reports: [
          {
            id: 'r1', reference: 'ABCD1234', kind: 'tool_bug', reason: 'broken_tool', status: 'open',
            description: 'The tool is broken', email: null,
            tool: { id: 't1', slug: 'case-converter', name: 'Case Converter', category_slug: 'text', category_name: 'Text' },
            entity_id: null, entity_type: null, attachment_url: null, metadata: {},
            created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
            resolved_at: null, resolution_note: null, duplicate_of_id: null,
          },
          {
            id: 'r2', reference: 'EFGH5678', kind: 'abuse', reason: 'spam', status: 'resolved',
            description: 'spam', email: null, tool: null,
            entity_id: null, entity_type: null, attachment_url: null, metadata: {},
            created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
            resolved_at: new Date().toISOString(), resolution_note: 'Closed by moderator',
            duplicate_of_id: null,
          },
        ],
        pagination: { total: 2, page: 1, limit: 20, hasMore: false },
      },
    };
    reportsState.isLoading = false;
    reportsState.isError = false;
    renderPage();
    expect(screen.getByTestId('reports-row-r1')).toBeInTheDocument();
    expect(screen.getByTestId('reports-row-r2')).toBeInTheDocument();
    expect(screen.getByTestId('reports-row-r1').getAttribute('data-status')).toBe('open');
    expect(screen.getByTestId('reports-row-r2').getAttribute('data-status')).toBe('resolved');
    // Tool link on r1 (has tool); r2 (null tool) has no tool link
    expect(screen.getByTestId('reports-row-r1-tool')).toBeInTheDocument();
    expect(screen.queryByTestId('reports-row-r2-tool')).toBeNull();
    // Resolution note rendered for r2
    expect(within(screen.getByTestId('reports-row-r2')).getByText(/Closed by moderator/)).toBeInTheDocument();
  });
});

describe('ReportsPage — pagination', () => {
  it('disables Prev on page 1 and Next when hasMore=false', () => {
    reportsState.data = {
      data: {
        reports: [{
          id: 'r1', reference: 'A', kind: 'tool_bug', reason: 'broken_tool', status: 'open',
          description: 'x', email: null, tool: null,
          entity_id: null, entity_type: null, attachment_url: null, metadata: {},
          created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
          resolved_at: null, resolution_note: null, duplicate_of_id: null,
        }],
        pagination: { total: 1, page: 1, limit: 20, hasMore: false },
      },
    };
    renderPage();
    expect(screen.getByTestId('reports-prev')).toBeDisabled();
    expect(screen.getByTestId('reports-next')).toBeDisabled();
  });

  it('renders count chip with start/end/total', () => {
    reportsState.data = {
      data: {
        reports: [{
          id: 'r1', reference: 'A', kind: 'tool_bug', reason: 'broken_tool', status: 'open',
          description: 'x', email: null, tool: null,
          entity_id: null, entity_type: null, attachment_url: null, metadata: {},
          created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
          resolved_at: null, resolution_note: null, duplicate_of_id: null,
        }],
        pagination: { total: 47, page: 2, limit: 20, hasMore: true },
      },
    };
    renderPage();
    expect(screen.getByTestId('reports-count').textContent).toMatch(/21.*40.*47/);
  });
});

describe('ReportsPage — filter reset', () => {
  it('reset button is disabled when both filters are "all"', () => {
    reportsState.data = { data: { reports: [], pagination: { total: 0, page: 1, limit: 20, hasMore: false } } };
    renderPage();
    expect(screen.getByTestId('reports-reset-filters')).toBeDisabled();
  });
});

describe('ReportsPage — locale parity', () => {
  it('exposes all keys the page reads', () => {
    const block = reportsEn as Record<string, unknown>;
    expect(block).toHaveProperty('page.title');
    expect(block).toHaveProperty('page.subtitle');
    expect(block).toHaveProperty('filter.status_label');
    expect(block).toHaveProperty('filter.kind_label');
    expect(block).toHaveProperty('filter.reset');
    expect(block).toHaveProperty('pagination.prev');
    expect(block).toHaveProperty('pagination.next');
    expect(block).toHaveProperty('pagination.count');
    for (const s of ['open', 'in_review', 'resolved', 'dismissed', 'duplicate']) {
      expect(block).toHaveProperty(`status.${s}`);
    }
    for (const k of ['tool_bug', 'abuse', 'copyright', 'security', 'feedback', 'inappropriate_content', 'spam', 'other']) {
      expect(block).toHaveProperty(`kind.${k}`);
    }
    expect(block).toHaveProperty('row.submitted_at');
    expect(block).toHaveProperty('row.resolution_note_label');
    expect(block).toHaveProperty('empty.title');
    expect(block).toHaveProperty('empty.body');
    expect(block).toHaveProperty('empty.cta');
    expect(block).toHaveProperty('error.title');
    expect(block).toHaveProperty('error.body');
  });
});
