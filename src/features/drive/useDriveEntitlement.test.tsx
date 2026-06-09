// Tests for useDriveEntitlement (Google Drive paid-plan gate).
//
// Covers:
//   - Pro/Pro+/Team (driveEnabled: true) → driveEnabled true.
//   - Free/Starter (driveEnabled: false / missing) → driveEnabled false (fails closed).
//   - Anonymous (query disabled) → driveEnabled false, not loading.
//   - Reuses the shared ['me', 'entitlements'] query key (no parallel fetch):
//     a value pre-seeded under that key is read without calling getEntitlements.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

const getEntitlements = vi.fn();
vi.mock('@/lib/billingApi', () => ({
  getEntitlements: (...args: unknown[]) => getEntitlements(...args),
}));

const authState = {
  getAuthToken: vi.fn(async () => 'tok'),
  isAuthenticated: true,
  clerkLoaded: true,
};
vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => authState,
}));

import { useDriveEntitlement, ENTITLEMENTS_QUERY_KEY } from './useDriveEntitlement';

function makeWrapper() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  return { qc, wrapper };
}

function entResponse(driveEnabled: boolean | undefined) {
  return {
    entitlements: {
      planSlug: driveEnabled ? 'pro' : 'free',
      driveEnabled,
    },
    usage: null,
  };
}

describe('useDriveEntitlement', () => {
  beforeEach(() => {
    getEntitlements.mockReset();
    authState.isAuthenticated = true;
    authState.clerkLoaded = true;
  });

  it('reports driveEnabled true for an entitled plan (Pro)', async () => {
    getEntitlements.mockResolvedValue(entResponse(true));
    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useDriveEntitlement(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.driveEnabled).toBe(true);
  });

  it('reports driveEnabled false for a non-entitled plan (Free)', async () => {
    getEntitlements.mockResolvedValue(entResponse(false));
    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useDriveEntitlement(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.driveEnabled).toBe(false);
  });

  it('fails closed (driveEnabled false) when the field is absent from a stale payload', async () => {
    getEntitlements.mockResolvedValue(entResponse(undefined));
    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useDriveEntitlement(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.driveEnabled).toBe(false);
  });

  it('is not loading and not entitled for an anonymous user (query disabled)', async () => {
    authState.isAuthenticated = false;
    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useDriveEntitlement(), { wrapper });
    expect(result.current.isLoading).toBe(false);
    expect(result.current.driveEnabled).toBe(false);
    expect(getEntitlements).not.toHaveBeenCalled();
  });

  it('reuses the shared entitlements cache without a parallel fetch', async () => {
    const { qc, wrapper } = makeWrapper();
    // Pre-seed the cache under the shared key (as pricing/billing would).
    qc.setQueryData(ENTITLEMENTS_QUERY_KEY, entResponse(true));
    const { result } = renderHook(() => useDriveEntitlement(), { wrapper });
    await waitFor(() => expect(result.current.driveEnabled).toBe(true));
    expect(getEntitlements).not.toHaveBeenCalled();
  });
});
