# Fyxel App — CLAUDE.md

This file is the durable context any agent needs to work productively in this repo. **Read it before starting work.**

## What this repo is

The Fyxel public product — a Vite + React 19 SPA that hosts the converter tool catalog and per-tool runners. Anonymous-friendly for free tools; signed-in for anything that needs RBAC / quotas.

Sibling repos: `fyxel-admin` (operator console), `fyxel-backend` (Hono Worker exposing the HTTP API).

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
| Theme | TweakCN tokens, reseeded to Fyxel palette (T-26) | Multi-theme + light/dark; lifted from sketch-portal. |
| Toasts | sonner | Same as both source repos. |
| Forms | RHF + Zod (added when first form lands) | Same as both source repos. |
| Package manager | pnpm | Locked in `package.json`'s `packageManager` field. |

**Do not** introduce: Next.js, Auth.js / NextAuth, the Vercel AI SDK, Supabase realtime (EXCEPT the notifications delivery channel — PRD-23 amendment 2026-07-13), the sketch-product realtime libs (`chat-realtime`, `collaboration.ts`), or any sketch-product Zustand store. The auto-suggested skills for those frameworks do not apply. See `planning/000-foundation/reuse-map.md` risk #17.

## Repo boundaries

- `app` is FE-only. Consume `fyxel-backend` over HTTP at `/api/*` (the vite proxy in dev forwards to `http://localhost:8787`).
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

User identity is split between Clerk (auth, names, email, image, MFA) and the Fyxel DB (bio, prefs, plan, roles, permissions). The FE read order is documented in [docs/auth/clerk-vs-db-read-order.md](./docs/auth/clerk-vs-db-read-order.md) — read it before touching any code that reads from `useUser()`, `usePermissions()`, or `/api/me*`. Short rule:

- `useUser()` (Clerk) → instant chrome (header, avatar, "Hi $name").
- `usePermissions()` → `/api/me` via TanStack Query → permissions, roles, plan. Authoritative.
- Never trust `publicMetadata` for access decisions; it's a display-only snapshot.

## What is intentionally not here yet

This scaffold renders a single "Fyxel" placeholder at `/`. Everything else is in later Batch 01 tasks:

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

## i18n governance (PRD-19)

This repo implements the cross-repo i18n governance defined in [`planning/003-batch-03-engagement-i18n/prd-19-shared-ui-copy-governance.md`](../planning/003-batch-03-engagement-i18n/prd-19-shared-ui-copy-governance.md) — read it before adding any new UI surface. Portal is the **public-facing** surface so all three locales (`en-US`, `es-ES`, `hi-IN`) are first-class from day one (unlike admin, which is English-only at MVP per OQ-18a).

**The hard rule**: no JSX text node or display-text prop may contain a string literal meant for human reading. Every user-visible string flows through `react-i18next` (`t('namespace.key')`) or `<Trans>`.

**Where keys live**:

- `public/locales/<locale>/<namespace>.json` — one file per UI surface (e.g. `catalog.json`, `tool-runner.json`, `comments.json`, `favorites.json`, `reports.json`, `auth.json`, `errors.json`).
- `en-US` is the source-of-truth baseline. `es-ES` and `hi-IN` are **first-class at MVP** — new keys must be mirrored to all three locales in the same PR (verbatim English is acceptable as a placeholder; the translator picks it up via the missing-key telemetry surface from PRD-17 §7.2).
- `_meta.json` files paired with each namespace track `pendingKeys` + `nextOwner` for the translator handoff.
- `nav.json` is eager-loaded so first-paint chrome (header, sidebar, tab labels) resolves correctly; everything else is loaded by namespace via `i18next-http-backend`.

**60-second workflow for a new string** (PRD-19 §6.1):

1. Find / pick a namespace. Tool-runner copy lives under `tool-runner.<tool-slug>.*`; catalog copy under `catalog.*`; engagement under `comments.*` / `favorites.*` / `reports.*`.
2. Add the key to `public/locales/en-US/<namespace>.json`.
3. Mirror to `es-ES` + `hi-IN` (verbatim English is fine as a placeholder; update the matching `*._meta.json` `pendingKeys` list).
4. Consume via `const { t } = useTranslation('<namespace>')` → `t('foo.bar')`.
5. Run `pnpm gen:i18n-types` if codegen is wired locally; otherwise CI runs it.

**Shared-component contract** (PRD-19 §5):

- Any prop named `*Key`, `*Title`, `*Description`, `*Label`, `*Placeholder`, `*HelperText`, `*ErrorMessage` is reserved for i18n keys — the component calls `t()` internally.
- Pre-resolved strings (`<EmptyState title={t('…')}/>`) are acceptable when the caller already has a `t()` in scope.
- Concatenated translations (`t('hi') + ' ' + name`) are forbidden — always interpolate (`t('greeting.hi', { name })`).
- Pluralization uses ICU (`{count, plural, one {…} other {…}}`) — never `count === 1 ? 'item' : 'items'` in JSX.

**Backend-driven error copy** (PRD-19 §8.1):

- Backend returns `{ success: false, error: '<CODE>' }` (e.g. `PAYLOAD_TOO_LARGE`, `RATE_LIMIT_EXCEEDED`, `TOOL_RUN_FAILED`).
- FE renders `t('errors.<CODE>', { defaultValue: '<CODE>' })`. Never handwrite the user-facing message in the hook or in the tool-runner failure UI.
- An untranslated error still tells the user *what* failed, via the canonical code.

**a11y strings count as display copy** (PRD-19 §20):

- `aria-label`, `aria-description`, `aria-roledescription` all come from `t()`. Skip-links, screen-reader-only announcements, and the `ScreenReaderAnnouncerProvider` channel all consume i18n keys — never literal strings.
- Tool-runner status announcements ("Conversion started", "Conversion complete", "Conversion failed") use `t('tool-runner.status.<state>')` and are queued through the announcer so non-English screen-reader users get the same coverage.

**CI guardrails** (PRD-19 §9 — backend-owned, frontend-consumed):

- `pnpm lint:i18n` (T-281, lives in `fyxel-backend/scripts/lint-i18n.ts`) scans `src/**/*.tsx` for hardcoded English in display surfaces, JSX text, and known display-text props (`label`, `description`, `placeholder`, `title`, `tooltip`, `helperText`, `errorMessage`, `aria-label`, `aria-description`).
- Inline allowlist comment: `// i18n-allow: <reason>` for unavoidable cases.
- File-level allowlist lives in `fyxel-backend/scripts/lint-i18n.allow.json`. **No new entries** may be added after T-281 ships; existing entries shrink monotonically.

**PR review checklist** (PRD-19 §7) — also embedded in [`.github/PULL_REQUEST_TEMPLATE.md`](.github/PULL_REQUEST_TEMPLATE.md):

1. No string literals in display surfaces (JSX text, display-text props).
2. New shared components follow the `*Key` prop pattern or call `useTranslation()` internally.
3. Form validation messages reference i18n keys, not literal strings.
4. Backend error codes are rendered via `t('errors.<CODE>')` lookups.
5. `pnpm lint:i18n` passes (and the diff doesn't lean on a new allowlist entry).

**Tool-safety contract** (PRD-19 §25): the per-tool runner surfaces must always render `tool.slug` somewhere accessible — the URL (`/tools/<category>/<slug>`), a "Copy link" affordance, or a small slug chip near the tool title — so users can identify the tool regardless of the locale they happen to be running. Saved drafts persist `tool_slug` + `version_id`; restoring a draft cross-language is identical. Telemetry events in tool UIs use canonical event names (`tool.view`, `tool.run.started`, `tool.run.completed`) — never localized event names.
