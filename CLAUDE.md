# Nexvert App — CLAUDE.md

This file is the durable context any agent needs to work productively in this repo. **Read it before starting work.**

## What this repo is

The Nexvert public product — a Vite + React 19 SPA that hosts the converter tool catalog and per-tool runners. Anonymous-friendly for free tools; signed-in for anything that needs RBAC / quotas.

Sibling repos: `nexvert-admin` (operator console), `nexvert-backend` (Hono Worker exposing the HTTP API).

## Stack (locked decisions)

| Concern | Choice | Why |
|---|---|---|
| Bundler | Vite 7 | Same as sketch-portal. **Not Next.js** — no SSR/RSC; SPA is sufficient for this product and Cloudflare Pages-friendly. |
| Framework | React 19 | Same as sketch-portal. |
| Styling | Tailwind 4 (via `@tailwindcss/vite`) | Same as sketch-portal. **Not Tailwind 3** — the theme system in T-26 requires Tailwind 4's `@theme inline`. |
| Auth | Clerk (`@clerk/clerk-react`) | Same as both source repos. **Not Auth.js** — backend is Cloudflare Workers + Clerk-backend. |
| Data | TanStack Query | Same as both source repos. |
| Routing | React Router v7 | Same as sitewarming-user-portal. |
| State | Zustand (with persist) | Same as sketch-portal. Persist configs include a `version`/`buster` (reuse-map risk #7). |
| UI primitives | shadcn (Radix-based, lifted from sketch-portal in T-24) | Battle-tested set; copy as-is. |
| Theme | TweakCN tokens, reseeded to Nexvert palette (T-26) | Multi-theme + light/dark; lifted from sketch-portal. |
| Toasts | sonner | Same as both source repos. |
| Forms | RHF + Zod (added when first form lands) | Same as both source repos. |
| Package manager | pnpm | Locked in `package.json`'s `packageManager` field. |

**Do not** introduce: Next.js, Auth.js / NextAuth, the Vercel AI SDK, Supabase realtime, the sketch-product realtime libs (`chat-realtime`, `collaboration.ts`), or any sketch-product Zustand store. The auto-suggested skills for those frameworks do not apply. See `planning/000-foundation/reuse-map.md` risk #17.

## Repo boundaries

- `app` is FE-only. Consume `nexvert-backend` over HTTP at `/api/*` (the vite proxy in dev forwards to `http://localhost:8787`).
- `app` and `admin` share zero source code at the package level. They each maintain their own copy of `lib/permissions.ts` (byte-identical to backend's; CI lint enforces).
- `app` and `admin` deliberately duplicate UI primitive copies (shadcn, theme, hooks) rather than share via a workspace. Reuse-map §2.

## Where things go

```
app/
  src/
    main.tsx              # createRoot + StrictMode
    App.tsx               # Router + providers (lazy routes land in T-42)
    index.css             # Tailwind import + theme tokens (full block in T-26)
    components/
      ui/                 # shadcn primitives (copied in T-24)
      layout/             # Layout, Header, Sidebar (T-36 / T-37 / T-38)
      theme/              # ModeToggle, ThemeSwitcher (T-27)
      auth/               # PermissionGuard, AdminGuard (T-34)
      ErrorBoundary.tsx   # T-29
      NetworkStatusBanner.tsx  # T-29
    hooks/                # useMediaQuery, useDebounce, … (T-31)
    lib/
      permissions.ts      # PERMISSIONS — byte-identical to backend's (T-18)
      utils.ts            # cn helper (T-25)
      themes/             # tweakcn-themes.ts (T-27)
      accessibility.tsx   # ScreenReaderAnnouncerProvider, SkipLink (T-30)
    providers/            # ClerkProvider (T-32)
    routes/               # ProtectedRoute, PublicRoute (T-40)
    stores/               # authStore, themeStore (T-28 / T-35)
    pages/
      tools/              # Catalog + per-tool pages (Batch 02 / Batch 04)
```

## Permission contract

`lib/permissions.ts` is byte-identical to `backend/src/lib/permissions.ts` and `admin/src/lib/permissions.ts`. When backend changes it, this file must change in the same PR. CI script `lint-enum-keys` enforces (lands in T-19/T-20).

Use `<PermissionGuard permission="...">` to gate UI. Use `useHasPermission(...)` for imperative checks. `super_admin` bypasses all checks (same as sketch-portal).

## Auth read order — Clerk vs DB

User identity is split between Clerk (auth, names, email, image, MFA) and the Nexvert DB (bio, prefs, plan, roles, permissions). The FE read order is documented in [docs/auth/clerk-vs-db-read-order.md](./docs/auth/clerk-vs-db-read-order.md) — read it before touching any code that reads from `useUser()`, `usePermissions()`, or `/api/me*`. Short rule:

- `useUser()` (Clerk) → instant chrome (header, avatar, "Hi $name").
- `usePermissions()` → `/api/me` via TanStack Query → permissions, roles, plan. Authoritative.
- Never trust `publicMetadata` for access decisions; it's a display-only snapshot.

## What is intentionally not here yet

This scaffold renders a single "Nexvert" placeholder at `/`. Everything else is in later Batch 01 tasks:

- shadcn UI primitives → T-24
- Theme system + `index.css` token block → T-26 / T-27 / T-28
- ErrorBoundary, NetworkStatusBanner, accessibility primitives, utility hooks → T-29 / T-30 / T-31
- Clerk provider + auth hooks → T-32
- `usePermissions`, `PermissionGuard` → T-33 / T-34
- Layout family (Layout / FullWidthLayout / CanvasLayout / AuthLayout) → T-36
- Header, Sidebar → T-37 / T-38
- Routes (lazy, with Suspense + Skeleton fallback) → T-42
- Tool catalog + per-tool runners → Batch 02 / Batch 04

## Known scaffold gaps (intentional, not bugs)

- **`eslint.config.js` is not yet committed.** The `config-protection` hook blocked the initial write. A follow-up to T-02 will add it. Until then `pnpm lint` is a placeholder echo.
- Prettier config is **inlined in `package.json`**.
- `src/index.css` has only Tailwind import + basic resets. Full theme tokens land in T-26.

## Source references

Most code is lifted from `sketch-portal`. Source attribution and decisions live in `planning/000-foundation/reuse-map.md` §4–§5 and `planning/000-foundation/implementation-order.md`.

When copying from sketch-portal, **strip aggressively** — many components reference `sketchStore`, `chatStore`, `useSubjects`, `ModerationWarningBanner`, etc. Delete those imports outright (reuse-map risk #3).
