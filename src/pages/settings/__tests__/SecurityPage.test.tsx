// Smoke tests for the /settings/security page (T-132, 2026-06-03).
//
// Pins
//   1. Renders the page heading.
//   2. All 4 sections present with correct testids (email / password /
//      mfa / sessions) — composition guard so a future refactor that
//      drops a section fails loudly.
//   3. Order: email → password → mfa → sessions (DOM order matches the
//      cognitive hierarchy: fix gate first, then access controls, then
//      monitoring).
//
// The composed sub-components (EmailVerificationSection, PasswordChangeForm,
// MfaSection, SessionsList) have their own dedicated tests elsewhere; we
// don't re-verify their internals here. We just pin the page-level
// composition contract.

import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';

// Mock all 4 sub-components with deterministic stubs so the test pins
// composition, not internals. The stubs render a testid-bearing div so
// the assertions can locate each slot.
vi.mock('@/components/settings/EmailVerificationSection', () => ({
  EmailVerificationSection: () => <div data-testid="stub-email-verification" />,
}));
vi.mock('@/components/settings/PasswordChangeForm', () => ({
  PasswordChangeForm: () => <div data-testid="stub-password-change" />,
}));
vi.mock('@/components/settings/MfaSection', () => ({
  MfaSection: () => <div data-testid="stub-mfa" />,
}));
vi.mock('@/components/settings/SessionsList', () => ({
  SessionsList: () => <div data-testid="stub-sessions" />,
}));

import SecuritySettings from '@/pages/settings/Security';

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(initReactI18next).init({
    lng: 'en-US',
    fallbackLng: 'en-US',
    ns: ['profile'],
    defaultNS: 'profile',
    resources: { 'en-US': { profile: {} } },
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });
  return i18n;
}

function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/settings/security']}>
        <SecuritySettings />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

describe('SecuritySettings — composition', () => {
  it('renders the page container', () => {
    renderPage();
    expect(screen.getByTestId('security-page')).toBeInTheDocument();
  });

  it('renders the page heading', () => {
    renderPage();
    expect(screen.getByRole('heading', { name: /Security/i, level: 1 })).toBeInTheDocument();
  });

  it('renders all 4 security sections with stable testids', () => {
    renderPage();
    expect(screen.getByTestId('security-section-email')).toBeInTheDocument();
    expect(screen.getByTestId('security-section-password')).toBeInTheDocument();
    expect(screen.getByTestId('security-section-mfa')).toBeInTheDocument();
    expect(screen.getByTestId('security-section-sessions')).toBeInTheDocument();
  });

  it('orders sections email → password → mfa → sessions', () => {
    renderPage();
    const sections = [
      screen.getByTestId('security-section-email'),
      screen.getByTestId('security-section-password'),
      screen.getByTestId('security-section-mfa'),
      screen.getByTestId('security-section-sessions'),
    ];
    // Use compareDocumentPosition to assert top-to-bottom order in the
    // rendered DOM. Each prior section must precede the next.
    for (let i = 0; i < sections.length - 1; i += 1) {
      const a = sections[i]!;
      const b = sections[i + 1]!;
      // 0x04 = DOCUMENT_POSITION_FOLLOWING (b follows a)
      expect(a.compareDocumentPosition(b) & 0x04).toBeTruthy();
    }
  });

  it('mounts each sub-component exactly once (no duplicates)', () => {
    renderPage();
    expect(screen.getAllByTestId('stub-email-verification').length).toBe(1);
    expect(screen.getAllByTestId('stub-password-change').length).toBe(1);
    expect(screen.getAllByTestId('stub-mfa').length).toBe(1);
    expect(screen.getAllByTestId('stub-sessions').length).toBe(1);
  });
});
