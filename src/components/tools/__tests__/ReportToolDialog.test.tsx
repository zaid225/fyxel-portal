// Submission-feedback tests for <ReportToolDialog> (T-258 / PRD-16 §8).
//
// Pins
//   1. Dedupe hit (backend HTTP 200 → wasDeduped:true) shows an
//      "already reported" toast carrying the existing reference, not a fresh
//      "Report submitted" success.
//   2. A 429 surfaces the RATE_LIMIT_EXCEEDED copy rather than a generic
//      failure toast.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

const toastMock = vi.hoisted(() => ({
  info: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}));
vi.mock('sonner', () => ({ toast: toastMock }));

const submitMock = vi.hoisted(() => ({
  mutateAsync: vi.fn(),
  reset: vi.fn(),
  isPending: false as boolean,
}));
vi.mock('@/hooks/useSubmitReport', async () => {
  const actual = await vi.importActual<typeof import('@/hooks/useSubmitReport')>('@/hooks/useSubmitReport');
  return { ...actual, useSubmitReport: () => submitMock };
});

// Clerk — signed-in so the email field is hidden and the path is the simple one.
vi.mock('@clerk/clerk-react', () => ({
  useAuth: () => ({ isLoaded: true, isSignedIn: true }),
  useUser: () => ({ isLoaded: true, user: { primaryEmailAddress: { emailAddress: 'a@b.com' } } }),
}));

import { ReportToolDialog } from '@/components/tools/ReportToolDialog';
import { ApiError } from '@/lib/api';
import reportsEn from '../../../../public/locales/en-US/reports.json';
import errorsEn from '../../../../public/locales/en-US/errors.json';

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(ICU).use(initReactI18next).init({
    lng: 'en-US',
    fallbackLng: 'en-US',
    ns: ['reports', 'errors'],
    defaultNS: 'reports',
    resources: { 'en-US': { reports: reportsEn, errors: errorsEn } },
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });
  return i18n;
}

function renderDialog() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <ReportToolDialog open onOpenChange={() => {}} toolSlug="case-converter" toolName="Case Converter" />
    </I18nextProvider>,
  );
}

// The submit button is gated on a 20-char minimum description (tool reports).
const VALID_DESC = 'This is a sufficiently detailed bug description.';

beforeEach(() => {
  toastMock.info.mockClear();
  toastMock.success.mockClear();
  toastMock.error.mockClear();
  submitMock.mutateAsync.mockReset();
  submitMock.reset.mockClear();
  submitMock.isPending = false;
});

describe('ReportToolDialog — submission feedback', () => {
  it('shows an "already reported" toast with the reference on a dedupe hit', async () => {
    submitMock.mutateAsync.mockResolvedValue({
      id: 'r1',
      reference: 'NX-RP-EXISTING',
      status: 'open',
      created_at: new Date().toISOString(),
      wasDeduped: true,
    });
    renderDialog();
    fireEvent.change(screen.getByTestId('report-tool-description'), { target: { value: VALID_DESC } });
    fireEvent.click(screen.getByTestId('report-tool-submit'));

    await waitFor(() => expect(toastMock.info).toHaveBeenCalledTimes(1));
    expect(toastMock.info.mock.calls[0][0]).toContain('NX-RP-EXISTING');
    // Not surfaced as a brand-new submission.
    expect(toastMock.success).not.toHaveBeenCalled();
  });

  it('shows the rate-limit copy on a 429', async () => {
    submitMock.mutateAsync.mockRejectedValue(new ApiError(429, 'RATE_LIMIT_EXCEEDED', 'slow down'));
    renderDialog();
    fireEvent.change(screen.getByTestId('report-tool-description'), { target: { value: VALID_DESC } });
    fireEvent.click(screen.getByTestId('report-tool-submit'));

    await waitFor(() => expect(toastMock.error).toHaveBeenCalledTimes(1));
    expect(toastMock.error.mock.calls[0][0]).toContain(errorsEn.RATE_LIMIT_EXCEEDED);
  });
});
