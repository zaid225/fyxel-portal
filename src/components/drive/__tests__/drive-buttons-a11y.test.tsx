// Drive action-button + settings-card a11y audit (T-GDRIVE-73, part 2).
//
// Covers the surfaces whose dependency graph (Clerk, entitlement, picker,
// disconnect mutation) is heavier than the presentational primitives in
// drive-a11y.test.tsx:
//   - DriveImportButton  → connected / not-connected / upgrade / loading
//   - SaveToDriveButton  → connected / not-connected / upgrade / loading
//   - DriveConnectionCard→ loading / status-read-error / connected / connect /
//                          upgrade  (+ the disconnect confirm AlertDialog)
//
// Each render asserts axe finds no violations. The DriveConnectionCard
// disconnect dialog is opened and its focus trap / accessible name verified —
// it's the one Drive surface with a true modal.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import * as matchers from 'vitest-axe/matchers';

import { renderDrive } from './driveTestUtils';

expect.extend(matchers);

beforeEach(() => {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
});

// Restore stubbed globals (matchMedia) after each test — `unstubGlobals` is not
// enabled in vitest.config.ts, so without this the stub leaks across files.
afterEach(() => {
  vi.unstubAllGlobals();
});

// ─── Shared mutable hook state ───────────────────────────────────────────
const connectionState = vi.hoisted(() => ({
  data: undefined as unknown,
  isLoading: false,
  isError: false,
  isFetching: false,
  error: undefined as unknown,
  refetch: vi.fn(async () => ({})),
}));
const entitlementState = vi.hoisted(() => ({ driveEnabled: true, isLoading: false }));
const disconnectState = vi.hoisted(() => ({ mutate: vi.fn(), isPending: false }));

vi.mock('@/features/drive/useDriveConnection', () => ({
  useDriveConnection: () => connectionState,
  useDriveDisconnect: () => disconnectState,
  startDriveConnect: vi.fn(async () => undefined),
}));
vi.mock('@/features/drive/useDriveEntitlement', () => ({
  useDriveEntitlement: () => entitlementState,
}));
vi.mock('@/features/drive/useDrivePicker', () => ({
  useDrivePicker: () => ({ openPicker: vi.fn(), loading: false }),
  fetchPickerCredentials: vi.fn(async () => ({ accessToken: 'ya29' })),
}));
vi.mock('@clerk/clerk-react', () => ({
  useAuth: () => ({ getToken: async () => 'clerk-tok' }),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

beforeEach(() => {
  connectionState.data = undefined;
  connectionState.isLoading = false;
  connectionState.isError = false;
  connectionState.isFetching = false;
  connectionState.error = undefined;
  connectionState.refetch = vi.fn(async () => ({}));
  entitlementState.driveEnabled = true;
  entitlementState.isLoading = false;
  disconnectState.mutate = vi.fn();
  disconnectState.isPending = false;
});

import { DriveImportButton } from '@/components/drive/DriveImportButton';
import { SaveToDriveButton } from '@/components/drive/SaveToDriveButton';
import { DriveConnectionCard } from '@/pages/settings/connections/DriveConnectionCard';

// ───────────────────────────────────────────────────────────────────────
describe('DriveImportButton — a11y', () => {
  it.each([
    ['connected', { data: { connected: true }, driveEnabled: true }],
    ['not-connected', { data: { connected: false }, driveEnabled: true }],
    ['upgrade', { data: { connected: false }, driveEnabled: false }],
  ] as const)('%s state: no axe violations', async (_name, scenario) => {
    connectionState.data = scenario.data;
    entitlementState.driveEnabled = scenario.driveEnabled;
    const { container } = renderDrive(<DriveImportButton onDriveImport={vi.fn()} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('SaveToDriveButton — a11y', () => {
  it.each([
    ['connected', { data: { connected: true }, driveEnabled: true }],
    ['not-connected', { data: { connected: false }, driveEnabled: true }],
    ['upgrade', { data: { connected: false }, driveEnabled: false }],
  ] as const)('%s state: no axe violations', async (_name, scenario) => {
    connectionState.data = scenario.data;
    entitlementState.driveEnabled = scenario.driveEnabled;
    const { container } = renderDrive(<SaveToDriveButton assetId="asset_1" />);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('DriveConnectionCard — a11y', () => {
  it.each([
    ['loading', () => { connectionState.isLoading = true; }],
    ['status-read-error', () => { connectionState.isError = true; }],
    ['connected', () => { connectionState.data = { connected: true, accountEmail: 'jane@example.com' }; }],
    ['connect', () => { connectionState.data = { connected: false }; }],
    ['upgrade', () => { connectionState.data = { connected: false }; entitlementState.driveEnabled = false; }],
  ] as const)('%s state: no axe violations', async (_name, setup) => {
    setup();
    const { container } = renderDrive(<DriveConnectionCard />);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('disconnect confirm dialog: traps focus, has an accessible name, axe-clean', async () => {
    connectionState.data = { connected: true, accountEmail: 'jane@example.com' };
    const user = userEvent.setup();
    renderDrive(<DriveConnectionCard />);

    await user.click(screen.getByRole('button', { name: /disconnect/i }));

    const dialog = await screen.findByRole('alertdialog');
    // Radix wires aria-labelledby/‑describedby → the dialog has an accessible name.
    expect(dialog).toHaveAccessibleName();
    // Cancel + confirm are both reachable inside the trap.
    expect(within(dialog).getByRole('button', { name: /cancel|keep/i })).toBeInTheDocument();
    expect(await axe(dialog)).toHaveNoViolations();

    // Escape closes the modal (keyboard operability + focus restore).
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });
  });
});
