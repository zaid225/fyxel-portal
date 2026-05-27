# Nexvert App — RUNBOOK

Operational reference for the Vite + React 19 SPA (public product).

## Local dev

```bash
pnpm install

# Copy env example and fill in real values
cp .env.example .env.local
# VITE_CLERK_PUBLISHABLE_KEY = pk_test_...
# VITE_API_BASE_URL = (leave blank — vite proxies /api → localhost:8787)

pnpm dev   # → http://localhost:5173
```

The vite dev server proxies `/api/*` to the backend at `http://localhost:8787`.
Backend must be running (`cd backend && pnpm dev`) for auth + API calls.

## Build + preview

```bash
pnpm build       # → dist/
pnpm preview     # serve dist locally
```

## Deploy

`app` deploys to Cloudflare Pages (or equivalent static host). Wire your
chosen target in T-06 follow-up. For Cloudflare Pages:

```bash
# After provisioning a Pages project named nexvert-app-{dev,staging,prod}:
wrangler pages deploy dist --project-name nexvert-app-dev --branch main
```

## Environment

| Var | Where | Notes |
|---|---|---|
| `VITE_CLERK_PUBLISHABLE_KEY` | `.env.local` (dev), Pages env (deployed) | Public; safe to ship to browser |
| `VITE_API_BASE_URL` | `.env.local` | Leave blank in dev (vite proxy). Set to `https://api.nexvert.dev` for deployed builds. |

## Routes

| Path | Purpose |
|---|---|
| `/` | Public landing (Placeholder until Batch 02 tool catalog) |
| `/login`, `/signup`, `/sso-callback` | Clerk auth (PublicRoute) |
| `/privacy`, `/terms` | Public static |
| `/dashboard` | ProtectedRoute (signed-in only) |
| `/tools`, `/tools/:category`, `/tools/:category/:slug` | ProtectedRoute placeholders (Batch 02+) |
| `/settings`, `/billing` | ProtectedRoute placeholders (Phase 4) |
| `/not-found`, `*` | 404 |

## Theme

Theme tokens live in `src/index.css` (T-26). Light/dark managed by
`useThemeStore` (`src/stores/themeStore.ts`). Toggle via `<ModeToggle />`
in the header.

To reseed the palette, edit `src/index.css` `:root` and `.dark` blocks.
Bump `themeStore`'s `PERSIST_VERSION` when changing the persisted shape.

## RBAC consumers

- `usePermissions()` (TanStack Query) — fetches `/api/me` once, exposes
  `hasPermission`, `hasAnyPermission`, etc.
- `<PermissionGuard permission={PERMISSIONS.X}>...</PermissionGuard>`.
- Route-level gating via `<ProtectedRoute requires={PERMISSIONS.X} />`.

## Common errors

| Symptom | Likely cause | Fix |
|---|---|---|
| Blank page + "Configuration Error" | `VITE_CLERK_PUBLISHABLE_KEY` missing | Add to `.env.local`, restart dev |
| `/api/*` 401 with "User not provisioned" | Backend up but Clerk webhook hasn't fired | Sign out → sign in again to retrigger webhook; check backend logs |
| `/api/*` CORS error | Backend CORS allow-list missing this origin | Update `ALLOWED_ORIGINS` in `backend/src/index.ts` |
| Light/dark mode resets on reload | `themeStore` persist version bumped | Expected — clears stale persisted state. User just re-toggles. |
