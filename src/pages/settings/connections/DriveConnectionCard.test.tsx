// Tests for DriveConnectionCard — the paid-plan gate on the Phase 1 connect
// surface (Google Drive is a Pro feature).
//
// Covers the entitlement branching:
//   - entitled + disconnected      → "Connect" action.
//   - NOT entitled + disconnected  → upgrade CTA → /pricing (no connect).
//   - NOT entitled + connected     → STILL shows Disconnect (mirrors the
//     backend leaving /status + /disconnect open for downgraded users).
//   - loading                      → skeleton, no action.
//
// The connection + entitlement hooks are mocked; this asserts FE branching.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

// i18n → echo the key so assertions are stable.
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (k: string | string[], o?: { defaultValue?: string }) =>
      o?.defaultValue ?? (Array.isArray(k) ? k[0] : k),
  }),
}));

vi.mock('@clerk/clerk-react', () => ({
  useAuth: () => ({ getToken: async () => 'tok' }),
}));

const connectionState = {
  data: undefined as unknown,
  isLoading: false,
  isError: false,
  isFetching: false,
  refetch: vi.fn(),
};
const disconnectState = { mutate: vi.fn(), isPending: false };
vi.mock('@/features/drive/useDriveConnection', () => ({
  useDriveConnection: () => connectionState,
  useDriveDisconnect: () => disconnectState,
  startDriveConnect: vi.fn(),
}));

const entitlementState = { driveEnabled: true, isLoading: false };
vi.mock('@/features/drive/useDriveEntitlement', () => ({
  useDriveEntitlement: () => entitlementState,
}));

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

import { DriveConnectionCard } from './DriveConnectionCard';

function renderCard() {
  render(
    <MemoryRouter>
      <DriveConnectionCard />
    </MemoryRouter>,
  );
}

describe('DriveConnectionCard plan gate', () => {
  beforeEach(() => {
    connectionState.data = undefined;
    connectionState.isLoading = false;
    connectionState.isError = false;
    connectionState.isFetching = false;
    connectionState.refetch = vi.fn();
    disconnectState.mutate = vi.fn();
    disconnectState.isPending = false;
    entitlementState.driveEnabled = true;
    entitlementState.isLoading = false;
  });

  it('shows the Connect action when entitled and disconnected', () => {
    entitlementState.driveEnabled = true;
    connectionState.data = { connected: false };
    renderCard();

    expect(screen.getByRole('button', { name: 'drive.connect' })).toBeInTheDocument();
    expect(screen.queryByTestId('drive-upgrade-cta')).toBeNull();
  });

  it('shows an upgrade CTA → /pricing when NOT entitled and disconnected', () => {
    entitlementState.driveEnabled = false;
    connectionState.data = { connected: false };
    renderCard();

    const cta = screen.getByTestId('drive-upgrade-cta');
    expect(cta).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'drive.upgrade.cta' });
    expect(link).toHaveAttribute('href', '/pricing');
    // The connect action must NOT be offered to a non-entitled user.
    expect(screen.queryByRole('button', { name: 'drive.connect' })).toBeNull();
  });

  it('still shows Disconnect when connected even after a downgrade (NOT entitled)', () => {
    // Mirrors the backend: /status + /disconnect stay open so a downgraded
    // user can remove an existing connection. Only the connect action is gated.
    entitlementState.driveEnabled = false;
    connectionState.data = { connected: true, accountEmail: 'a@b.com' };
    renderCard();

    expect(screen.getByText('drive.connectedAs')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'drive.disconnect' })).toBeInTheDocument();
    expect(screen.queryByTestId('drive-upgrade-cta')).toBeNull();
  });

  it('renders the loading skeleton (no action) while the connection status loads', () => {
    connectionState.isLoading = true;
    renderCard();

    expect(screen.queryByRole('button', { name: 'drive.connect' })).toBeNull();
    expect(screen.queryByTestId('drive-upgrade-cta')).toBeNull();
  });
});
