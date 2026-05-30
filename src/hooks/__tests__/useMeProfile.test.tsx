// Unit tests for useMeProfile (PRD-10 §6.2 / §6.5–§6.7).
//
// Contract pinned here:
//   1. useMeProfile threads the Clerk bearer token and unwraps `res.profile`
//      from the GET /api/me/profile envelope.
//   2. The query short-circuits retries on 401/403 (lib/api.ts header policy).
//   3. useUpdateProfile PATCHes the partial body to /api/me/profile and
//      returns the canonical post-write `profile`.
//
// Same canonical TanStack-Query-hook scaffold as useDrafts.test.tsx: Clerk
// mocked at the module boundary, api.* spied, fresh QueryClient per renderHook
// with retry collapsed so the hook's OWN retry callback is what we verify.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

vi.mock('@clerk/clerk-react', () => ({
  useAuth: vi.fn(),
}));

import {
  useMeProfile,
  useUpdateProfile,
  type MeProfile,
} from '@/hooks/useMeProfile';
import { api, ApiError } from '@/lib/api';
import { useAuth as useClerkAuthMock } from '@clerk/clerk-react';

const clerkAuthMock = vi.mocked(useClerkAuthMock);

function clerkStub(getToken: () => Promise<string | null>): ReturnType<typeof useClerkAuthMock> {
  return { getToken } as ReturnType<typeof useClerkAuthMock>;
}

function makeClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, retryDelay: 0, gcTime: 0, staleTime: 0 },
      mutations: { retry: false, retryDelay: 0 },
    },
  });
}

function makeWrapper(client: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

function buildProfile(overrides: Partial<MeProfile> = {}): MeProfile {
  return {
    id: 'user_123',
    email: 'ada@example.com',
    firstName: 'Ada',
    lastName: 'Lovelace',
    displayName: 'Ada Lovelace',
    imageUrl: null,
    hasImage: false,
    bio: null,
    timezone: 'Europe/London',
    preferences: {},
    plan: null,
    internalRole: 'user',
    joinedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

let apiGetSpy: ReturnType<typeof vi.spyOn>;
let apiPatchSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  apiGetSpy = vi.spyOn(api, 'get');
  apiPatchSpy = vi.spyOn(api, 'patch');
});

afterEach(() => {
  apiGetSpy.mockRestore();
  apiPatchSpy.mockRestore();
  clerkAuthMock.mockReset();
});

describe('useMeProfile (query)', () => {
  it('threads the token and unwraps res.profile', async () => {
    const profile = buildProfile();
    clerkAuthMock.mockReturnValue(clerkStub(async () => 'jwt-token'));
    apiGetSpy.mockResolvedValue({ success: true, profile });

    const client = makeClient();
    const { result } = renderHook(() => useMeProfile(), { wrapper: makeWrapper(client) });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(profile);
    expect(apiGetSpy).toHaveBeenCalledWith(
      '/api/me/profile',
      expect.objectContaining({ token: 'jwt-token' }),
    );
  });

  it('does not retry on 401', async () => {
    clerkAuthMock.mockReturnValue(clerkStub(async () => 'jwt-token'));
    apiGetSpy.mockRejectedValue(new ApiError(401, 'UNAUTHORIZED', 'Session expired'));

    const client = makeClient();
    const { result } = renderHook(() => useMeProfile(), { wrapper: makeWrapper(client) });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(apiGetSpy).toHaveBeenCalledTimes(1);
  });
});

describe('useUpdateProfile (mutation)', () => {
  it('PATCHes the partial body and returns the updated profile', async () => {
    const updated = buildProfile({ firstName: 'Adam' });
    clerkAuthMock.mockReturnValue(clerkStub(async () => 'jwt-token'));
    apiPatchSpy.mockResolvedValue({ success: true, profile: updated });

    const client = makeClient();
    const { result } = renderHook(() => useUpdateProfile(), { wrapper: makeWrapper(client) });

    let returned: MeProfile | undefined;
    await act(async () => {
      returned = await result.current.mutateAsync({ firstName: 'Adam' });
    });

    expect(returned).toEqual(updated);
    expect(apiPatchSpy).toHaveBeenCalledWith(
      '/api/me/profile',
      { firstName: 'Adam' },
      expect.objectContaining({ token: 'jwt-token' }),
    );
  });
});
