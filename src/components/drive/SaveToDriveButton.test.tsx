// Tests for SaveToDriveButton (Google Drive Phase 3 — Export; Part B Task B2).
//
// Covers the two connection-gated render states + the export path: on click the
// button fetches a FRESH picker access token, hands it + the output asset id to
// node (`exportToDrive`), and toasts success with an "Open" action linking the
// returned webViewLink. Drive/node are mocked; this asserts the FE branching,
// not the network calls themselves.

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

const getToken = vi.fn();
vi.mock('@clerk/clerk-react', () => ({
  useAuth: () => ({ getToken }),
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

const fetchPickerCredentials = vi.fn();
vi.mock('@/features/drive/useDrivePicker', () => ({
  fetchPickerCredentials: (...args: unknown[]) => fetchPickerCredentials(...args),
}));

const exportToDrive = vi.fn();
vi.mock('@/lib/mediaApi', () => ({
  exportToDrive: (...args: unknown[]) => exportToDrive(...args),
}));

const toastSuccess = vi.fn();
const toastError = vi.fn();
vi.mock('sonner', () => ({
  toast: {
    success: (...args: unknown[]) => toastSuccess(...args),
    error: (...args: unknown[]) => toastError(...args),
  },
}));

import { SaveToDriveButton } from './SaveToDriveButton';

function renderButton(props?: { assetId?: string; filename?: string }) {
  render(
    <MemoryRouter>
      <SaveToDriveButton assetId={props?.assetId ?? 'asset_1'} filename={props?.filename} />
    </MemoryRouter>,
  );
}

describe('SaveToDriveButton', () => {
  beforeEach(() => {
    getToken.mockReset();
    fetchPickerCredentials.mockReset();
    exportToDrive.mockReset();
    toastSuccess.mockReset();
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
    expect(link).toHaveTextContent('saveToDrive.connect');
    expect(link).toHaveAttribute('href', '/settings/connections');
  });

  it('renders the save action when Drive is connected', () => {
    connectionState.data = { connected: true };
    connectionState.isLoading = false;
    renderButton();

    const button = screen.getByRole('button');
    expect(button).toHaveTextContent('saveToDrive.idle');
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('renders a disabled placeholder while the connection status loads', () => {
    connectionState.data = undefined;
    connectionState.isLoading = true;
    renderButton();

    const button = screen.getByRole('button');
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent('saveToDrive.idle');
  });

  it('fetches a fresh picker token, exports the asset, and toasts success with an Open action', async () => {
    connectionState.data = { connected: true };
    connectionState.isLoading = false;
    getToken.mockResolvedValue('clerk_tok');
    fetchPickerCredentials.mockResolvedValue({ accessToken: 'ya29.AT', appId: 'a', apiKey: 'k' });
    exportToDrive.mockResolvedValue({
      driveFileId: 'drv_file_1',
      webViewLink: 'https://drive.google.com/file/d/drv_file_1/view',
    });

    renderButton({ assetId: 'asset_42', filename: 'out.mp4' });
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button'));

    expect(fetchPickerCredentials).toHaveBeenCalledWith('clerk_tok');
    expect(exportToDrive).toHaveBeenCalledWith('clerk_tok', {
      assetId: 'asset_42',
      driveAccessToken: 'ya29.AT',
      filename: 'out.mp4',
    });
    expect(toastSuccess).toHaveBeenCalledWith(
      'saveToDrive.saved',
      expect.objectContaining({ action: expect.objectContaining({ label: 'saveToDrive.open' }) }),
    );
  });

  it('toasts success without an Open action when Drive returns no webViewLink', async () => {
    connectionState.data = { connected: true };
    connectionState.isLoading = false;
    getToken.mockResolvedValue('clerk_tok');
    fetchPickerCredentials.mockResolvedValue({ accessToken: 'ya29.AT', appId: 'a', apiKey: 'k' });
    exportToDrive.mockResolvedValue({ driveFileId: 'drv_file_2', webViewLink: null });

    renderButton();
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button'));

    expect(toastSuccess).toHaveBeenCalledWith('saveToDrive.saved');
  });

  it('shows a reconnect prompt + refetches when the token is expired (DRIVE_NOT_CONNECTED)', async () => {
    connectionState.data = { connected: true };
    connectionState.isLoading = false;
    getToken.mockResolvedValue('clerk_tok');
    // The picker-token route surfaces an expired connection as a typed ApiError.
    const { ApiError } = await import('@/lib/api');
    fetchPickerCredentials.mockRejectedValue(new ApiError(400, 'DRIVE_NOT_CONNECTED', 'DRIVE_NOT_CONNECTED'));

    renderButton();
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button'));

    expect(exportToDrive).not.toHaveBeenCalled();
    // The mocked `t` returns the supplied defaultValue: describeError passes the
    // code as defaultValue, and the reconnect action passes 'Reconnect Drive'.
    expect(toastError).toHaveBeenCalledWith(
      'DRIVE_NOT_CONNECTED',
      expect.objectContaining({ action: expect.objectContaining({ label: 'Reconnect Drive' }) }),
    );
    expect(connectionState.refetch).toHaveBeenCalled();
  });

  it('renders an upgrade CTA → /pricing when the plan does not include Drive', () => {
    entitlementState.driveEnabled = false;
    connectionState.data = { connected: false };
    connectionState.isLoading = false;
    renderButton();

    const link = screen.getByRole('link');
    expect(link).toHaveTextContent('saveToDrive.upgrade');
    expect(link).toHaveAttribute('href', '/pricing');
  });

  it('shows the upgrade CTA even when Drive is connected but the plan was downgraded', () => {
    entitlementState.driveEnabled = false;
    connectionState.data = { connected: true };
    connectionState.isLoading = false;
    renderButton();

    const link = screen.getByRole('link');
    expect(link).toHaveAttribute('href', '/pricing');
    expect(exportToDrive).not.toHaveBeenCalled();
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

  it('maps a 403 DRIVE_PLAN_REQUIRED from the export call to an upgrade toast', async () => {
    entitlementState.driveEnabled = true; // UI passes; stale cache lets them through
    connectionState.data = { connected: true };
    connectionState.isLoading = false;
    getToken.mockResolvedValue('clerk_tok');
    fetchPickerCredentials.mockResolvedValue({ accessToken: 'ya29.AT', appId: 'a', apiKey: 'k' });
    const { ApiError } = await import('@/lib/api');
    exportToDrive.mockRejectedValue(
      new ApiError(403, 'DRIVE_PLAN_REQUIRED', 'DRIVE_PLAN_REQUIRED'),
    );

    renderButton();
    const { default: userEvent } = await import('@testing-library/user-event');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button'));

    expect(toastError).toHaveBeenCalledWith(
      'DRIVE_PLAN_REQUIRED',
      expect.objectContaining({ action: expect.objectContaining({ label: 'Upgrade to Pro' }) }),
    );
  });
});
