# Clerk vs DB — Read Order

**Status:** Canonical
**Scope:** `nexvert-portal` (frontend SPA)
**Last updated:** 2026-05-26 (T-PROF-AUG-07)
**Authority:** [PRD-10 §14.1 boundary table](../../../planning/002-batch-02-core-platform/prds/prd-10-user-profile-and-avatar.md#141-canonical-boundary-table)

> Read this before touching any code that displays the signed-in user's identity, profile, plan, role, or permissions on the FE.

---

## TL;DR

Nexvert keeps user identity in **two places**:

1. **Clerk** — auth, email, names, image, MFA, sessions, OAuth links.
2. **Nexvert DB** — bio, timezone, preferences, plan, roles, permissions, last-active.

The FE reads from **both**, in a specific order, so the UI is fast AND correct:

| When you need… | Read from | How |
|---|---|---|
| Instant chrome (header avatar, name, email — first paint) | **Clerk** | `useUser()` from `@clerk/clerk-react` |
| Canonical truth (permissions, plan, bio, prefs, internal role) | **Nexvert DB** | `usePermissions()` → `/api/me` via TanStack Query, keyed by `ME_QUERY_KEY = ['me']` |
| Permission checks before render | **DB-derived** | `hasPermission()` / `<PermissionGuard>` (super_admin bypasses) |
| Decisions where being wrong has user-visible cost (gate access, show plan limits, write data) | **DB only** | Wait for `usePermissions()` to settle; show `<Skeleton>` while loading |

If Clerk and the DB disagree on `firstName` / `lastName` / `imageUrl`, **Clerk wins** (the DB is a read-cache). See §6 for the conflict-resolution rules.

---

## 1. Why two sources?

| | Clerk | DB |
|---|---|---|
| **Available at first paint?** | Yes — cached in the SDK after `<ClerkProvider>` hydrates; usually <50ms. | No — requires a network roundtrip to `/api/me`. |
| **Has product fields?** (bio, prefs, plan, role) | No. | Yes — these don't belong in an identity provider. |
| **Authoritative for permissions?** | No (Clerk doesn't know our RBAC). | Yes — `roles`, `permissions`, `isSuperAdmin` are resolved server-side by the backend. |
| **Survives a stale-while-revalidate?** | Yes — Clerk session is long-lived. | Yes — TanStack Query keeps the response cached (`staleTime: 5min`). |

We want **both** the instant-paint property of Clerk **and** the authoritative correctness of the DB. The pattern below gets us both without UI jank.

---

## 2. The read order, by use case

### 2.1 Painting the header / avatar / "Hi $name" — Clerk first

```tsx
import { useUser } from '@clerk/clerk-react';

function HeaderName() {
  const { user, isLoaded } = useUser();
  if (!isLoaded) return null;                  // <50ms gap, no skeleton needed
  if (!user) return <SignInButton />;
  return <span>Hi, {user.firstName ?? 'there'}</span>;
}
```

**Why Clerk?** This data is already in memory by the time the route component mounts (the SDK hydrates the user during `<ClerkProvider>` init). Going through `/api/me` here would add a network round-trip for fields Clerk has at hand.

**What's fine to read from `useUser()`:**
- `firstName`, `lastName`, `username`
- `primaryEmailAddress.emailAddress`
- `imageUrl`, `hasImage`
- `publicMetadata.nexvertPlanSlug` *(display-only — see §4)*
- `publicMetadata.nexvertInternalRole` *(display-only — see §4)*
- `primaryEmailAddress.verification.status` *(used by `<VerifiedEmailGate>`)*
- `twoFactorEnabled`, `externalAccounts` *(when surfacing badges)*

**What's NEVER read from `useUser()`:**
- Permissions array
- Roles array
- Plan / quota / entitlements (use `/api/me` snapshot, not metadata, for any decision)
- Bio, timezone, preferences (these live in our DB only)
- `unsafeMetadata` (forbidden; FE-mutable = security risk)

### 2.2 Gating render on permissions — DB only

```tsx
import { usePermissions } from '@/hooks/usePermissions';
import { PERMISSIONS } from '@/lib/permissions';
import { Skeleton } from '@/components/ui/skeleton';

function AdminLink() {
  const { hasPermission, isLoading } = usePermissions();
  if (isLoading) return <Skeleton className="h-4 w-16" />;
  if (!hasPermission(PERMISSIONS.ADMIN_PANEL)) return null;
  return <Link to="/admin">Admin</Link>;
}
```

Or declaratively:

```tsx
import { PermissionGuard } from '@/components/auth/PermissionGuard';

<PermissionGuard permission={PERMISSIONS.ADMIN_PANEL}>
  <Link to="/admin">Admin</Link>
</PermissionGuard>
```

**Why not Clerk?** Clerk knows nothing about Nexvert's RBAC. `publicMetadata.nexvertInternalRole` is a snapshot for *quick visibility hints* (e.g., showing an "Admin" badge optimistically) — it is **never** trusted for access decisions. The backend will reject the request anyway if the permission was revoked.

**`super_admin` bypasses every permission check.** This is enforced inside `usePermissions()` (`hasPermission` returns `true` unconditionally when `isSuperAdmin`).

### 2.3 Loading the profile page — `/api/me/profile` (NOT `/api/me`)

```tsx
import { useQuery } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';

export function useMyProfile() {
  const { getAuthToken } = useAuth();
  return useQuery({
    queryKey: ['me', 'profile'],
    queryFn: async () => {
      const token = await getAuthToken();
      if (!token) throw new ApiError(401, 'UNAUTHORIZED', 'No token');
      return api.get<MyProfileResponse>('/api/me/profile', { token });
    },
    staleTime: 60 * 1000,
  });
}
```

`/api/me` is the **lean** auth envelope (id / email / names / roles / permissions / isSuperAdmin). It is used by `usePermissions()` and is intentionally small so it can be the dependency for every guarded route.

`/api/me/profile` is the **full** profile (adds bio, timezone, preferences, plan snapshot, internalRole, last-active). Use it on the profile page and settings pages. It's a separate query key so a profile mutation doesn't invalidate the auth envelope.

### 2.4 Display name "instant + reconciled" pattern

If you need a name that paints instantly **and** stays correct after the DB read settles, prefer Clerk for the instant value and don't try to merge:

```tsx
const { user: clerkUser } = useUser();           // instant
const { isLoading } = usePermissions();          // DB-resolved roles in flight

// Show whatever Clerk has now. /api/me writes its `user` slice into authStore
// when it settles (see usePermissions effect) so any place reading the store
// will be reconciled.
return <span>Hi, {clerkUser?.firstName ?? 'there'}</span>;
```

The `usePermissions` hook mirrors the `/api/me.user` slice into `authStore` on settle, so consumers reading `useAuthStore((s) => s.user)` get the DB-cached copy after that. Both reads end up converging on Clerk's value (since `/api/me` is itself a read-through cache of Clerk for `firstName` / `lastName` / `imageUrl`).

### 2.5 Plan / quota — never trust the metadata snapshot

```tsx
// DON'T:
const { user } = useUser();
if (user?.publicMetadata?.nexvertPlanSlug === 'pro') {
  // ...gate a feature
}

// DO:
const { data } = useMyProfile();
if (data?.plan.slug === 'pro') {
  // ...gate a feature
}
```

`publicMetadata.nexvertPlanSlug` exists on Clerk for **display-only quick reads** (e.g., a plan badge in the header that can be slightly stale during a Razorpay webhook race). Real entitlement checks always go through `/api/me/profile.plan` or `/api/me`, where the backend re-resolves from the `subscriptions` + `user_entitlement_overrides` tables.

---

## 3. The cache layers (and which one you're touching)

```
Browser
 ├─ ClerkProvider in-memory (useUser, useAuth)         ← instant, lives until refresh
 ├─ TanStack Query cache, key=['me']                   ← 5min staleTime  (usePermissions)
 ├─ TanStack Query cache, key=['me','profile']         ← 60s staleTime  (useMyProfile)
 ├─ Zustand authStore                                  ← in-memory mirror of /api/me.user
 └─ localStorage (Zustand persist, scoped)             ← UI prefs only (theme, sidebar) — NOT user
        └─ Cleared on logout via queryClient.clear() + storeLogout()
```

Rules:

- **No persistence for `['me']` or `['me','profile']`.** RBAC changes must propagate within one load. (This matches sitewarming's TanStack persist exclude list.)
- **`queryClient.clear()` runs on logout** (in `useAuth.logout()`), so the previous user's `/api/me` snapshot never leaks to the next session.
- **`authStore.user` is mirrored from `/api/me.user`**, not from Clerk directly, *after* the network settle. Before the settle, it carries a slim Clerk-derived snapshot (`useAuth` effect).

---

## 4. Conflict resolution — who wins when Clerk and DB disagree?

This is governed by PRD-10 §14.1 and PRD-13. The short version for FE devs:

| Field | Winner | Rationale |
|---|---|---|
| `firstName`, `lastName` | **Clerk** | Local DB columns are a read-cache; the `user.updated` webhook reconciles. |
| `email` | **Clerk** | Email changes require Clerk's verification flow; the DB column trails it. |
| `imageUrl`, `hasImage` | **Clerk** | Clerk hosts the CDN; we never store binary image data. |
| `publicMetadata.nexvertPlanSlug` | **DB (`subscriptions`)** | The Clerk metadata is a stale snapshot the backend writes; the DB row is the truth. The FE may display the Clerk snapshot for speed, but **never decide on it**. |
| `publicMetadata.nexvertInternalRole` | **DB (`user_roles` join)** | Same reasoning. `usePermissions()` always trusts the DB-resolved roles. |
| Bio, timezone, preferences | **DB** (Clerk doesn't store these) | One source. |
| Active sessions, MFA enrollment, OAuth connections | **Clerk** | Sessions are never mirrored to our DB. |

Practical FE rule: **if a value comes from Clerk it can also be cached in the DB; if a value lives only in the DB, do not invent a Clerk read for it.**

---

## 5. Loading state cheatsheet

```
useAuth().isLoading       // true while Clerk hydrates OR /api/me is mid-flight for first-time
useAuth().clerkLoaded     // true once Clerk SDK has initialized (auth state known)
useAuth().isAuthenticated // true if Clerk session active (does NOT mean /api/me succeeded)
usePermissions().isLoading // true while /api/me is in flight
usePermissions().isError   // /api/me failed — typically Clerk webhook race; show "please reload" CTA
```

Common patterns:

- **Public component, optional sign-in (e.g., free tool)**: don't wait for `usePermissions`. Render based on Clerk alone.
- **Protected route content**: wait for `usePermissions().isLoading === false` before painting permission-gated chrome. `<ProtectedRoute>` already does this for whole pages.
- **Permission-gated button or link inside a public page**: use `<PermissionGuard>` — it renders `null` until the permission resolves, so you don't flash a forbidden control.

---

## 6. Anti-patterns to avoid

1. **❌ Trusting `publicMetadata` for access decisions.** It is *advisory only*. Always re-check via `/api/me`.

2. **❌ Adding a second `/api/me` fetch.** There is exactly one consumer (`usePermissions`) and one query key. Both `useCheckUser` and `usePermissions` hit `/api/me` but with different keys (`['check-user', id]` vs `['me']`) and different `staleTime` / retry rules — that's intentional, not duplication. Don't add a third.

3. **❌ Hardcoding "if firstName missing, fetch /api/me again".** The mirror effect inside `usePermissions` handles that; if you find yourself re-fetching, you're probably reading the store before `usePermissions` has settled.

4. **❌ Storing Clerk objects in Zustand.** Clerk's user instance has methods (`setProfileImage`, `update`) that don't survive a JSON serialization or a persist round-trip. Store the slim DTO (`{ id, email, firstName, lastName }`) in the store; keep `useUser()` for method access.

5. **❌ Writing `unsafeMetadata`.** Forbidden by PRD-10 §14.1. FE-mutable metadata is a security risk; we don't ship it.

6. **❌ Awaiting `/api/me` to paint the header avatar.** First paint should come from `useUser()`. Reserving 200ms for a network roundtrip just to show "Hi Alice" is bad UX when Clerk has it locally.

7. **❌ Reading `roles` or `permissions` from `useUser()` / `publicMetadata`.** These don't exist there. They come from the backend's RBAC resolver via `/api/me` only.

---

## 7. Where this is enforced in code

- `src/hooks/useAuth.ts` — the Clerk-side hook. Documents the "no /api/me fetch here; usePermissions owns that" rule in its header comment.
- `src/hooks/usePermissions.ts` — the DB-side hook. Owns `ME_QUERY_KEY`. Mirrors `user` into `authStore` on settle.
- `src/hooks/useCheckUser.ts` — a *probe* (does Clerk's user have a DB row yet?) used by post-signup screens. Same endpoint, different cache key, no retry on 401/404.
- `src/lib/permissions.ts` — `PERMISSIONS` enum, byte-identical to backend + admin.
- `src/components/auth/PermissionGuard.tsx` — render-side gate.

If you change any of these, update this doc in the same PR.

---

## 8. Related PRDs

- **PRD-10 §14** — canonical boundary table (the source for this doc).
- **PRD-11 §6** — admin profile editing (writes both Clerk and DB).
- **PRD-13 §6** — `<VerifiedEmailGate>` and account-status enforcement.
- **PRD-15** — sessions, MFA, password resets (Clerk-only, with audit on our side).
- **PRD-07** — subscriptions / plan resolution (DB is canonical).
- **PRD-03** — RBAC resolver (`user_roles` join, override tables).
