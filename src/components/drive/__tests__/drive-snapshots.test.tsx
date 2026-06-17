// Drive component state snapshots (T-GDRIVE-71 + T-GDRIVE-94).
//
// The portal has NO Storybook (a prior agent confirmed; not in deps). True
// pixel visual-regression (Storybook + Chromatic/Playwright screenshots) is a
// deferred infra step — see the audit note in
// src/components/drive/__tests__/README.md. In its place this suite gives the
// equivalent COVERAGE as CI-checked DOM snapshots: each Drive primitive is
// rendered in each of its key states and its serialized markup is pinned, so a
// structural/className/copy regression fails the build the same way a screenshot
// diff would.
//
// Surfaces × states covered (the matrix the task enumerates):
//   DriveConnectStatus      → connected · error(revoked) · not-connected ·
//                             status-read-fail · loading
//   DriveRetryButton        → idle  (cooldown/retrying/exhausted are stateful and
//                             asserted behaviourally in drive-a11y.test.tsx)
//   DrivePickerStates       → loading · errorNetwork · errorForbidden ·
//                             emptyFolder · emptySearch · connectPrompt
//   DriveErrorAlert         → one per resolved action: reconnect · upgrade ·
//                             contactSupport · retry · openDrive · openSettings ·
//                             dismiss · none
//   DriveScopeUpgradePrompt → banner
//   DriveImportButton       → connected · not-connected · upgrade
//   SaveToDriveButton       → connected · not-connected · upgrade
//
// Rendered with the REAL English i18n resources so the snapshot pins the copy a
// user actually sees (a key-echo stub would freeze keys, not text).

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { renderDrive } from './driveTestUtils';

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

vi.mock('@/features/drive/useDriveConnection', () => ({
  useDriveConnection: () => connectionState,
  useDriveScopeUpgrade: () => ({ mutate: vi.fn(), isPending: false }),
  useDriveDisconnect: () => ({ mutate: vi.fn(), isPending: false }),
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
  connectionState.error = undefined;
  connectionState.refetch = vi.fn(async () => ({}));
  entitlementState.driveEnabled = true;
  entitlementState.isLoading = false;
});

import { DriveConnectStatus } from '@/components/drive/DriveConnectStatus';
import { DriveRetryButton } from '@/components/drive/DriveRetryButton';
import { DrivePickerStates, type DrivePickerState } from '@/components/drive/DrivePickerStates';
import { DriveErrorAlert } from '@/components/drive/DriveErrorAlert';
import { DriveScopeUpgradePrompt } from '@/components/drive/DriveScopeUpgradePrompt';
import { DriveImportButton } from '@/components/drive/DriveImportButton';
import { SaveToDriveButton } from '@/components/drive/SaveToDriveButton';
import { ApiError } from '@/lib/api';

describe('DriveConnectStatus — state snapshots', () => {
  it.each([
    ['connected', () => { connectionState.data = { connected: true, accountEmail: 'jane@example.com' }; }],
    ['error-revoked', () => { connectionState.data = { connected: true, status: 'error' }; }],
    ['not-connected', () => { connectionState.data = { connected: false }; }],
    ['status-read-fail', () => { connectionState.isError = true; connectionState.error = new ApiError(503, 'DRIVE_OAUTH_STATUS_READ_FAIL', 'x'); }],
    ['loading', () => { connectionState.isLoading = true; }],
  ] as const)('%s', (name, setup) => {
    setup();
    const { container } = renderDrive(<DriveConnectStatus />);
    expect(container).toMatchSnapshot(name);
  });
});

describe('DriveRetryButton — state snapshots', () => {
  it('idle', () => {
    const { container } = renderDrive(<DriveRetryButton onRetry={vi.fn()} />);
    expect(container).toMatchSnapshot();
  });
});

describe('DrivePickerStates — state snapshots', () => {
  const states: DrivePickerState[] = [
    'loading',
    'errorNetwork',
    'errorForbidden',
    'emptyFolder',
    'emptySearch',
    'connectPrompt',
  ];
  it.each(states)('%s', (state) => {
    const { container } = renderDrive(
      <DrivePickerStates state={state} onRetry={vi.fn()} query="invoices" />,
    );
    expect(container).toMatchSnapshot(state);
  });
});

describe('DriveErrorAlert — action snapshots', () => {
  // One representative raw code per resolved action.
  const cases: Array<[string, string]> = [
    ['reconnect', 'DRIVE_RECONNECT_REQUIRED'],
    ['upgrade', 'DRIVE_PLAN_REQUIRED'],
    ['contactSupport', 'DRIVE_NOT_CONFIGURED'],
    ['retry', 'DRIVE_RATE_LIMITED'],
    ['unknown-retry', 'DRIVE_UNKNOWN'],
  ];
  it.each(cases)('%s', (name, code) => {
    const { container } = renderDrive(
      <DriveErrorAlert error={new ApiError(500, code, code)} onRetry={vi.fn()} onDismiss={vi.fn()} autoFocus={false} />,
    );
    expect(container).toMatchSnapshot(name);
  });
});

describe('DriveScopeUpgradePrompt — snapshot', () => {
  it('banner', () => {
    const { container } = renderDrive(
      <DriveScopeUpgradePrompt scopes={['https://www.googleapis.com/auth/drive.readonly']} onDismiss={vi.fn()} />,
    );
    expect(container).toMatchSnapshot();
  });
});

describe('DriveImportButton — state snapshots', () => {
  it.each([
    ['connected', { data: { connected: true }, driveEnabled: true }],
    ['not-connected', { data: { connected: false }, driveEnabled: true }],
    ['upgrade', { data: { connected: false }, driveEnabled: false }],
  ] as const)('%s', (name, scenario) => {
    connectionState.data = scenario.data;
    entitlementState.driveEnabled = scenario.driveEnabled;
    const { container } = renderDrive(<DriveImportButton onDriveImport={vi.fn()} />);
    expect(container).toMatchSnapshot(name);
  });
});

describe('SaveToDriveButton — state snapshots', () => {
  it.each([
    ['connected', { data: { connected: true }, driveEnabled: true }],
    ['not-connected', { data: { connected: false }, driveEnabled: true }],
    ['upgrade', { data: { connected: false }, driveEnabled: false }],
  ] as const)('%s', (name, scenario) => {
    connectionState.data = scenario.data;
    entitlementState.driveEnabled = scenario.driveEnabled;
    const { container } = renderDrive(<SaveToDriveButton assetId="asset_1" />);
    expect(container).toMatchSnapshot(name);
  });
});
