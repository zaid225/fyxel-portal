// Tests for useNavSummary (T-278).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

const mockGet = vi.fn();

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
      post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn(),
    },
    ApiError,
  };
});

// Toggle Clerk signed-in state per test
const clerkState = { isSignedIn: false, isLoaded: true };
vi.mock('@clerk/clerk-react', () => ({
  useAuth: () => ({
    isSignedIn: clerkState.isSignedIn,
    isLoaded: clerkState.isLoaded,
    userId: null,
    // The hook attaches a Clerk Bearer token (getToken) before calling the API.
    // Without this the mocked useAuth omitted getToken → `await getToken()` threw
    // → the query errored and never reached isSuccess (waitFor timeout).
    getToken: () => Promise.resolve('test-clerk-token'),
  }),
  useUser: () => ({ isSignedIn: clerkState.isSignedIn, isLoaded: clerkState.isLoaded, user: null }),
}));

import { useNavSummary } from '../useNavSummary';

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  mockGet.mockReset();
  clerkState.isSignedIn = false;
});

describe('useNavSummary', () => {
  it('does NOT fire the query when the user is signed out', () => {
    clerkState.isSignedIn = false;
    renderHook(() => useNavSummary(), { wrapper });
    expect(mockGet).not.toHaveBeenCalled();
  });

  it('hits GET /api/me/nav-summary and unwraps `.data` when signed in', async () => {
    clerkState.isSignedIn = true;
    mockGet.mockResolvedValueOnce({
      success: true,
      data: { open_user_reports: 2, pending_invitations: 1, total_badge_count: 3 },
    });
    const { result } = renderHook(() => useNavSummary(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockGet).toHaveBeenCalledWith('/api/me/nav-summary');
    expect(result.current.data?.total_badge_count).toBe(3);
  });
});
