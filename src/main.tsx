import { StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import './index.css';
import App from './App.tsx';
import { i18n } from '@/i18n';
import { ClerkProvider } from '@/providers/ClerkProvider';
import { ScreenReaderAnnouncerProvider } from '@/lib/accessibility';
import { Toaster } from '@/components/ui/sonner';
import { ErrorBoundary, RootErrorBoundary } from '@/components/ErrorBoundary';
import { NetworkStatusBanner } from '@/components/NetworkStatusBanner';
import { useThemeStore } from '@/stores/themeStore';

// Apply persisted theme mode before first paint (avoids flash).
useThemeStore.getState().initializeMode();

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
              <ScreenReaderAnnouncerProvider>
                <Suspense fallback={null}>
                  <RootErrorBoundary>
                    <App />
                  </RootErrorBoundary>
                </Suspense>
                <NetworkStatusBanner />
                <Toaster richColors position="top-right" />
              </ScreenReaderAnnouncerProvider>
            </QueryClientProvider>
          </ClerkProvider>
        </I18nextProvider>
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>,
);
