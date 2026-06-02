// Tests for TotpEnrollDialog (T-SEC-10 — custom TOTP enrolment that replaced
// the Clerk <UserProfile> widget).
//
// Behaviours pinned here:
//   1. Opening prepares enrolment: user.createTOTP() runs and the base32
//      secret + QR are surfaced.
//   2. Entering the 6-digit code + Verify drives verifyTOTP → reload →
//      createBackupCode and reveals the recovery codes.
//   3. Cancelling BEFORE verification best-effort tears down the unverified
//      factor via user.disableTOTP().
//
// Clerk, the lazy `qrcode` import, sonner, i18n and the a11y announcer are
// mocked at the module boundary.

import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

// jsdom doesn't implement ResizeObserver; the input-otp primitive reaches for
// it in a mount effect. Stub it before any render (same pattern as the
// ResetPassword suite).
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as unknown as { ResizeObserver: typeof ResizeObserverStub }).ResizeObserver =
  ResizeObserverStub;

const useUserMock = vi.fn();

vi.mock('@clerk/clerk-react', () => ({
  useUser: () => useUserMock(),
}));
vi.mock('qrcode', () => ({
  default: { toDataURL: vi.fn().mockResolvedValue('data:image/png;base64,QR') },
}));
vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en-US' } }),
}));
vi.mock('@/lib/accessibility', () => ({
  useAnnounce: () => ({ announce: vi.fn() }),
}));

import { TotpEnrollDialog } from '@/components/settings/TotpEnrollDialog';

interface UserMock {
  createTOTP: ReturnType<typeof vi.fn>;
  verifyTOTP: ReturnType<typeof vi.fn>;
  reload: ReturnType<typeof vi.fn>;
  createBackupCode: ReturnType<typeof vi.fn>;
  disableTOTP: ReturnType<typeof vi.fn>;
}

function buildUser(over: Partial<UserMock> = {}): UserMock {
  return {
    createTOTP: vi
      .fn()
      .mockResolvedValue({ secret: 'BASE32SECRET', uri: 'otpauth://totp/Nexvert:ada' }),
    verifyTOTP: vi.fn().mockResolvedValue(undefined),
    reload: vi.fn().mockResolvedValue(undefined),
    createBackupCode: vi
      .fn()
      .mockResolvedValue({ codes: ['code-1', 'code-2', 'code-3'] }),
    disableTOTP: vi.fn().mockResolvedValue(undefined),
    ...over,
  };
}

function setUser(user: UserMock) {
  useUserMock.mockReturnValue({ user });
}

/** input-otp renders a single underlying <input>; drive it directly. */
function typeCode(code: string) {
  const input = document.querySelector('input');
  if (!input) throw new Error('OTP input not found');
  fireEvent.change(input, { target: { value: code } });
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('TotpEnrollDialog', () => {
  it('prepares enrolment and surfaces the secret + QR on open', async () => {
    const user = buildUser();
    setUser(user);
    render(<TotpEnrollDialog open onOpenChange={vi.fn()} />);

    await waitFor(() => {
      expect(user.createTOTP).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByTestId('mfa-enrol-secret')).toHaveTextContent('BASE32SECRET');
    await waitFor(() => {
      expect(screen.getByTestId('mfa-enrol-qr')).toBeInTheDocument();
    });
  });

  it('verifies the code, issues backup codes, and reveals them', async () => {
    const user = buildUser();
    setUser(user);
    const onEnabled = vi.fn();
    render(<TotpEnrollDialog open onOpenChange={vi.fn()} onEnabled={onEnabled} />);

    await screen.findByTestId('mfa-enrol-secret');
    typeCode('123456');

    await waitFor(() => {
      expect(screen.getByTestId('mfa-enrol-verify')).not.toBeDisabled();
    });
    fireEvent.click(screen.getByTestId('mfa-enrol-verify'));

    await waitFor(() => {
      expect(user.verifyTOTP).toHaveBeenCalledWith({ code: '123456' });
    });
    expect(user.reload).toHaveBeenCalled();
    expect(user.createBackupCode).toHaveBeenCalledTimes(1);

    const codes = await screen.findAllByTestId('mfa-recovery-code');
    expect(codes).toHaveLength(3);
    expect(codes[0]).toHaveTextContent('code-1');
  });

  it('tears down an unverified factor when cancelled before verifying', async () => {
    const user = buildUser();
    setUser(user);
    const onOpenChange = vi.fn();
    render(<TotpEnrollDialog open onOpenChange={onOpenChange} />);

    await screen.findByTestId('mfa-enrol-secret');
    fireEvent.click(screen.getByText('mfa.enroll.cancel'));

    await waitFor(() => {
      expect(user.disableTOTP).toHaveBeenCalledTimes(1);
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
