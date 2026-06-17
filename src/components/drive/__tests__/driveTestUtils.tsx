// Shared test harness for Drive a11y + snapshot suites (T-GDRIVE-73 / 71 / 94).
//
// Drive components read copy from TWO real namespaces:
//   - `integrations.drive` (status pill, error alert, retry, picker states,
//     scope-upgrade, import/save buttons).
//   - `settings.connections` (the DriveConnectionCard).
// The a11y audit deliberately renders with the REAL English resources (not a
// key-echo stub) so axe sees the actual labels, alt text, and link text a
// screen-reader user would get — a stub that returns the key would mask empty
// or duplicate accessible names.
//
// `useSuspense:false` so a missing async namespace never suspends the tree
// mid-render (tests render synchronously).

import { type ReactElement, type ReactNode } from 'react';
import { render, type RenderOptions } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import integrationsDriveEn from '../../../../public/locales/en-US/integrations.drive.json';
import settingsConnectionsEn from '../../../../public/locales/en-US/settings.connections.json';

/** A fresh i18n instance loaded with the real English Drive namespaces. */
export function makeDriveI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n
    .use(ICU)
    .use(initReactI18next)
    .init({
      lng: 'en-US',
      fallbackLng: 'en-US',
      ns: ['integrations.drive', 'settings.connections'],
      defaultNS: 'integrations.drive',
      resources: {
        'en-US': {
          'integrations.drive': integrationsDriveEn,
          'settings.connections': settingsConnectionsEn,
        },
      },
      interpolation: { escapeValue: false },
      react: { useSuspense: false },
    });
  return i18n;
}

/** Render a Drive surface inside the router + real-i18n providers. */
export function renderDrive(
  ui: ReactElement,
  options?: Omit<RenderOptions, 'wrapper'>,
) {
  const i18n = makeDriveI18n();
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <MemoryRouter>
        <I18nextProvider i18n={i18n}>{children}</I18nextProvider>
      </MemoryRouter>
    );
  }
  return render(ui, { wrapper: Wrapper, ...options });
}
