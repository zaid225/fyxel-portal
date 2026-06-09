// useWorkspaces — read the user's workspace shape from `/api/me`.
//
// 2026-06-03: user clarified that workspaces are our *custom*
// organization model (not Clerk's `<Organization>` SDK). The canonical
// shape lives in the backend at `nexvert-backend/src/routes/me.ts`
// (`buildMeResponse`):
//
//   {
//     active_org: { id, slug, name, role, image_url, members_count, subscription } | null,
//     organizations: Array<{ id, slug, name, role, is_personal: false }>,
//     personal:      { id, is_personal: true },
//     ...
//   }
//
// This hook is a thin selector over the existing `usePermissions`
// `/api/me` query (same `ME_QUERY_KEY`). No extra network roundtrip —
// the React-Query cache is shared. The component only needs the
// workspace slice, so we expose a narrow surface and keep typing
// resilient against backend additions (extra fields are silently
// ignored).
//
// Switching the active workspace
// ─────────────────────────────────────────────────────────────────────────
// The backend reads `active_org` from `c.var.activeOrgId` which is
// derived from the Clerk JWT (PRD-16 §6.2). So to SWITCH the active
// workspace we MUST call `useClerk().setActive({ organization: orgId })`
// — that rotates the JWT, and the next `/api/me` poll picks up the new
// `active_org`. The DB/membership data itself remains our own; only the
// "which one is active right now" claim comes from Clerk.
//
// This is the architecturally-clean split: data = custom backend,
// session-context = Clerk-managed.

import { useMemo } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ME_QUERY_KEY, type MeResponse } from '@/hooks/usePermissions';

/** Workspace row as exposed by `/api/me`. */
export interface WorkspaceMembership {
  /** Clerk org id (`org_xxx`) — used as the argument to `setActive`. */
  id: string;
  slug: string;
  name: string;
  role: 'owner' | 'admin' | 'member';
  is_personal: false;
}

/** Active-workspace shape (richer than the bare membership row). */
export interface ActiveWorkspace {
  id: string;
  slug: string;
  name: string;
  role: 'owner' | 'admin' | 'member';
  members_count: number;
  image_url: string | null;
}

export interface UseWorkspacesResult {
  /** True once `/api/me` has resolved (or failed) at least once. */
  isLoaded: boolean;
  /** Whether the user is on the personal workspace right now. */
  isPersonalActive: boolean;
  /** The currently-active org (null when on personal). */
  activeOrg: ActiveWorkspace | null;
  /** All org memberships the user has, NOT including the personal workspace. */
  organizations: WorkspaceMembership[];
  /** The personal workspace marker. */
  personal: { id: string } | null;
}

/**
 * Defensive narrowing helper. The `MeResponse` interface declared in
 * `usePermissions.ts` doesn't currently expose the workspace fields
 * (legacy from before T-ORG-06 landed); we read them via a structural
 * cast and validate the shape at use-time. Adding the fields to the
 * canonical `MeResponse` interface is fine, but we keep this helper so
 * the hook never blows up on an older backend response.
 */
function pickWorkspaceFields(me: MeResponse | undefined): {
  active_org: unknown;
  organizations: unknown;
  personal: unknown;
} | null {
  if (!me) return null;
  const obj = me as unknown as Record<string, unknown>;
  return {
    active_org: obj.active_org,
    organizations: obj.organizations,
    personal: obj.personal,
  };
}

function asMembershipList(raw: unknown): WorkspaceMembership[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((m): m is Record<string, unknown> => !!m && typeof m === 'object')
    .filter((m) => typeof m.id === 'string' && typeof m.name === 'string')
    .map((m) => ({
      id: m.id as string,
      slug: typeof m.slug === 'string' ? m.slug : (m.id as string),
      name: m.name as string,
      role: (m.role as WorkspaceMembership['role']) ?? 'member',
      is_personal: false as const,
    }));
}

function asActiveOrg(raw: unknown): ActiveWorkspace | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== 'string') return null;
  return {
    id: obj.id,
    slug: typeof obj.slug === 'string' ? obj.slug : obj.id,
    name: typeof obj.name === 'string' ? obj.name : 'Workspace',
    role: (obj.role as ActiveWorkspace['role']) ?? 'member',
    members_count:
      typeof obj.members_count === 'number' ? obj.members_count : 0,
    image_url: typeof obj.image_url === 'string' ? obj.image_url : null,
  };
}

function asPersonal(raw: unknown): { id: string } | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  return typeof obj.id === 'string' ? { id: obj.id } : null;
}

/**
 * `useWorkspaces` — selector over the existing `/api/me` query.
 *
 * Returns `isLoaded: false` only while the underlying query has no data
 * yet (initial bootstrap or error-without-data). Subsequent re-polls
 * keep `isLoaded: true` and just refresh the values.
 */
export function useWorkspaces(): UseWorkspacesResult {
  const queryClient = useQueryClient();
  const me = queryClient.getQueryData<MeResponse>(ME_QUERY_KEY);

  return useMemo(() => {
    const fields = pickWorkspaceFields(me);
    if (!fields) {
      return {
        isLoaded: false,
        isPersonalActive: true,
        activeOrg: null,
        organizations: [],
        personal: null,
      };
    }
    const activeOrg = asActiveOrg(fields.active_org);
    return {
      isLoaded: true,
      isPersonalActive: activeOrg === null,
      activeOrg,
      organizations: asMembershipList(fields.organizations),
      personal: asPersonal(fields.personal),
    };
  }, [me]);
}
