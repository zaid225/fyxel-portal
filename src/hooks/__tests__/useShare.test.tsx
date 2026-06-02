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
      get: (path: string) => mockGet(path),
      post: (path: string, body: unknown) => mockPost(path, body),
      put: vi.fn(),
      patch: vi.fn(),
      delete: vi.fn(),
    },
    ApiError,
  };
});

import { useShare, useCreateShare } from '../useShare';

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
    expect(mockGet).toHaveBeenCalledWith('/api/shares/abc12345');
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
    expect(mockPost).toHaveBeenCalledWith('/api/shares', {
      tool_slug: 'case-converter',
      title: 'Hello',
    });
    expect(returned?.short_code).toBe('newcode1');
  });
});
