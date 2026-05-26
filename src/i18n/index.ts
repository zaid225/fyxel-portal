// i18n setup (T-200 / PRD-17 §5.3).
//
// This file configures the single `i18next` instance for the public Nexvert app.
// It is imported by `main.tsx` and wrapped in <I18nextProvider> at the root.
//
// Scope owned by T-200:
//   - Library + plugin wiring.
//   - SUPPORTED_LANGUAGES / FALLBACK_LANGUAGE / DEFAULT_NAMESPACE constants.
//   - Detection chain (querystring > localStorage > navigator > htmlTag).
//   - Eager namespaces = 'common', 'nav', 'errors' per PRD-17 §5.10 (resources ship in T-201).
//   - Missing-key telemetry beacon stub (full endpoint lands in T-203).
//
// NOT owned by T-200:
//   - The translation JSON files under public/locales/<lng>/<ns>.json — T-201.
//   - The header <LanguagePicker /> component — T-202.
//   - Existing chrome conversion to t() — T-204.
//   - Spanish + Hindi content — T-205.
//   - Codegen key types — T-206.

import i18next from 'i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import HttpBackend from 'i18next-http-backend';
import ICU from 'i18next-icu';
import { initReactI18next } from 'react-i18next';

export const SUPPORTED_LANGUAGES = ['en-US', 'es-ES', 'hi-IN'] as const;
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

export const FALLBACK_LANGUAGE: SupportedLanguage = 'en-US';
export const DEFAULT_NAMESPACE = 'common';

// Eager namespaces — fetched at boot so first paint never blocks on a route-namespace fetch.
// Per PRD-17 §5.10 ("Common namespace + nav + errors load eagerly on boot") and §15
// ("Common + nav + errors namespaces eagerly loaded: ~4 KB gz combined per language").
// Everything else (auth, dashboard, settings, tools.*, comments, favorites, reports, …)
// is route-lazy and loaded via i18n.loadNamespaces([…]) at the route boundary.
export const EAGER_NAMESPACES = ['common', 'nav', 'errors'] as const;

export const i18n = i18next
  .use(ICU)
  .use(HttpBackend)
  .use(LanguageDetector)
  .use(initReactI18next);

void i18n.init({
  supportedLngs: SUPPORTED_LANGUAGES as unknown as string[],
  fallbackLng: FALLBACK_LANGUAGE,
  defaultNS: DEFAULT_NAMESPACE,
  ns: EAGER_NAMESPACES as unknown as string[],
  load: 'currentOnly',
  backend: {
    loadPath: '/locales/{{lng}}/{{ns}}.json',
  },
  detection: {
    order: ['querystring', 'localStorage', 'navigator', 'htmlTag'],
    caches: ['localStorage'],
    lookupLocalStorage: 'nexvert.lang',
    lookupQuerystring: 'lng',
  },
  interpolation: {
    escapeValue: false,
  },
  saveMissing: true,
  missingKeyHandler: (lngs, ns, key) => {
    if (import.meta.env.PROD) {
      try {
        navigator.sendBeacon(
          '/api/telemetry/i18n-missing',
          JSON.stringify({ lngs, ns, key, path: location.pathname }),
        );
      } catch {
        // sendBeacon may be missing or refused; swallow.
      }
    } else {
      // eslint-disable-next-line no-console
      console.warn(`[i18n] missing: ${ns}:${key} (${Array.isArray(lngs) ? lngs.join(',') : lngs})`);
    }
  },
  react: {
    useSuspense: true,
  },
});
