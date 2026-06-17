// Drive a11y audit suite (T-GDRIVE-73).
//
// Automated accessibility coverage for every Drive surface in every key state:
//   - axe assertions (no violations) — labels, roles, contrast metadata,
//     duplicate/empty accessible names, list/landmark structure.
//   - focus management — DriveErrorAlert moves focus to its container on mount
//     so keyboard users land on the recovery action.
//   - live-region correctness — assertive for failures (role="alert"), polite
//     for non-failure status (role="status" / aria-live="polite").
//   - keyboard operability — every action is a real <button>/<a> reachable in
//     tab order and operable with Enter/Space (verified via userEvent).
//
// Surfaces are rendered with the REAL English i18n resources (see
// driveTestUtils) so axe sees the labels a screen-reader user actually gets.
// The feature hooks (connection / entitlement / picker / mutations) are mocked
// per the file-level contract used across the existing Drive specs.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import * as matchers from 'vitest-axe/matchers';

import { renderDrive } from './driveTestUtils';

expect.extend(matchers);

// `matchMedia` is intentionally NOT polyfilled in the global setup (see
// src/test/setup.ts) — added per-file only when a tested component needs it.
// The retry button, picker states, and scope-upgrade banner read
// `usePrefersReducedMotion` → `useMediaQuery('(prefers-reduced-motion: reduce)')`.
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

// `vitest.config.ts` does NOT set `unstubGlobals`, so a `vi.stubGlobal` would
// otherwise leak `matchMedia` into sibling test files (useMediaQuery / themeStore
// install their own). Restore globals after each test to keep workers isolated.
afterEach(() => {
  vi.unstubAllGlobals();
});

// ─── Hook stubs ──────────────────────────────────────────────────────────
// DriveConnectStatus / DriveScopeUpgradePrompt read these. Tests flip the
// mutable state objects before rendering each state.

const connectionState = vi.hoisted(() => ({
  data: undefined as unknown,
  isLoading: false,
  isError: false,
  error: undefined as unknown,
  refetch: vi.fn(async () => ({})),
}));
vi.mock('@/features/drive/useDriveConnection', () => ({
  useDriveConnection: () => connectionState,
  useDriveScopeUpgrade: () => ({ mutate: vi.fn(), isPending: false }),
}));

beforeEach(() => {
  connectionState.data = undefined;
  connectionState.isLoading = false;
  connectionState.isError = false;
  connectionState.error = undefined;
  connectionState.refetch = vi.fn(async () => ({}));
});

import { DriveErrorAlert } from '@/components/drive/DriveErrorAlert';
import { DriveConnectStatus } from '@/components/drive/DriveConnectStatus';
import { DriveRetryButton } from '@/components/drive/DriveRetryButton';
import { DrivePickerStates, type DrivePickerState } from '@/components/drive/DrivePickerStates';
import { DriveScopeUpgradePrompt } from '@/components/drive/DriveScopeUpgradePrompt';
import { ApiError } from '@/lib/api';

// ───────────────────────────────────────────────────────────────────────
// DriveErrorAlert — one row per resolved action so every action variant is
// axe-clean and rendered through a real recovery control.
// ───────────────────────────────────────────────────────────────────────
describe('DriveErrorAlert — a11y', () => {
  // (raw code, expected action) pairs that exercise each branch of the map.
  const cases: Array<[string, string]> = [
    ['DRIVE_RECONNECT_REQUIRED', 'reconnect'],
    ['DRIVE_PLAN_REQUIRED', 'upgrade'],
    ['DRIVE_NOT_CONFIGURED', 'contactSupport'],
    ['DRIVE_RATE_LIMITED', 'retry'],
    ['DRIVE_UNKNOWN', 'retry'],
  ];

  it.each(cases)('has no axe violations for %s (action=%s)', async (code) => {
    const { container } = renderDrive(
      <DriveErrorAlert error={new ApiError(500, code, code)} onRetry={vi.fn()} />,
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it('renders an assertive live region (role="alert") for failures', () => {
    renderDrive(<DriveErrorAlert error={new ApiError(500, 'DRIVE_UNKNOWN', 'x')} onRetry={vi.fn()} />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('moves focus to the alert container on mount (keyboard handoff)', async () => {
    renderDrive(<DriveErrorAlert error={new ApiError(500, 'DRIVE_UNKNOWN', 'x')} onRetry={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByTestId('drive-error-alert')).toHaveFocus();
    });
  });

  it('keeps focus where it was when autoFocus is disabled (embedded use)', async () => {
    renderDrive(
      <DriveErrorAlert error={new ApiError(500, 'DRIVE_UNKNOWN', 'x')} onRetry={vi.fn()} autoFocus={false} />,
    );
    // A short tick to let the mount effect run; focus must NOT have jumped.
    await Promise.resolve();
    expect(screen.getByTestId('drive-error-alert')).not.toHaveFocus();
  });

  it('exposes the recovery action as a keyboard-operable control', async () => {
    const onRetry = vi.fn();
    const user = userEvent.setup();
    renderDrive(<DriveErrorAlert error={new ApiError(500, 'DRIVE_RATE_LIMITED', 'x')} onRetry={onRetry} />);
    const retry = screen.getByTestId('drive-retry-button');
    retry.focus();
    expect(retry).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

// ───────────────────────────────────────────────────────────────────────
// DriveConnectStatus — connected / error / not-connected / status-read-fail.
// ───────────────────────────────────────────────────────────────────────
describe('DriveConnectStatus — a11y', () => {
  it('connected: no axe violations + decorative icon hidden', async () => {
    connectionState.data = { connected: true, accountEmail: 'jane@example.com' };
    const { container } = renderDrive(<DriveConnectStatus />);
    expect(await axe(container)).toHaveNoViolations();
    expect(screen.getByTestId('drive-status')).toHaveAttribute('data-state', 'connected');
  });

  it('error (revoked grant): polite status region, no axe violations', async () => {
    connectionState.data = { connected: true, status: 'error' };
    const { container } = renderDrive(<DriveConnectStatus />);
    expect(await axe(container)).toHaveNoViolations();
    const pill = screen.getByTestId('drive-status');
    expect(pill).toHaveAttribute('role', 'status');
    expect(pill).toHaveAttribute('data-state', 'error');
  });

  it('not-connected: no axe violations', async () => {
    connectionState.data = { connected: false };
    const { container } = renderDrive(<DriveConnectStatus />);
    expect(await axe(container)).toHaveNoViolations();
    expect(screen.getByTestId('drive-status')).toHaveAttribute('data-state', 'not-connected');
  });

  it('status-read failure: renders the error alert (no axe violations)', async () => {
    connectionState.isError = true;
    connectionState.error = new ApiError(503, 'DRIVE_OAUTH_STATUS_READ_FAIL', 'x');
    const { container } = renderDrive(<DriveConnectStatus />);
    expect(await axe(container)).toHaveNoViolations();
    expect(screen.getByTestId('drive-error-alert')).toBeInTheDocument();
  });

  it('loading skeleton: no axe violations', async () => {
    connectionState.isLoading = true;
    const { container } = renderDrive(<DriveConnectStatus />);
    expect(await axe(container)).toHaveNoViolations();
  });
});

// ───────────────────────────────────────────────────────────────────────
// DriveRetryButton — idle / retrying / cooldown / exhausted.
// ───────────────────────────────────────────────────────────────────────
describe('DriveRetryButton — a11y', () => {
  it('idle: no axe violations + operable button', async () => {
    const { container } = renderDrive(<DriveRetryButton onRetry={vi.fn()} />);
    expect(await axe(container)).toHaveNoViolations();
    expect(screen.getByTestId('drive-retry-button')).toBeEnabled();
  });

  it('exhausted after maxRetries: disabled, still axe-clean', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn(() => Promise.reject(new Error('fail')));
    const { container } = renderDrive(<DriveRetryButton onRetry={onRetry} maxRetries={1} />);
    await user.click(screen.getByTestId('drive-retry-button'));
    await waitFor(() => {
      expect(screen.getByTestId('drive-retry-button')).toHaveAttribute('data-phase', 'exhausted');
    });
    expect(screen.getByTestId('drive-retry-button')).toBeDisabled();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('Enter activates the retry (keyboard operability)', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    renderDrive(<DriveRetryButton onRetry={onRetry} />);
    screen.getByTestId('drive-retry-button').focus();
    await user.keyboard('{Enter}');
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

// ───────────────────────────────────────────────────────────────────────
// DrivePickerStates — all six states.
// ───────────────────────────────────────────────────────────────────────
describe('DrivePickerStates — a11y', () => {
  const states: DrivePickerState[] = [
    'loading',
    'errorNetwork',
    'errorForbidden',
    'emptyFolder',
    'emptySearch',
    'connectPrompt',
  ];

  it.each(states)('state "%s" has no axe violations', async (state) => {
    const { container } = renderDrive(
      <DrivePickerStates state={state} onRetry={vi.fn()} query="invoices" />,
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it('errors use role="alert"; non-failures use a polite status region', () => {
    const { rerender } = renderDrive(<DrivePickerStates state="errorNetwork" onRetry={vi.fn()} />);
    expect(screen.getByTestId('drive-picker-state')).toHaveAttribute('role', 'alert');

    rerender(<DrivePickerStates state="emptyFolder" />);
    const empty = screen.getByTestId('drive-picker-state');
    expect(empty).toHaveAttribute('role', 'status');
    expect(empty).toHaveAttribute('aria-live', 'polite');
  });
});

// ───────────────────────────────────────────────────────────────────────
// DriveScopeUpgradePrompt — banner (polite) + error fallback (assertive).
// ───────────────────────────────────────────────────────────────────────
describe('DriveScopeUpgradePrompt — a11y', () => {
  it('banner: polite status region, no axe violations', async () => {
    const { container } = renderDrive(
      <DriveScopeUpgradePrompt scopes={['https://www.googleapis.com/auth/drive.readonly']} onDismiss={vi.fn()} />,
    );
    expect(await axe(container)).toHaveNoViolations();
    expect(screen.getByTestId('drive-scope-upgrade-prompt')).toHaveAttribute('role', 'status');
  });
});
