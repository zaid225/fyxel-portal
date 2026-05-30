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

## Production deploy (T-76 / Batch 13)

The MVP launch order is **backend → app → admin**. App is FE-only and
depends on the backend's `/api/*` endpoints being live, so always ship
the Worker first.

```bash
# 1. Pre-flight
wrangler pages project list                    # confirm nexvert-app-prod
wrangler pages project view nexvert-app-prod   # check VITE_* vars

# 2. Build (pnpm build runs: i18n:keys → tsc -b → vite build)
pnpm install --frozen-lockfile
pnpm typecheck
pnpm build

# 3. Deploy
wrangler pages deploy dist \
  --project-name nexvert-app-prod \
  --branch main \
  --commit-dirty=false
```

### Required production env vars

| Var | Required | Notes |
|---|---|---|
| `VITE_CLERK_PUBLISHABLE_KEY` | yes | `pk_live_…` for prod, `pk_test_…` for dev/staging |
| `VITE_API_BASE_URL` | yes (prod) | e.g. `https://api.nexvert.dev` — must be in the backend CORS allow-list (reuse-map risk #13) |
| `VITE_POSTHOG_KEY` | optional | Only if PostHog product telemetry is wired |
| `VITE_SENTRY_DSN` | optional | Frontend error capture |

### Post-deploy smoke (app slice)

The Worker owns the HTTP smoke suite — `nexvert-backend/tests/smoke/`
(`/health`, `/api/me`, `POST /api/tools/:slug/run`). Once it passes,
run the manual app smoke against the deployed URL:

1. Open `https://app.nexvert.dev/` → landing renders, no console errors.
2. Sign up as a fresh user → email verification → land on `/dashboard`.
3. Navigate `/tools` → category list renders with ≥ 21 categories.
4. Open `/tools/json-data/json-format` → run a sample formatter → output
   downloads correctly (same flow for image-convert, base64, url-encode,
   markdown-to-html — the 5 MVP runners).
5. Open browser devtools → no 4xx/5xx in Network tab on cold load.

If any step fails, **do not promote the build** — rollback via the Pages
dashboard or redeploy a known-good commit.

## Monitoring + alerts

The backend owns alerting infrastructure; the app is a passive consumer.
Reference: `nexvert-backend/RUNBOOK.md` § Alerts.

- **DLQ writes** → Slack `#nexvert-alerts` via
  `nexvert-backend/src/services/slack-alert.ts` (T-76).
- **5xx error spikes** → same channel, threshold defined in
  `nexvert-backend/src/index.ts`.
- **Frontend errors** → if `VITE_SENTRY_DSN` is set, captured in
  Sentry. Otherwise, browser console + Pages tail logs:
  ```bash
  wrangler pages deployment tail --project-name nexvert-app-prod
  ```

## Launch-readiness checklist (T-76)

- [ ] `pnpm typecheck` clean on the release commit.
- [ ] `pnpm build` produces a `dist/` (no Vite warnings about unresolved imports).
- [ ] All `VITE_*` env vars in the Pages **Production** scope match the table above.
- [ ] Backend smoke suite (`nexvert-backend/tests/smoke/`) passes against the prod Worker.
- [ ] Manual app smoke (above) passes against the new deployment URL.
- [ ] Last-good deployment id recorded for rollback.
