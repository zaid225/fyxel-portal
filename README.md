# nexvert-portal

The Nexvert public product — a Vite + React 19 SPA that hosts the converter tool catalog, per-tool runners, account pages, and pricing/checkout. Anonymous-friendly for free tools; signed-in for anything that needs RBAC or quotas.

> **Folder note:** This directory is named `nexvert-portal/` but the npm package is still `"name": "nexvert-app"` in package.json. Folder name vs package name mismatch is intentional and cosmetic.

> **For agents:** durable engineering rules live in [CLAUDE.md](./CLAUDE.md). The deploy/oncall checklist lives in [RUNBOOK.md](./RUNBOOK.md).

---

## Stack

| Concern | Choice |
|---|---|
| Bundler | Vite 7 (NOT Next.js — SPA is sufficient + Cloudflare Pages-friendly) |
| Framework | React 19 |
| Styling | Tailwind 4 (`@tailwindcss/vite`) |
| Auth | Clerk (`@clerk/clerk-react`) — NOT Auth.js |
| Data | TanStack Query |
| Routing | React Router v7 |
| State | Zustand (with persist) |
| UI primitives | shadcn (Radix-based) |
| Theme | TweakCN tokens, light/dark + multi-theme |
| Toasts | sonner |
| Forms | RHF + Zod |
| i18n | i18next + react-i18next (English-first, Spanish-supported, Hindi-ready) — Batch 03 |
| Date | dayjs |
| Package manager | pnpm (locked) |

**Forbidden:** Next.js, Auth.js, Vercel AI SDK, Supabase realtime, sketch-product realtime libs, `"use client"` directives.

---

## Quick start

```bash
# 1. Install
pnpm install

# 2. Configure (Clerk publishable key for dev)
cp .env.example .env
# Edit .env with VITE_CLERK_PUBLISHABLE_KEY=pk_test_…
# VITE_API_BASE_URL defaults to /api which the vite dev proxy forwards to localhost:8787

# 3. Start dev server (port 5173)
pnpm dev

# In another terminal, the backend must also be running:
cd ../nexvert-backend && pnpm dev
```

The app expects the backend at `http://localhost:8787`. The vite proxy in [`vite.config.ts`](./vite.config.ts) maps `/api/*` → `http://localhost:8787/api/*` in dev. In production, both deploy to Cloudflare with the API on a worker-routed subdomain.

---

## Scripts

| Command | Purpose |
|---|---|
| `pnpm dev` | Vite dev server on port 5173 |
| `pnpm build` | Production build (`tsc -b && vite build`) |
| `pnpm preview` | Serve the production build locally |
| `pnpm typecheck` | `tsc -b --noEmit` (project references) |
| `pnpm lint` | ESLint (placeholder — `eslint.config.js` blocked by config-protection hook) |
| `pnpm format` | Prettier write across `src/**/*.{ts,tsx,css,html}` |
| `pnpm format:check` | Prettier check (no writes) |
| `pnpm themes:sync` | Regenerate TweakCN theme tokens |

---

## Project layout

```
nexvert-portal/
├── CLAUDE.md                     # Durable engineering rules — READ FIRST
├── RUNBOOK.md                    # Deploy / rollback / common errors
├── vite.config.ts                # Port 5173, dev proxy → 8787
├── index.html                    # SPA entry + theme-detection script
├── public/                       # Static assets
└── src/
    ├── main.tsx                  # createRoot + StrictMode
    ├── App.tsx                   # Router + providers + lazy routes
    ├── index.css                 # Tailwind import + TweakCN tokens
    ├── components/
    │   ├── ui/                   # shadcn primitives (button, input, dialog…)
    │   ├── layout/               # Layout, Header, Sidebar, AnnouncementBanner
    │   ├── auth/                 # PermissionGuard, FeatureStrip, AdminGuard
    │   ├── theme/                # ModeToggle, ThemeSwitcher
    │   ├── feedback/             # FeedbackButton + FeedbackModal (Batch 04 Slot 1)
    │   ├── ErrorBoundary.tsx
    │   └── NetworkStatusBanner.tsx
    ├── pages/
    │   ├── auth/                 # Login, Signup, ForgotPassword, ResetPassword, SSOCallback
    │   ├── tools/                # /tools landing + /tools/:category/:slug (Batch 03 catalog UI)
    │   ├── NotFound.tsx
    │   └── Placeholder.tsx
    ├── hooks/
    │   ├── useAuth.ts            # Clerk wrapper + authStore mirror
    │   ├── usePermissions.ts     # /api/me consumer
    │   ├── useFeedback.ts        # POST /api/feedback mutation
    │   ├── useAnnouncements.ts   # Active announcements + dismissal
    │   └── …                     # useDebounce, useMediaQuery, useSessionExpiry, etc.
    ├── stores/
    │   ├── authStore.ts          # Zustand + persist
    │   └── themeStore.ts         # Zustand + persist
    ├── providers/                # ClerkProvider
    ├── routes/                   # ProtectedRoute, PublicRoute
    └── lib/
        ├── permissions.ts        # Byte-identical mirror of backend/admin
        ├── api.ts                # Envelope-aware fetch wrapper + ApiError
        ├── utils.ts              # cn helper (clsx + tailwind-merge)
        ├── accessibility.tsx     # ScreenReaderAnnouncer, SkipLink
        ├── clerk-errors.ts       # Friendly error message mapping
        └── themes/               # TweakCN multi-theme + generated tokens
```

---

## What's shipped

**Live (compile + build green):**
- Auth flows (login, signup, forgot/reset password via Clerk-hosted screens + SSO)
- Layout shell (Header with profile menu + feedback button + theme switcher; AnnouncementBanner with live data)
- Permission system (`<PermissionGuard>` + `useHasPermission()`)
- Feedback widget (header → modal → POST `/api/feedback`)
- Theme system (light/dark + 6 TweakCN palettes, persisted via Zustand)

**Todo (Batch 03+):**
- Public tool catalog (`/tools` landing + per-category + per-tool pages)
- First-5 tool runners (json-format, png-to-jpeg, base64, url-encode, markdown-html)
- `/drafts` page (save / restore / share-link CRUD)
- `/history` page (paginated runs)
- `/settings/security` (multi-device sessions + revoke + change-password)
- `/pricing` + Razorpay checkout flow
- i18n (English + Spanish; Hindi-ready)

---

## Permissions

`lib/permissions.ts` is byte-identical with `nexvert-backend` and `nexvert-admin` — CI lint enforces. To change a permission key:

1. Edit `nexvert-backend/src/lib/permissions.ts`
2. Copy verbatim to `nexvert-portal/src/lib/permissions.ts` and `nexvert-admin/src/lib/permissions.ts`
3. Update `nexvert-backend/src/db/seeds/rbac.ts` to grant the new key as appropriate
4. Run `cd ../nexvert-backend && pnpm lint:auth` — must pass

**Usage in components:**
```tsx
import { PermissionGuard } from '@/components/auth/PermissionGuard';
import { PERMISSIONS } from '@/lib/permissions';

<PermissionGuard permission={PERMISSIONS.TOOLS_RUN}>
  <RunButton />
</PermissionGuard>
```

For imperative checks: `useHasPermission(PERMISSIONS.X)`. Super-admin (`isSuperAdmin=true` from `/api/me`) bypasses all checks.

---

## API consumption

All `/api/*` calls go through [`src/lib/api.ts`](./src/lib/api.ts), which:

- Sets `Authorization: Bearer <Clerk token>` when provided
- Throws `ApiError` (with `code`, `status`, `requestId`) on non-2xx or `success: false`
- Returns parsed JSON otherwise

```ts
import { api } from '@/lib/api';
const { data } = await api.get<{ success: true; data: User[] }>('/api/users', { token });
```

The backend envelope is `{ success: true, data: ... }` or `{ success: false, error: { code, message } }`.

---

## Theme

Multi-theme (TweakCN) + light/dark. Themes are CSS tokens injected at the root.

- **Switch theme:** `<ThemeSwitcher />` in the header
- **Switch mode:** `<ModeToggle />` in the header
- **Persist:** Zustand store with `version` busting (per reuse-map risk #7)

The generated theme bundle lives at `src/lib/themes/tweakcn-themes.generated.ts`. Re-generate with `pnpm themes:sync`.

---

## Cross-repo

- This repo is **frontend only**. No backend code. No DB access.
- Consumes [`nexvert-backend`](../nexvert-backend) over HTTP at `/api/*`.
- Mirrors `lib/permissions.ts` byte-identical with backend + admin (CI enforced).
- Does NOT share workspace deps with [`nexvert-admin`](../nexvert-admin) — each repo has its own shadcn copy, theme copy, hooks copy. This duplication is deliberate (per reuse-map §2).

---

## More

- **Engineering rules:** [CLAUDE.md](./CLAUDE.md) — durable context for agents + humans
- **Deploy:** [RUNBOOK.md](./RUNBOOK.md)
- **Task graph:** [`../planning/run/master-prd.json`](../planning/run/master-prd.json)
- **Backend API:** [`../nexvert-backend/README.md`](../nexvert-backend/README.md)
- **Admin console:** [`../nexvert-admin/README.md`](../nexvert-admin/README.md)
