// useChatGate — decides whether the chat surface is visible/mounted.
//
// The chat backend is Team-plan gated and returns HTTP 404 for non-Team
// callers (existence-hiding, NOT 403). So:
//   - NAV visibility keys off `useIsTeamsPlan()` (a zero-network selector over
//     the already-cached `/api/me`) — no chat request fires for non-Team users,
//     and the link simply doesn't render.
//   - The /chat ROUTE additionally treats a 404 from `GET /api/chat/rooms` as
//     "not available → bounce/hide" (belt-and-suspenders): if a non-Team user
//     deep-links to /chat, they see the same not-found surface as any unknown
//     route rather than an upgrade wall.
//
// `isTeamsPlan` is `null` while `/api/me` is still loading; we treat that as
// "unknown — don't show yet" for nav (avoids a flash) and "still loading" for
// the route.

import { useAuth } from '@clerk/clerk-react';
import { useIsTeamsPlan } from '@/hooks/useIsTeamsPlan';

export interface ChatGate {
  /** Render the chat nav entry / mount the route. False for non-Team + while loading. */
  canUseChat: boolean;
  /** `/api/me` has resolved — distinguishes "loading" from "denied". */
  isResolved: boolean;
}

export function useChatGate(): ChatGate {
  const { isTeamsPlan, isLoaded } = useIsTeamsPlan();
  // Chat requires BOTH a Team plan AND an active organization context — the
  // backend's chat routes read `activeOrgId` (Clerk's session `org_id`) and
  // return ORG_REQUIRED without one. Organizations aren't shipped yet (no
  // org-picker in the single-user MVP), so a Team user still has no active org
  // and previously dead-ended on ORG_REQUIRED. Gating on the org too keeps chat
  // hidden until organizations are enabled, at which point it lights up for Team
  // users who have selected an org.
  const { orgId, isLoaded: authLoaded } = useAuth();
  const hasActiveOrg = typeof orgId === 'string' && orgId.length > 0;
  return {
    canUseChat: isTeamsPlan === true && hasActiveOrg,
    isResolved: isLoaded && authLoaded,
  };
}
