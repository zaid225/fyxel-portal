// Tests for DriveImportButton (Google Drive Phase 2 — Import; Part A reality fix).
//
// Covers the two connection-gated render states + the repointed import path:
// on pick the button forwards the file + the picker access token to the host
// via `onDriveImport` (which the host wires into the node media pipeline) — it
// no longer POSTs the Hono `/api/tools/:slug/run` no-op. The Picker SDK is
// mocked through the feature hook; this asserts the FE branching, not Google.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

// i18n → echo the key (or its defaultValue) so assertions are stable.
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (k: string | string[], o?: { defaultValue?: string }) =>
      o?.defaultValue ?? (Array.isArray(k) ? k[0] : k),
  }),
}));

const connectionState = { data: undefined as unknown, isLoading: false, refetch: vi.fn() };
vi.mock('@/features/drive/useDriveConnection', () => ({
  useDriveConnection: () => connectionState,
}));

// Entitled by default; individual tests flip `driveEnabled` to exercise the gate.
const entitlementState = { driveEnabled: true, isLoading: false };
vi.mock('@/features/drive/useDriveEntitlement', () => ({
  useDriveEntitlement: () => entitlementState,
}));

const toastError = vi.fn();
vi.mock('sonner', () => ({
  toast: { error: (...args: unknown[]) => toastError(...args) },
}));

const openPicker = vi.fn();
vi.mock('@/features/drive/useDrivePicker', () => ({
  useDrivePicker: () => ({ openPicker, loading: false }),
}));

import { DriveImportButton } from './DriveImportButton';

function renderButton(onDriveImport = vi.fn()) {
  render(
    <MemoryRouter>
      <DriveImportButton onDriveImport={onDriveImport} />
    </MemoryRouter>,
  );
  return { onDriveImport };
}

describe('DriveImportButton', () => {
  beforeEach(() => {
    openPicker.mockReset();
    toastError.mockReset();
    connectionState.refetch = vi.fn();
    entitlementState.driveEnabled = true;
    entitlementState.isLoading = false;
  });

  it('renders the connect deep-link when Drive is not connected', () => {
    connectionState.data = { connected: false };
    connectionState.isLoading = false;
    renderButton();

    const link = screen.getByRole('link');
    expect(link).toHaveTextContent('importButton.connect');
    expect(link).toHaveAttribute('href', '/settings/connections');
  });

  it('renders the import action when Drive is connected', () => {
    connectionState.data = { connected: true };
    connectionState.isLoading = false;
    renderButton();

    const button = screen.getByRole('button');
    expect(button).toHaveTextContent('importButton.idle');
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('renders a disabled placeholder while the connection status loads', () => {
    connectionState.data = undefined;
    connectionState.isLoading = true;
    renderButton();

    const button = screen.getByRole('button');
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent('importButton.idle');
  });

  it('forwards the picked file + picker access token to the host on pick (node flow, no Hono /run)', async () => {
    connectionState.data = { connected: true };
    connectionState.isLoading = false;

    // Simulate the picker resolving with one selection + its creds.
    openPicker.mockImplementation(async ({ onPicked }) => {
      onPicked(
        [{ fileId: 'drv_1', name: 'clip.mp4', mimeType: 'video/mp4', sizeBytes: 2048 }],
        { accessToken: 'ya29.AT' },
      );
    });

    const { onDriveImport } = renderButton();
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();

    await user.click(screen.getByRole('button'));

    expect(openPicker).toHaveBeenCalledTimes(1);
    expect(onDriveImport).toHaveBeenCalledWith({
      fileId: 'drv_1',
      accessToken: 'ya29.AT',
      name: 'clip.mp4',
      mimeType: 'video/mp4',
      sizeBytes: 2048,
    });
  });

  it('renders an upgrade CTA → /pricing when the plan does not include Drive', () => {
    entitlementState.driveEnabled = false;
    connectionState.data = { connected: false };
    connectionState.isLoading = false;
    renderButton();

    const link = screen.getByRole('link');
    expect(link).toHaveTextContent('importButton.upgrade');
    expect(link).toHaveAttribute('href', '/pricing');
  });

  it('shows the upgrade CTA even when Drive is connected but the plan was downgraded', () => {
    // Entitlement gate takes precedence over connection status: a downgraded
    // user gets the upgrade prompt here (they can still disconnect from settings).
    entitlementState.driveEnabled = false;
    connectionState.data = { connected: true };
    connectionState.isLoading = false;
    renderButton();

    const link = screen.getByRole('link');
    expect(link).toHaveAttribute('href', '/pricing');
    expect(openPicker).not.toHaveBeenCalled();
  });

  it('renders a disabled placeholder while the entitlement is still loading', () => {
    entitlementState.driveEnabled = false;
    entitlementState.isLoading = true;
    connectionState.data = { connected: true };
    connectionState.isLoading = false;
    renderButton();

    const button = screen.getByRole('button');
    expect(button).toBeDisabled();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('maps a 403 DRIVE_PLAN_REQUIRED from the picker to an upgrade toast', async () => {
    entitlementState.driveEnabled = true; // UI passes; stale cache lets them through
    connectionState.data = { connected: true };
    connectionState.isLoading = false;
    const { ApiError } = await import('@/lib/api');
    openPicker.mockRejectedValue(
      new ApiError(403, 'DRIVE_PLAN_REQUIRED', 'DRIVE_PLAN_REQUIRED'),
    );

    renderButton();
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button'));

    // The mocked `t` returns defaultValue: describeError passes the code; the
    // upgrade action passes 'Upgrade to Pro'.
    expect(toastError).toHaveBeenCalledWith(
      'DRIVE_PLAN_REQUIRED',
      expect.objectContaining({ action: expect.objectContaining({ label: 'Upgrade to Pro' }) }),
    );
  });
});
