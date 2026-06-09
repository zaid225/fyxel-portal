// Tests for ToolReportMount + ReportToolDialog (T-258).
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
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
  // Radix Dialog (focus-trap / portal positioning) needs DOMRect.toJSON
  if (!(globalThis as { DOMRect?: unknown }).DOMRect) {
    class DR { x=0; y=0; width=0; height=0; top=0; left=0; right=0; bottom=0; toJSON() {return {};} }
    (globalThis as unknown as { DOMRect: typeof DR }).DOMRect = DR;
  }
});

vi.mock('@clerk/clerk-react', () => ({
  useAuth: () => ({ isSignedIn: false, isLoaded: true, userId: null }),
  useUser: () => ({ isSignedIn: false, isLoaded: true, user: null }),
}));

import { ToolReportMount } from '../ToolReportMount';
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

describe('ToolReportMount', () => {
  it('renders the floating Report button', () => {
    renderWithProviders(<ToolReportMount toolSlug="case-converter" toolName="Case Converter" />);
    expect(screen.getByTestId('tool-report-mount')).toBeInTheDocument();
    expect(screen.getByTestId('tool-report-button')).toBeInTheDocument();
  });

  it('opens the dialog when the button is clicked', async () => {
    renderWithProviders(<ToolReportMount toolSlug="case-converter" toolName="Case Converter" />);
    fireEvent.click(screen.getByTestId('tool-report-button'));
    // The dialog is a lazy() import; the cold dynamic-import can exceed the
    // 1000ms findBy default under full-suite load, so give it headroom.
    expect(await screen.findByTestId('report-tool-dialog', {}, { timeout: 5000 })).toBeInTheDocument();
  });

  it('renders the reason selector and description textarea in the dialog', async () => {
    renderWithProviders(<ToolReportMount toolSlug="case-converter" toolName="Case Converter" />);
    fireEvent.click(screen.getByTestId('tool-report-button'));
    expect(await screen.findByTestId('report-tool-reason')).toBeInTheDocument();
    expect(screen.getByTestId('report-tool-description')).toBeInTheDocument();
  });

  it('shows email field for anonymous users', async () => {
    renderWithProviders(<ToolReportMount toolSlug="case-converter" toolName="Case Converter" />);
    fireEvent.click(screen.getByTestId('tool-report-button'));
    await waitFor(() => expect(screen.getByTestId('report-tool-email')).toBeInTheDocument());
  });

  it('Submit button is disabled below the minimum description length', async () => {
    renderWithProviders(<ToolReportMount toolSlug="case-converter" toolName="Case Converter" />);
    fireEvent.click(screen.getByTestId('tool-report-button'));
    const submit = await screen.findByTestId('report-tool-submit');
    expect(submit).toBeDisabled();
    fireEvent.change(screen.getByTestId('report-tool-description'), {
      target: { value: 'short' },
    });
    expect(submit).toBeDisabled();
    fireEvent.change(screen.getByTestId('report-tool-description'), {
      target: { value: 'a long description with enough characters to clear the minimum length gate' },
    });
    expect(submit).not.toBeDisabled();
  });
});
