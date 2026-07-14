// Smoke test for the Header `showLogo` prop (2026-05-30 layout restructure).
//
// What this pins
// ─────────────────────────────────────────────────────────────────────────
// User-reported chrome bug: the desktop Header used to render the Fyxel
// logo on the left while the Sidebar's top edge was an empty toggle row.
// The 2026-05-30 fix moved the Logo into the Sidebar's top rail and added
// a `showLogo` opt-out on `<Header>` so the Layout can suppress the
// header-side Logo on desktop without affecting mobile (where the closed
// Sheet means the user still needs a brand mark in the always-visible top
// chrome).
//
// This test pins the prop contract end-to-end via Header (HeaderSkeleton is
// the boot-state mirror and is exercised by the typecheck — the prop names
// match by interface, so a future drift on either side trips CI).

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { Header } from '@/components/layout/Header';

// Bare-minimum Clerk mock — `useAuth().isLoaded === true` so we skip the
// `<HeaderSkeleton>` path and exercise the real `<Header>` markup.
vi.mock('@clerk/clerk-react', () => ({
  useAuth: () => ({ isLoaded: true, isSignedIn: false, userId: null }),
  useUser: () => ({ user: null }),
  SignedIn: ({ children: _ }: { children?: React.ReactNode }) => null,
  SignedOut: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
}));

vi.mock('@/stores/authStore', () => ({
  useAuthStore: (selector: (s: unknown) => unknown) =>
    selector({ isAuthenticated: false }),
}));

// Heavy header sub-components (GlobalSearch, LanguagePicker, UserMenu,
// NotificationBell, FeedbackButton) pull in their own networking / Clerk
// pieces. We're only testing the LOGO branch, so stub them.
vi.mock('@/components/layout/header/GlobalSearch', () => ({
  GlobalSearch: () => <div data-testid="mock-global-search" />,
}));
vi.mock('@/components/i18n/LanguagePicker', () => ({
  LanguagePicker: () => <div data-testid="mock-lang" />,
}));
vi.mock('@/components/layout/header/NotificationBell', () => ({
  NotificationBell: () => null,
}));
vi.mock('@/components/layout/header/UserMenu', () => ({
  UserMenu: () => <div data-testid="mock-user-menu" />,
}));
vi.mock('@/components/feedback/FeedbackButton', () => ({
  FeedbackButton: () => null,
}));
vi.mock('@/components/layout/header/HeaderThemeButton', () => ({
  HeaderThemeButton: () => null,
}));
vi.mock('@/components/layout/header/HeaderModeButton', () => ({
  HeaderModeButton: () => null,
}));

import { vi } from 'vitest';

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(initReactI18next).init({
    lng: 'en-US',
    fallbackLng: 'en-US',
    ns: ['nav'],
    defaultNS: 'nav',
    resources: { 'en-US': { nav: { header: { open_menu: 'Open menu' } } } },
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });
  return i18n;
}

function renderHeader(props: Parameters<typeof Header>[0] = {}) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <I18nextProvider i18n={makeI18n()}>
        <MemoryRouter>
          <Header {...props} />
        </MemoryRouter>
      </I18nextProvider>
    </QueryClientProvider>,
  );
}

describe('Header — showLogo prop', () => {
  it('renders the Fyxel wordmark when showLogo is omitted (default true)', () => {
    renderHeader();
    expect(screen.getByText('Fyxel')).toBeInTheDocument();
  });

  it('renders the Fyxel wordmark when showLogo is explicitly true', () => {
    renderHeader({ showLogo: true });
    expect(screen.getByText('Fyxel')).toBeInTheDocument();
  });

  it('does NOT render the Fyxel wordmark when showLogo is false (desktop sidebar owns the brand)', () => {
    renderHeader({ showLogo: false });
    expect(screen.queryByText('Fyxel')).not.toBeInTheDocument();
  });

  it('still renders the mobile menu button independent of showLogo', () => {
    const onMenuClick = vi.fn();
    renderHeader({
      showLogo: false,
      showMenuButton: true,
      onMenuClick,
    });
    // No Logo because showLogo=false…
    expect(screen.queryByText('Fyxel')).not.toBeInTheDocument();
    // …but the burger button is still present so the Sidebar Sheet
    // remains reachable on mobile.
    expect(screen.getByLabelText(/open menu/i)).toBeInTheDocument();
  });
});
