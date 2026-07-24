// FfmpegToolShell — large-file server lane (Task 2).
//
// Regression/contract tests:
// 1. A big file with a `serverJob` wired routes through `chooseLane` before
//    the client ffmpeg.wasm path ever runs. For a non-Pro user over the hard
//    cap, the shell blocks the run entirely and surfaces the upgrade copy —
//    `useMediaConvert().run` must never be called.
// 2. A Pro-tier user (including the `pro_plus` "Pro+" slug — see
//    FfmpegToolShell's `PRO_SATISFYING_PLANS`) with a >50MB file routes to
//    the server lane and calls `useMediaConvert().run` with the file + the
//    page's `serverJob()` descriptor.
// 3. A completed server job (`media.state.phase === 'completed'`) surfaces
//    the download affordance via the state-sync effect.
// 4. Cancelling a running server job calls `useMediaConvert().reset()` and
//    reverts the shell out of the server lane.
// 5. (Final-fix pass) A failed server job's media-API error code maps to the
//    shell's upsell error code: 'payment_required' -> QUOTA_EXCEEDED, which
//    surfaces the QuotaUpsellActions "Buy credits" CTA for a signed-in user.
// 6. (Final-fix pass) The Run button is disabled — and a "Checking your
//    plan…" hint shown — while a server-eligible file is picked but the
//    plan hasn't loaded yet (`isLoaded: false`), so a Pro user's large file
//    never gets misrouted to the blocked lane on the not-yet-loaded 'free'
//    default.

import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

// `vi.mock` factories are hoisted above imports, so any outer-scope state
// they close over must itself be created via `vi.hoisted` (plain `let`s
// declared below the mocks would not exist yet when the factory runs).
const mocks = vi.hoisted(() => ({
  plan: { name: 'Free', planKey: 'free', isLoaded: true } as { name: string; planKey: string; isLoaded: boolean },
  mediaState: { phase: 'idle', progress: 0 } as Record<string, unknown>,
  auth: { isAuthenticated: false } as { isAuthenticated: boolean },
  run: vi.fn(),
  reset: vi.fn(),
}));

vi.mock('@/hooks/usePlan', () => ({ usePlan: () => mocks.plan }));
vi.mock('@/lib/mediaApi', async (orig) => ({ ...(await orig()), isServerMediaAvailable: () => true }));
vi.mock('@/hooks/useMediaConvert', () => ({
  useMediaConvert: () => ({ state: mocks.mediaState, run: mocks.run, startFromDrive: vi.fn(), reset: mocks.reset }),
}));

// The blocked-lane error path renders QuotaUpsellActions, which calls
// `@/hooks/useAuth()` — that hook wraps Clerk's hooks + `useQueryClient()`,
// and Clerk hooks throw outside a ClerkProvider. Mock at the same module
// boundary the rest of the shell-test suite uses (see
// `ProxyToolShell.error.test.tsx`) rather than standing up Clerk. Mutable via
// `mocks.auth` so the QUOTA_EXCEEDED "Buy credits" test can flip it on.
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => mocks.auth }));

import { FfmpegToolShell } from '@/components/tools/FfmpegToolShell';
import { TestProviders } from '@/test/TestProviders';

function bigFile(bytes: number): File {
  const f = new File([new Uint8Array(1)], 'big.mp4', { type: 'video/mp4' });
  Object.defineProperty(f, 'size', { value: bytes });
  return f;
}

function renderShell(file: File) {
  return render(
    <TestProviders>
      <FfmpegToolShell toolId="media.video_compress" toolFullSlug="/tools/media/video-compress" testidPrefix="vc"
        canRun inputs={<div />} buildInputs={() => ({ video: 'data:,' })}
        file={file} serverJob={() => ({ tool: 'video_compress', params: { quality: 'balanced', speed: 'medium' } })} />
    </TestProviders>,
  );
}

beforeEach(() => {
  mocks.plan = { name: 'Free', planKey: 'free', isLoaded: true };
  mocks.mediaState = { phase: 'idle', progress: 0 };
  mocks.auth = { isAuthenticated: false };
  mocks.run.mockReset();
  mocks.reset.mockReset();
});

describe('FfmpegToolShell server lane', () => {
  it('blocks a >250MB file for a non-Pro user with an upgrade message', async () => {
    renderShell(bigFile(300 * 1024 * 1024));
    fireEvent.click(screen.getByTestId('vc-run'));
    expect(await screen.findByText(/Upgrade to Pro to process large videos/i)).toBeInTheDocument();
    expect(mocks.run).not.toHaveBeenCalled();
  });

  it('routes a Pro user with a large file to the server, calling useMediaConvert.run with the file + serverJob descriptor', async () => {
    mocks.plan = { name: 'Pro', planKey: 'pro', isLoaded: true };
    const file = bigFile(60 * 1024 * 1024);
    renderShell(file);
    fireEvent.click(screen.getByTestId('vc-run'));
    expect(mocks.run).toHaveBeenCalledWith(file, 'video_compress', { quality: 'balanced', speed: 'medium' });
  });

  it('pro_plus ("Pro+") also routes a large file to the server (not just pro/team)', async () => {
    mocks.plan = { name: 'Pro+', planKey: 'pro_plus', isLoaded: true };
    const file = bigFile(60 * 1024 * 1024);
    renderShell(file);
    fireEvent.click(screen.getByTestId('vc-run'));
    expect(mocks.run).toHaveBeenCalledWith(file, 'video_compress', { quality: 'balanced', speed: 'medium' });
  });

  it('surfaces the download affordance once the server job completes', async () => {
    mocks.plan = { name: 'Pro', planKey: 'pro', isLoaded: true };
    mocks.mediaState = { phase: 'completed', progress: 100, downloadUrl: 'https://x/out.mp4', downloadName: 'out.mp4' };
    renderShell(bigFile(60 * 1024 * 1024));
    fireEvent.click(screen.getByTestId('vc-run'));
    const download = await screen.findByTestId('vc-download');
    expect(download).toHaveAttribute('href', 'https://x/out.mp4');
  });

  it('cancelling a running server job calls useMediaConvert.reset and reverts the shell out of server mode', async () => {
    mocks.plan = { name: 'Pro', planKey: 'pro', isLoaded: true };
    mocks.mediaState = { phase: 'processing', progress: 40 };
    renderShell(bigFile(60 * 1024 * 1024));
    fireEvent.click(screen.getByTestId('vc-run'));
    const cancelBtn = await screen.findByTestId('vc-cancel');
    fireEvent.click(cancelBtn);
    expect(mocks.reset).toHaveBeenCalled();
    // Reverted to idle: the Cancel button (server-only, shown while running)
    // is gone and the run button is enabled again (not stuck 'running').
    expect(screen.queryByTestId('vc-cancel')).not.toBeInTheDocument();
  });

  it('maps a payment_required server failure to the QUOTA_EXCEEDED upsell (Buy credits shown for a signed-in user)', async () => {
    mocks.plan = { name: 'Pro', planKey: 'pro', isLoaded: true };
    mocks.auth = { isAuthenticated: true };
    mocks.mediaState = { phase: 'failed', progress: 40, error: 'Video minutes exhausted', errorCode: 'payment_required' };
    renderShell(bigFile(60 * 1024 * 1024));
    fireEvent.click(screen.getByTestId('vc-run'));
    // QuotaUpsellActions only renders "Buy credits" when errorCode === 'QUOTA_EXCEEDED'
    // AND the user is signed in — confirms the mapping landed, not just any error.
    expect(await screen.findByTestId('shell-buy-credits')).toBeInTheDocument();
  });

  it('maps a too_many_requests server failure to the rate-limit upsell copy ("See plans & pricing")', async () => {
    mocks.plan = { name: 'Pro', planKey: 'pro', isLoaded: true };
    mocks.mediaState = { phase: 'failed', progress: 10, error: 'Slow down', errorCode: 'too_many_requests' };
    renderShell(bigFile(60 * 1024 * 1024));
    fireEvent.click(screen.getByTestId('vc-run'));
    expect(await screen.findByText(/See plans & pricing/i)).toBeInTheDocument();
  });

  it('disables Run and shows "Checking your plan…" for a server-eligible file while the plan is still loading', () => {
    mocks.plan = { name: 'Free', planKey: 'free', isLoaded: false };
    renderShell(bigFile(60 * 1024 * 1024));
    expect(screen.getByTestId('vc-run')).toBeDisabled();
    expect(screen.getByTestId('vc-checking-plan')).toBeInTheDocument();
    // Never attempts to run while gated, regardless of click.
    fireEvent.click(screen.getByTestId('vc-run'));
    expect(mocks.run).not.toHaveBeenCalled();
  });
});
