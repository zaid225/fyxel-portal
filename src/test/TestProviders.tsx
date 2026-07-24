// TestProviders — shared provider wrapper for component tests that need i18n
// (`tools` namespace) + a TanStack Query client + a router, without standing
// up the full app graph (Clerk, real backend, etc.). Mirrors the provider
// setup used ad hoc across the shell test suite (see
// `AiPromptShell.validation.test.tsx` for the i18n instance shape and
// `ToolDraftMount.test.tsx` / `ToolShareMount.test.tsx` for the
// QueryClientProvider pattern) so new shell tests can reuse one wrapper
// instead of re-deriving it per file.
//
// Deliberately NOT included (consistent with `src/test/setup.ts`'s policy):
// a Clerk mock. Components that read Clerk-backed hooks (`useAuth`,
// `usePlan`) still need a file-level `vi.mock(...)` — see
// `ProxyToolShell.error.test.tsx` for why (QuotaUpsellActions calls
// `useAuth()`, which throws outside a ClerkProvider).
import { type ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import toolsEn from '../../public/locales/en-US/tools.json';

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(ICU).use(initReactI18next).init({
    lng: 'en-US',
    fallbackLng: 'en-US',
    ns: ['tools'],
    defaultNS: 'tools',
    resources: { 'en-US': { tools: toolsEn } },
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });
  return i18n;
}

export interface TestProvidersProps {
  children: ReactNode;
  /** Router entry to start on. Defaults to '/'. */
  initialEntries?: string[];
}

export function TestProviders({ children, initialEntries = ['/'] }: TestProvidersProps) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return (
    <I18nextProvider i18n={makeI18n()}>
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={initialEntries}>{children}</MemoryRouter>
      </QueryClientProvider>
    </I18nextProvider>
  );
}
