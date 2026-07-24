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

// Auto-recover from stale-deploy chunk failures. Tool pages are lazy-loaded, so
// a tab that still holds the PREVIOUS build's index.html will try to fetch a
// route chunk whose content-hashed filename changed after a redeploy → the
// dynamic import 404s and the page breaks (switching tools "breaks every page"
// until a hard refresh). Vite fires `vite:preloadError` in exactly that case;
// reload ONCE to pick up the fresh index.html + chunk map instead of showing the
// error boundary. Guarded by a short sessionStorage window so a genuinely
// missing chunk can't loop-reload.
window.addEventListener('vite:preloadError', (event) => {
  const KEY = 'fyxel:chunk-reload-at';
  const now = Date.now();
  const last = Number(sessionStorage.getItem(KEY) ?? '0');
  if (now - last > 10_000) {
    sessionStorage.setItem(KEY, String(now));
    event.preventDefault();
    window.location.reload();
  }
});

// Belt-and-suspenders: some browsers surface a failed dynamic import as an
// unhandled rejection ("Failed to fetch dynamically imported module") rather
// than `vite:preloadError`. Treat that the same way.
window.addEventListener('unhandledrejection', (event) => {
  const msg = String((event.reason as { message?: string })?.message ?? event.reason ?? '');
  if (/dynamically imported module|Importing a module script failed|ChunkLoadError/i.test(msg)) {
    const KEY = 'fyxel:chunk-reload-at';
    const now = Date.now();
    const last = Number(sessionStorage.getItem(KEY) ?? '0');
    if (now - last > 10_000) {
      sessionStorage.setItem(KEY, String(now));
      window.location.reload();
    }
  }
});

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
