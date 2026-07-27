// DeepReportDialog — Share button visibility depends on `domain_id` being
// present on the deep result (added post-1B; null only in the rare fail-open
// upsert race). This is the exact contract the domain-kind share feature was
// built against, so it's worth a dedicated assertion rather than folding into
// the page-level smoke test.
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import domainsEn from '../../../../../public/locales/en-US/domains.json';
import { ApiError } from '@/lib/api';
import type { DeepAnalysisResult } from '@/lib/domainsApi';

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ getAuthToken: async () => 'test-token' }),
}));

const { getDeepAnalysisMock } = vi.hoisted(() => ({
  getDeepAnalysisMock: vi.fn<(...args: unknown[]) => Promise<DeepAnalysisResult>>(),
}));
vi.mock('@/lib/domainsApi', async () => {
  const actual = await vi.importActual<typeof import('@/lib/domainsApi')>('@/lib/domainsApi');
  return { ...actual, getDeepAnalysis: getDeepAnalysisMock };
});

import { DeepReportDialog } from '@/pages/tools/domains/DeepReportDialog';

function makeI18n(): I18nInstance {
  const instance = i18next.createInstance();
  void instance
    .use(ICU)
    .use(initReactI18next)
    .init({
      lng: 'en-US',
      fallbackLng: 'en-US',
      ns: ['domains'],
      defaultNS: 'domains',
      resources: { 'en-US': { domains: domainsEn } },
      interpolation: { escapeValue: false },
      react: { useSuspense: false },
    });
  return instance;
}

function baseResult(domainId: string | null): DeepAnalysisResult {
  return {
    domain: 'example.com',
    domain_id: domainId,
    unicode: 'example.com',
    valuation: null,
    analysis: {
      score: 62,
      recommendation: 'warm_sell',
      liquidity_horizon_months: [6, 18],
      est_value_low_usd: 100,
      est_value_high_usd: 500,
      subject_dna: 'subject',
      author_dna: 'author',
      audience_dna: {
        obvious_icp: { name: 'Obvious', description: 'd', value: 'moderate', competition: 'saturated' },
        neglected_icp: { name: 'Neglected', description: 'd', value: 'high', competition: 'untapped' },
        insight: 'insight',
      },
      category_positioning: ['cat'],
      reasoning: 'reasoning',
      opportunity: 'opportunity',
    },
    deep_cached: true,
    analyzed_at: new Date().toISOString(),
    models: { extraction: 'model-a', synthesis: 'model-b' },
  };
}

function renderDialog(domain: string | null) {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <DeepReportDialog domain={domain} onOpenChange={() => {}} />
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('DeepReportDialog — domain-kind share visibility', () => {
  it('shows the Share button when domain_id is present', async () => {
    getDeepAnalysisMock.mockResolvedValueOnce(baseResult('dom-uuid-123'));
    renderDialog('example.com');
    await waitFor(() => expect(screen.getByTestId('domains-deep-share')).toBeInTheDocument());
  });

  it('hides the Share button when domain_id is null (fail-open race)', async () => {
    getDeepAnalysisMock.mockResolvedValueOnce(baseResult(null));
    renderDialog('example.com');
    await waitFor(() => expect(screen.getByTestId('domains-deep-body')).toBeInTheDocument());
    expect(screen.queryByTestId('domains-deep-share')).not.toBeInTheDocument();
  });
});

describe('DeepReportDialog — redesigned success body', () => {
  it('renders the score ring and the Export action', async () => {
    getDeepAnalysisMock.mockResolvedValueOnce(baseResult('dom-uuid-123'));
    renderDialog('example.com');
    await waitFor(() => expect(screen.getByTestId('domains-deep-score-ring')).toBeInTheDocument());
    expect(screen.getByTestId('domains-deep-score')).toHaveTextContent('62');
    expect(screen.getByTestId('domains-deep-export')).toBeInTheDocument();
  });
});

describe('DeepReportDialog — provider auth/billing error', () => {
  it('shows the distinct provider-unavailable note for a provider_auth VALIDATION_ERROR', async () => {
    getDeepAnalysisMock.mockRejectedValueOnce(
      new ApiError(400, 'VALIDATION_ERROR', 'invalid domain: provider_auth'),
    );
    renderDialog('example.com');
    expect(await screen.findByTestId('domains-deep-provider-unavailable')).toBeInTheDocument();
  });

  it('shows the distinct provider-unavailable note for a provider_billing VALIDATION_ERROR', async () => {
    getDeepAnalysisMock.mockRejectedValueOnce(
      new ApiError(400, 'VALIDATION_ERROR', 'invalid domain: provider_billing'),
    );
    renderDialog('example.com');
    expect(await screen.findByTestId('domains-deep-provider-unavailable')).toBeInTheDocument();
  });

  it('falls back to the generic validation alert for an unrelated VALIDATION_ERROR', async () => {
    getDeepAnalysisMock.mockRejectedValueOnce(new ApiError(400, 'VALIDATION_ERROR', 'invalid domain: no_tld'));
    renderDialog('example.com');
    expect(await screen.findByTestId('domains-deep-error')).toBeInTheDocument();
    expect(screen.queryByTestId('domains-deep-provider-unavailable')).not.toBeInTheDocument();
  });
});
