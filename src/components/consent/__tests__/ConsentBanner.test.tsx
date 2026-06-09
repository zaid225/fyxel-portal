// Component tests for <ConsentBanner> (T-402 — PRD-19 §4.3 + §9).
//
// What this pins
// --------------
//   - All three actions render and fire their callbacks.
//   - GDPR anti-dark-pattern (§9): "Accept all" and "Reject non-essential"
//     are equal visual weight — same Button variant + same min-width class,
//     so neither is a "ghost" reject.
//   - a11y: the banner is a labelled `role="region"` (non-blocking).
//
// We mount the real component against a real i18next instance (inline
// resource bundle) so assertions reflect production copy.

import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';
import { ConsentBanner } from '@/components/consent/ConsentBanner';
import consentEn from '../../../../public/locales/en-US/consent.json';

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(initReactI18next).init({
    lng: 'en-US',
    fallbackLng: 'en-US',
    ns: ['consent'],
    defaultNS: 'consent',
    resources: { 'en-US': { consent: consentEn } },
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });
  return i18n;
}

function renderBanner(overrides: Partial<React.ComponentProps<typeof ConsentBanner>> = {}) {
  const onAcceptAll = vi.fn();
  const onRejectAll = vi.fn();
  const onCustomize = vi.fn();
  render(
    <MemoryRouter>
      <I18nextProvider i18n={makeI18n()}>
        <ConsentBanner
          onAcceptAll={onAcceptAll}
          onRejectAll={onRejectAll}
          onCustomize={onCustomize}
          {...overrides}
        />
      </I18nextProvider>
    </MemoryRouter>,
  );
  return { onAcceptAll, onRejectAll, onCustomize };
}

describe('<ConsentBanner>', () => {
  it('renders as a labelled, non-blocking region', () => {
    renderBanner();
    const region = screen.getByRole('region', { name: 'Cookie consent' });
    expect(region).toBeInTheDocument();
    expect(region).toHaveAttribute('aria-modal', 'false');
  });

  it('renders all three actions', () => {
    renderBanner();
    expect(screen.getByRole('button', { name: 'Accept all' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reject non-essential' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Manage preferences' })).toBeInTheDocument();
  });

  it('fires the correct callback for each action', async () => {
    const user = userEvent.setup();
    const { onAcceptAll, onRejectAll, onCustomize } = renderBanner();
    await user.click(screen.getByRole('button', { name: 'Accept all' }));
    await user.click(screen.getByRole('button', { name: 'Reject non-essential' }));
    await user.click(screen.getByRole('button', { name: 'Manage preferences' }));
    expect(onAcceptAll).toHaveBeenCalledTimes(1);
    expect(onRejectAll).toHaveBeenCalledTimes(1);
    expect(onCustomize).toHaveBeenCalledTimes(1);
  });

  it('Accept and Reject buttons are equal visual weight (anti-dark-pattern §9)', () => {
    renderBanner();
    const accept = screen.getByRole('button', { name: 'Accept all' });
    const reject = screen.getByRole('button', { name: 'Reject non-essential' });
    // Equal weight means same Button variant class set + same min-width.
    // The shadcn Button variant determines the bg/text emphasis classes;
    // both must share it so neither is a low-emphasis "ghost".
    expect(accept.className).toBe(reject.className);
    expect(accept.className).toContain('min-w-[11rem]');
  });

  it('links to the privacy policy', () => {
    renderBanner();
    const region = screen.getByRole('region', { name: 'Cookie consent' });
    const link = within(region).getByRole('link', { name: 'Read our Privacy Policy' });
    expect(link).toHaveAttribute('href', '/privacy');
  });
});
