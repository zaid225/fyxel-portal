import { StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import './index.css';
import App from './App.tsx';
import { i18n } from '@/i18n';
import { ClerkProvider } from '@/providers/ClerkProvider';
import { NotificationsProvider } from '@/providers/NotificationsProvider';
import { ScreenReaderAnnouncerProvider } from '@/lib/accessibility';
import { Toaster } from '@/components/ui/sonner';
import { ErrorBoundary, RootErrorBoundary } from '@/components/ErrorBoundary';
import { NetworkStatusBanner } from '@/components/NetworkStatusBanner';
import { ConsentManager } from '@/components/consent/ConsentManager';
import { useThemeStore } from '@/stores/themeStore';
import { consumeCurrencyParam } from '@/hooks/useCurrency';

// Apply persisted theme mode before first paint (avoids flash).
useThemeStore.getState().initializeMode();

// Honour a cross-subdomain currency handoff (?currency=inr|usd) from the
// landing site (fyxel.com → app.fyxel.com) before any pricing surface reads
// the persisted choice. Persists the explicit choice to `fyxel.currency` (so
// it wins over the geo suggestion) and strips the param from the URL.
consumeCurrencyParam();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <BrowserRouter>
        <I18nextProvider i18n={i18n}>
          <ClerkProvider>
            <QueryClientProvider client={queryClient}>
              {/* PRD-23 §3 / blog-pillars §5: app-level notifications state
                  (unread badge + recent list + realtime lifecycle). Mounted
                  AFTER Clerk + QueryClient (it consumes both) and inside
                  BrowserRouter (nav-refetch). Signed-out users cost zero
                  requests — every query gates on isSignedIn internally. */}
              <NotificationsProvider>
              <ScreenReaderAnnouncerProvider>
                <Suspense fallback={null}>
                  <RootErrorBoundary>
                    <App />
                  </RootErrorBoundary>
                </Suspense>
                <NetworkStatusBanner />
                {/* T-402: cookie-consent banner + preferences dialog. Mounted
                    once at the app root so the banner shows on every page until
                    a choice is recorded. Own Suspense (null fallback) so the
                    lazy `consent` i18n namespace never blocks first paint. */}
                <Suspense fallback={null}>
                  <ConsentManager />
                </Suspense>
                <Toaster richColors position="top-right" />
              </ScreenReaderAnnouncerProvider>
              </NotificationsProvider>
            </QueryClientProvider>
          </ClerkProvider>
        </I18nextProvider>
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>,
);
