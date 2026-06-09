// Tests for useShare + useCreateShare (SHARING-01 FE hooks).
//
// Mocks the api module so the tests verify the hook contracts and
// success/error mapping without touching the network.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

const mockGet = vi.fn();
const mockPost = vi.fn();

vi.mock('@clerk/clerk-react', () => ({
  useAuth: () => ({ isSignedIn: true, isLoaded: true, getToken: async () => 'tok' }),
}));

vi.mock('@/lib/api', () => {
  class ApiError extends Error {
    status: number;
    code: string;
    constructor(status: number, code: string, message: string) {
      super(message);
      this.status = status;
      this.code = code;
    }
  }
  return {
    api: {
      get: (path: string, opts?: unknown) => mockGet(path, opts),
      post: (path: string, body?: unknown, opts?: unknown) => mockPost(path, body, opts),
      put: vi.fn(),
      patch: vi.fn(),
      delete: vi.fn(),
    },
    ApiError,
  };
});

import {
  useShare,
  useCreateShare,
  useMyShares,
  useRevokeShare,
  deriveShareStatus,
  hasMoreShares,
} from '../useShare';

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  mockGet.mockReset();
  mockPost.mockReset();
});

describe('useShare', () => {
  it('does not fire the query when shortCode is null', () => {
    renderHook(() => useShare(null), { wrapper });
    expect(mockGet).not.toHaveBeenCalled();
  });

  it('hits GET /api/shares/:shortCode and unwraps `.data`', async () => {
    mockGet.mockResolvedValueOnce({
      success: true,
      data: {
        short_code: 'abc12345',
        tool_slug: 'case-converter',
        title: 'My share',
        summary: null,
        input_snapshot: {},
        output_snapshot: {},
        privacy_mode: 'link-unlisted',
        view_count: 0,
        created_at: '2026-06-03T00:00:00.000Z',
        expires_at: null,
      },
    });
    const { result } = renderHook(() => useShare('abc12345'), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockGet).toHaveBeenCalledWith('/api/shares/abc12345', undefined);
    expect(result.current.data?.short_code).toBe('abc12345');
    expect(result.current.data?.title).toBe('My share');
  });
});

describe('useCreateShare', () => {
  it('POSTs to /api/shares and unwraps `.data`', async () => {
    mockPost.mockResolvedValueOnce({
      success: true,
      data: {
        short_code: 'newcode1',
        tool_slug: 'case-converter',
        title: 'Hello',
        summary: null,
        input_snapshot: {},
        output_snapshot: {},
        privacy_mode: 'link-unlisted',
        view_count: 0,
        created_at: '2026-06-03T00:00:00.000Z',
        expires_at: '2026-08-02T00:00:00.000Z',
      },
    });
    const { result } = renderHook(() => useCreateShare(), { wrapper });
    let returned: { short_code: string } | undefined;
    await act(async () => {
      returned = await result.current.mutateAsync({
        tool_slug: 'case-converter',
        title: 'Hello',
      });
    });
    expect(mockPost).toHaveBeenCalledWith(
      '/api/shares',
      { tool_slug: 'case-converter', title: 'Hello' },
      undefined,
    );
    expect(returned?.short_code).toBe('newcode1');
  });
});

// ──────────────────────────────────────────────────────────────────────────
// Pure helpers
// ──────────────────────────────────────────────────────────────────────────

describe('deriveShareStatus', () => {
  const now = new Date('2026-06-05T00:00:00.000Z');

  it('returns "revoked" when revoked_at is set (regardless of expiry)', () => {
    expect(
      deriveShareStatus(
        { revoked_at: '2026-06-01T00:00:00.000Z', expires_at: null },
        now,
      ),
    ).toBe('revoked');
  });

  it('returns "expired" when expires_at is in the past and not revoked', () => {
    expect(
      deriveShareStatus({ revoked_at: null, expires_at: '2026-06-04T00:00:00.000Z' }, now),
    ).toBe('expired');
  });

  it('returns "active" for a future expiry', () => {
    expect(
      deriveShareStatus({ revoked_at: null, expires_at: '2026-12-31T00:00:00.000Z' }, now),
    ).toBe('active');
  });

  it('returns "active" when there is no expiry', () => {
    expect(deriveShareStatus({ revoked_at: null, expires_at: null }, now)).toBe('active');
  });
});

describe('hasMoreShares', () => {
  it('is true when the page came back full (count === limit)', () => {
    expect(hasMoreShares({ limit: 20, offset: 0, count: 20 })).toBe(true);
  });
  it('is false when the page was short', () => {
    expect(hasMoreShares({ limit: 20, offset: 0, count: 7 })).toBe(false);
  });
  it('is false when pagination is undefined', () => {
    expect(hasMoreShares(undefined)).toBe(false);
  });
});

// ──────────────────────────────────────────────────────────────────────────
// useMyShares
// ──────────────────────────────────────────────────────────────────────────

describe('useMyShares', () => {
  it('hits GET /api/me/shares with limit + offset and returns the envelope', async () => {
    mockGet.mockResolvedValueOnce({
      success: true,
      data: [
        {
          short_code: 'abc12345',
          tool_slug: 'case-converter',
          title: 'My share',
          summary: null,
          privacy_mode: 'link-unlisted',
          view_count: 3,
          last_viewed_at: null,
          created_at: '2026-06-03T00:00:00.000Z',
          expires_at: null,
          revoked_at: null,
        },
      ],
      pagination: { limit: 20, offset: 0, count: 1 },
    });
    const { result } = renderHook(() => useMyShares({ limit: 20, offset: 0 }), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockGet).toHaveBeenCalledWith('/api/me/shares?limit=20&offset=0', expect.anything());
    expect(result.current.data?.data).toHaveLength(1);
    expect(result.current.data?.pagination.count).toBe(1);
  });
});

// ──────────────────────────────────────────────────────────────────────────
// useRevokeShare
// ──────────────────────────────────────────────────────────────────────────

describe('useRevokeShare', () => {
  it('POSTs to /api/shares/:code/revoke and unwraps `.data`', async () => {
    mockPost.mockResolvedValueOnce({
      success: true,
      data: {
        short_code: 'abc12345',
        tool_slug: 'case-converter',
        title: 'My share',
        summary: null,
        input_snapshot: {},
        output_snapshot: {},
        privacy_mode: 'link-unlisted',
        view_count: 3,
        created_at: '2026-06-03T00:00:00.000Z',
        expires_at: null,
      },
    });
    const { result } = renderHook(() => useRevokeShare(), { wrapper });
    let returned: { short_code: string } | undefined;
    await act(async () => {
      returned = await result.current.mutateAsync({ shortCode: 'abc12345' });
    });
    expect(mockPost).toHaveBeenCalledWith('/api/shares/abc12345/revoke', {}, expect.anything());
    expect(returned?.short_code).toBe('abc12345');
  });

  it('forwards an optional reason in the body', async () => {
    mockPost.mockResolvedValueOnce({ success: true, data: { short_code: 'abc12345' } });
    const { result } = renderHook(() => useRevokeShare(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ shortCode: 'abc12345', reason: 'no longer needed' });
    });
    expect(mockPost).toHaveBeenCalledWith(
      '/api/shares/abc12345/revoke',
      { reason: 'no longer needed' },
      expect.anything(),
    );
  });
});
