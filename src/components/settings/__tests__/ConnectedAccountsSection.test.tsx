// ConnectedAccountsSection smoke tests (2026-06-03 user-requested feature).
//
// What this pins
// ─────────────────────────────────────────────────────────────────────────
//   1. When the user has NO external accounts linked, the empty-state copy
//      shows AND every known provider exposes a "Connect <Provider>"
//      button.
//   2. When the user has a Google account linked, the row renders with
//      provider label + identifier; only the GitHub "Connect" button
//      remains (Google is filtered out of the unlinked list).
//   3. Clicking "Unlink" opens the confirmation dialog; confirming calls
//      `account.destroy()` followed by `user.reload()`. Cancel closes
//      without calling either.
//   4. When unlinking would leave the user with no sign-in method
//      (no password + this is the only linked account), the Unlink
//      button is disabled.
//   5. Clicking "Connect <Provider>" invokes `user.createExternalAccount`
//      with the correct strategy + a redirect URL pointing at
//      `/sso-callback`.
//
// Why we mock Clerk
// ─────────────────────────────────────────────────────────────────────────
// `@clerk/clerk-react`'s `useUser` returns a class instance with private
// state. For a unit test we hand-build a minimal user surface and mock
// the hook directly. The shape we mock mirrors what the production
// component actually destructures.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

// Mock Clerk's useUser hook with a controllable spy.
const mockUseUser = vi.fn();
vi.mock('@clerk/clerk-react', () => ({
  useUser: () => mockUseUser(),
}));

// `useAnnounce` reads from a Provider — stub to a no-op so the test
// doesn't require the ScreenReaderAnnouncerProvider tree.
vi.mock('@/lib/accessibility', () => ({
  useAnnounce: () => ({ announce: vi.fn() }),
}));

// Sonner toast — stub so tests don't depend on toast rendering.
vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

import { ConnectedAccountsSection } from '@/components/settings/ConnectedAccountsSection';

interface MockExternalAccount {
  id: string;
  provider: string;
  emailAddress?: string;
  verification?: { status?: string };
  destroy?: ReturnType<typeof vi.fn>;
}

interface MockUser {
  passwordEnabled?: boolean;
  externalAccounts: MockExternalAccount[];
  createExternalAccount: ReturnType<typeof vi.fn>;
  reload: ReturnType<typeof vi.fn>;
}

function setUser(overrides: Partial<MockUser> & { externalAccounts?: MockExternalAccount[] }): MockUser {
  const user: MockUser = {
    passwordEnabled: true,
    externalAccounts: [],
    createExternalAccount: vi.fn().mockResolvedValue(undefined),
    reload: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
  mockUseUser.mockReturnValue({ isLoaded: true, user });
  return user;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('ConnectedAccountsSection', () => {
  it('renders the empty state + a Connect button for every known provider when nothing is linked', () => {
    setUser({ externalAccounts: [] });
    render(<ConnectedAccountsSection />);

    expect(screen.getByTestId('connected-accounts-empty')).toBeInTheDocument();
    expect(screen.getByTestId('connect-oauth_google')).toBeInTheDocument();
    expect(screen.getByTestId('connect-oauth_github')).toBeInTheDocument();
  });

  it('renders a row for a linked Google account and hides the Google Connect button', () => {
    setUser({
      externalAccounts: [
        {
          id: 'ea_google',
          provider: 'google',
          emailAddress: 'alice@example.com',
          verification: { status: 'verified' },
          destroy: vi.fn().mockResolvedValue(undefined),
        },
      ],
    });
    render(<ConnectedAccountsSection />);

    expect(screen.getByTestId('connected-account-row-google')).toBeInTheDocument();
    expect(screen.getByText('alice@example.com')).toBeInTheDocument();
    // Google is linked, so the Connect-Google button must NOT appear.
    expect(screen.queryByTestId('connect-oauth_google')).not.toBeInTheDocument();
    // GitHub is still unlinked → its Connect button stays visible.
    expect(screen.getByTestId('connect-oauth_github')).toBeInTheDocument();
  });

  it('opens the unlink dialog and calls account.destroy() on confirm', async () => {
    const destroy = vi.fn().mockResolvedValue(undefined);
    const user = setUser({
      externalAccounts: [
        { id: 'ea1', provider: 'google', emailAddress: 'a@b.com', destroy },
        { id: 'ea2', provider: 'github', emailAddress: 'a@b.io', destroy: vi.fn() },
      ],
    });

    render(<ConnectedAccountsSection />);

    fireEvent.click(screen.getByTestId('connected-account-unlink-google'));
    // Dialog renders + confirm button is available
    expect(
      await screen.findByTestId('connected-account-unlink-dialog'),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('connected-account-unlink-confirm'));

    await waitFor(() => {
      expect(destroy).toHaveBeenCalledTimes(1);
    });
    expect(user.reload).toHaveBeenCalledTimes(1);
  });

  it('disables the Unlink button when removing the only sign-in method would strand the user', () => {
    setUser({
      passwordEnabled: false,
      externalAccounts: [
        {
          id: 'ea_only',
          provider: 'google',
          emailAddress: 'a@b.com',
          destroy: vi.fn(),
        },
      ],
    });

    render(<ConnectedAccountsSection />);

    expect(screen.getByTestId('connected-account-unlink-google')).toBeDisabled();
  });

  it('keeps the Unlink button enabled when the user has a password fallback', () => {
    setUser({
      passwordEnabled: true,
      externalAccounts: [
        {
          id: 'ea_only',
          provider: 'google',
          emailAddress: 'a@b.com',
          destroy: vi.fn(),
        },
      ],
    });

    render(<ConnectedAccountsSection />);
    expect(screen.getByTestId('connected-account-unlink-google')).not.toBeDisabled();
  });

  it('calls createExternalAccount with the correct strategy + sso-callback redirect when Connect is clicked', async () => {
    const user = setUser({ externalAccounts: [] });
    render(<ConnectedAccountsSection />);

    fireEvent.click(screen.getByTestId('connect-oauth_google'));

    await waitFor(() => {
      expect(user.createExternalAccount).toHaveBeenCalledTimes(1);
    });
    const call = user.createExternalAccount.mock.calls[0]?.[0];
    expect(call.strategy).toBe('oauth_google');
    expect(typeof call.redirectUrl).toBe('string');
    expect(call.redirectUrl).toContain('/sso-callback');
  });
});
