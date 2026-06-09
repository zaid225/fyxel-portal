// useIsTeamsPlan smoke test (Phase A, 2026-06-03 Teams-plan plan §5.3).
//
// What this pins
// ─────────────────────────────────────────────────────────────────────────
//   1. Empty cache → { isTeamsPlan: null, isLoaded: false }. The hook
//      MUST NOT trigger a fetch; it's a selector only.
//   2. `/api/me.current_subscription === null` → isTeamsPlan === false
//      AND isLoaded === true (we know they're not on Teams).
//   3. plan_slug !== 'team' (table-driven: free / starter / pro / pro_plus)
//      → isTeamsPlan === false.
//   4. plan_slug === 'team' → isTeamsPlan === true.
//   5. Cache row with a corrupt subscription shape (wrong type, missing
//      field) doesn't crash — defensive narrowing returns
//      `isTeamsPlan: false` rather than throwing.

import { describe, it, expect } from 'vitest';
import { renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { useIsTeamsPlan } from '@/hooks/useIsTeamsPlan';
import { ME_QUERY_KEY, type MeResponse } from '@/hooks/usePermissions';

function makeClient(seed?: Partial<MeResponse> & Record<string, unknown>): QueryClient {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  if (seed) {
    client.setQueryData(ME_QUERY_KEY, seed);
  }
  return client;
}

function wrapperFor(client: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

describe('useIsTeamsPlan', () => {
  it('returns { null, false } when /api/me cache is empty (no fetch triggered)', () => {
    const client = makeClient();
    const { result } = renderHook(() => useIsTeamsPlan(), { wrapper: wrapperFor(client) });
    expect(result.current.isLoaded).toBe(false);
    expect(result.current.isTeamsPlan).toBeNull();
  });

  it('returns isTeamsPlan=false when current_subscription is null', () => {
    const client = makeClient({
      success: true,
      user: { id: 'u', email: 'a@b.c' },
      roles: [],
      permissions: [],
      isSuperAdmin: false,
      current_subscription: null,
    } as unknown as MeResponse);
    const { result } = renderHook(() => useIsTeamsPlan(), { wrapper: wrapperFor(client) });
    expect(result.current.isLoaded).toBe(true);
    expect(result.current.isTeamsPlan).toBe(false);
  });

  it.each([['free'], ['starter'], ['pro'], ['pro_plus']])(
    'returns isTeamsPlan=false for plan_slug=%s',
    (slug) => {
      const client = makeClient({
        success: true,
        user: { id: 'u', email: 'a@b.c' },
        roles: [],
        permissions: [],
        isSuperAdmin: false,
        current_subscription: { plan_slug: slug },
      } as unknown as MeResponse);
      const { result } = renderHook(() => useIsTeamsPlan(), { wrapper: wrapperFor(client) });
      expect(result.current.isLoaded).toBe(true);
      expect(result.current.isTeamsPlan).toBe(false);
    },
  );

  it('returns isTeamsPlan=true for plan_slug=team', () => {
    const client = makeClient({
      success: true,
      user: { id: 'u', email: 'a@b.c' },
      roles: [],
      permissions: [],
      isSuperAdmin: false,
      current_subscription: { plan_slug: 'team' },
    } as unknown as MeResponse);
    const { result } = renderHook(() => useIsTeamsPlan(), { wrapper: wrapperFor(client) });
    expect(result.current.isLoaded).toBe(true);
    expect(result.current.isTeamsPlan).toBe(true);
  });

  it('does not throw on a malformed current_subscription shape', () => {
    const client = makeClient({
      success: true,
      user: { id: 'u', email: 'a@b.c' },
      roles: [],
      permissions: [],
      isSuperAdmin: false,
      // Wrong type — string instead of object
      current_subscription: 'something',
    } as unknown as MeResponse);
    const { result } = renderHook(() => useIsTeamsPlan(), { wrapper: wrapperFor(client) });
    expect(result.current.isLoaded).toBe(true);
    // Defensive narrowing: no slug found → false (not Teams).
    expect(result.current.isTeamsPlan).toBe(false);
  });
});
