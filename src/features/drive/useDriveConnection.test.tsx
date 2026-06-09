// Tests for the Drive connection hooks (Google Drive Phase 1 — Connect).
//
// Covers:
//   - useDriveConnection() reports the disconnected state from the
//     { success, data } status envelope.
//   - useDriveConnection() unwraps the connected state (accountEmail).
//   - useDriveDisconnect() POSTs and invalidates the ['drive'] cache.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

const apiGet = vi.fn();
const apiPost = vi.fn();

vi.mock('@/lib/api', () => ({
  api: {
    get: (...args: unknown[]) => apiGet(...args),
    post: (...args: unknown[]) => apiPost(...args),
  },
  ApiError: class ApiError extends Error {
    status = 0;
    code = 'TEST';
  },
}));

vi.mock('@clerk/clerk-react', () => ({
  useAuth: () => ({ getToken: async () => 'tok' }),
}));

import {
  useDriveConnection,
  useDriveDisconnect,
  startDriveConnect,
} from './useDriveConnection';

function makeWrapper() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  return { qc, wrapper };
}

describe('useDriveConnection', () => {
  beforeEach(() => {
    apiGet.mockReset();
    apiPost.mockReset();
  });

  it('reports disconnected state', async () => {
    apiGet.mockResolvedValue({ success: true, data: { connected: false } });
    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useDriveConnection(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.data?.connected).toBe(false);
    expect(apiGet).toHaveBeenCalledWith(
      '/api/drive/status',
      expect.objectContaining({ token: 'tok' }),
    );
  });

  it('unwraps the connected state', async () => {
    apiGet.mockResolvedValue({
      success: true,
      data: { connected: true, accountEmail: 'a@b.com' },
    });
    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useDriveConnection(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.data?.connected).toBe(true);
    expect(result.current.data?.accountEmail).toBe('a@b.com');
  });

  it('disconnect posts and invalidates the drive cache', async () => {
    apiPost.mockResolvedValue({ success: true, data: { disconnected: true } });
    const { qc, wrapper } = makeWrapper();
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');
    const { result } = renderHook(() => useDriveDisconnect(), { wrapper });
    await result.current.mutateAsync();
    expect(apiPost).toHaveBeenCalledWith(
      '/api/drive/disconnect',
      {},
      expect.objectContaining({ token: 'tok' }),
    );
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['drive'] });
  });
});

describe('startDriveConnect', () => {
  beforeEach(() => {
    apiGet.mockReset();
    apiPost.mockReset();
  });

  it('fetches the consent URL then navigates the top frame to it', async () => {
    apiGet.mockResolvedValue({ success: true, data: { url: 'https://accounts.google.com/o/oauth2/v2/auth?x=1' } });
    const assign = vi.fn();
    const original = window.location;
    Object.defineProperty(window, 'location', { value: { ...original, assign }, writable: true });

    await startDriveConnect('tok');

    expect(apiGet).toHaveBeenCalledWith(
      '/api/drive/connect/start',
      expect.objectContaining({ token: 'tok' }),
    );
    expect(assign).toHaveBeenCalledWith('https://accounts.google.com/o/oauth2/v2/auth?x=1');

    Object.defineProperty(window, 'location', { value: original, writable: true });
  });

  it('propagates an ApiError without navigating when the backend rejects', async () => {
    const err = Object.assign(new Error('nope'), { status: 503, code: 'DRIVE_NOT_CONFIGURED' });
    apiGet.mockRejectedValue(err);
    const assign = vi.fn();
    const original = window.location;
    Object.defineProperty(window, 'location', { value: { ...original, assign }, writable: true });

    await expect(startDriveConnect('tok')).rejects.toThrow('nope');
    expect(assign).not.toHaveBeenCalled();

    Object.defineProperty(window, 'location', { value: original, writable: true });
  });
});
