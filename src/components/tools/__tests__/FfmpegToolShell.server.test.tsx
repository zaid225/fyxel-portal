// FfmpegToolShell — large-file server lane (Task 2).
//
// Regression/contract test: a big file with a `serverJob` wired routes
// through `chooseLane` before the client ffmpeg.wasm path ever runs. For a
// non-Pro user over the hard cap, the shell blocks the run entirely and
// surfaces the upgrade copy — `useMediaConvert().run` must never be called.

import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('@/hooks/usePlan', () => ({ usePlan: () => ({ name: 'Free', isLoaded: true }) }));
vi.mock('@/lib/mediaApi', async (orig) => ({ ...(await orig()), isServerMediaAvailable: () => true }));
const runMock = vi.fn();
vi.mock('@/hooks/useMediaConvert', () => ({ useMediaConvert: () => ({ state: { phase: 'idle', progress: 0 }, run: runMock, startFromDrive: vi.fn(), reset: vi.fn() }) }));

// The blocked-lane error path renders QuotaUpsellActions, which calls
// `@/hooks/useAuth()` — that hook wraps Clerk's hooks + `useQueryClient()`,
// and Clerk hooks throw outside a ClerkProvider. Mock at the same module
// boundary the rest of the shell-test suite uses (see
// `ProxyToolShell.error.test.tsx`) rather than standing up Clerk.
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ isAuthenticated: false }) }));

import { FfmpegToolShell } from '@/components/tools/FfmpegToolShell';
import { TestProviders } from '@/test/TestProviders';

function bigFile(bytes: number): File {
  const f = new File([new Uint8Array(1)], 'big.mp4', { type: 'video/mp4' });
  Object.defineProperty(f, 'size', { value: bytes });
  return f;
}

describe('FfmpegToolShell server lane', () => {
  it('blocks a >250MB file for a non-Pro user with an upgrade message', async () => {
    render(
      <TestProviders>
        <FfmpegToolShell toolId="media.video_compress" toolFullSlug="/tools/media/video-compress" testidPrefix="vc"
          canRun inputs={<div />} buildInputs={() => ({ video: 'data:,' })}
          file={bigFile(300 * 1024 * 1024)} serverJob={() => ({ tool: 'video_compress', params: {} })} />
      </TestProviders>,
    );
    fireEvent.click(screen.getByTestId('vc-run'));
    expect(await screen.findByText(/Upgrade to Pro to process large videos/i)).toBeInTheDocument();
    expect(runMock).not.toHaveBeenCalled();
  });
});
