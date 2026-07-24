# Server-queue routing for heavy video tools — design

**Date:** 2026-07-24
**Status:** Approved (brainstorming) — ready for implementation plan
**Repos touched:** `fyxel-portal` (all code), plus one env var + a possible CORS allowlist entry on the processor Fastify API. `fyxel-backend` and `fyxel-processor` job/billing code are **unchanged**.

## Revision (2026-07-24)

The server-side media client (`src/lib/mediaApi.ts` + `src/hooks/useMediaConvert.ts` powering the live `/media-lab` route) already existed in the codebase. The `FfmpegToolShell` large-file server lane implementation reused this existing media client infrastructure rather than building a new client. The only genuinely new library module is `media-routing.ts` (size×plan routing helper).

## Problem

Heavy video tools (`video_compress`, `video_convert`, `video_trim`, `video_to_gif`) run **client-side in single-threaded ffmpeg.wasm** (`fyxel-portal/src/lib/runners/media-client-runner.ts`). The multi-threaded core needs `SharedArrayBuffer` → cross-origin isolation (COOP/COEP), which breaks Razorpay checkout and Clerk popups, so it can't be used. Result: large videos are ~10–30× slower than native ffmpeg and cap out at 250 MB.

## Key finding — the server pipeline already exists

The processor's Fastify API (`fyxel-processor/apps/api`) and DB-poll worker (`fyxel-processor/apps/processor`) already implement the **entire** server-side media-job pipeline. This design reuses it and builds **only the portal client + hybrid routing**.

Existing, reused as-is:

- `POST /jobs` (`apps/api/src/routes/jobs.ts` → `services/jobs.ts:createJob`): idempotency short-circuit, tool-param validation, **video gate** (defers to backend plan entitlements — `videoEnabled` ⇒ Pro+), **video-minutes metering with credit overflow at 10 cr/min**, per-plan **quota + concurrency**, inserts into `schema.jobs`.
- `GET /jobs/:id` (status), `GET /jobs/:id/events` (progress/events), `POST /jobs/:id/cancel`.
- `apps/api/src/routes/uploads.ts` — R2 asset upload; `storage/r2.ts:presignDownload` — result URL.
- DB-poll lane (`apps/processor/src/worker/loop.ts`) runs native-ffmpeg handlers registered in `jobs/registry.ts`: `video_compress`, `video_format_convert`, `video_trim`, `video_to_gif`.
- `VITE_MEDIA_API_URL` (portal `.env.example`, "node-processor-app Fastify API") — the portal→processor base URL, already reserved for exactly this.

**Nothing in the backend or processor changes** (aside from possibly adding the portal origin to the Fastify CORS allowlist for production).

## Decisions (locked in brainstorming)

- **Routing policy:** hybrid by size (keep client path for small files; server for large).
- **First scope:** all 4 heavy video tools at once (shared pipeline → small per-tool marginal cost).
- **Billing:** reuse the existing video-minutes quota + gate + credit-overflow. No new billing surface.
- **Threshold:** 50 MB (see routing matrix).
- **Server processing is a Pro perk** — free users stay client-side.

## Routing decision (size × plan)

| Input size | Plan | Lane | Notes |
|---|---|---|---|
| ≤ 50 MB | any | **client** ffmpeg.wasm | instant, no sign-in, no server cost |
| > 50 MB | Pro+ | **server** queue | native speed |
| 50–250 MB | non-Pro | **client** (with hint) | "may be slow; Pro runs it server-side" |
| > 250 MB | non-Pro | **blocked** | upgrade CTA — exceeds client cap, server is Pro-gated |
| > 250 MB | Pro+ | **server** | (client cap does not apply to server) |

`50 MB` and `250 MB` (client cap) are named constants so they can be tuned in one place.

## Architecture

### New portal module: `src/lib/media-jobs.ts`

A thin client over the processor Fastify API. Single responsibility: drive one media job through its lifecycle. Depends only on `fetch`, the Clerk token getter, and `VITE_MEDIA_API_URL`.

Interface:

- `uploadAsset(file: File, opts?: { signal? }): Promise<{ assetId: string }>` — PUT to the uploads route, returns the asset reference.
- `createMediaJob(req: { tool: string; assetIds: string[]; params: Record<string, unknown>; idempotencyKey: string }): Promise<{ jobId: string }>` — `POST /jobs`.
- `pollMediaJob(jobId, onProgress: (ratio: number) => void, opts?: { signal? }): Promise<{ status: 'succeeded'; downloadUrl: string } | { status: 'failed'; error: string }>` — polls `GET /jobs/:id` (+ `/events` for progress) until terminal.
- `cancelMediaJob(jobId): Promise<void>`.

State machine: `uploading → queued → running (progress 0..1) → succeeded | failed | cancelled`. Poll interval backs off (e.g. 1s → 3s). The Clerk 401 / gate 403 / quota 402 responses map to typed errors the UI renders (upgrade CTA on 403).

### Routing helper: `src/lib/media-routing.ts`

Pure function `chooseLane({ sizeBytes, isPro }): { lane: 'client' | 'server' | 'blocked'; hint?: string }` implementing the matrix above. Unit-tested in isolation.

### Shell integration: `FfmpegToolShell`

`FfmpegToolShell` already owns the run button, the **unified progress bar**, and the result/download UI. Extend its `run()` to:

1. Call `chooseLane(...)` on the selected file.
2. `client` → existing `mediaClientRunner.run(...)` path (unchanged).
3. `server` → `uploadAsset → createMediaJob → pollMediaJob`, feeding the **same** `progress` state the client path uses (so the existing bar just works), with a **Cancel** button wired to `cancelMediaJob`. On success, show the presigned download URL through the existing result UI.
4. `blocked` → render the upgrade CTA (reuse `QuotaUpsellActions`).

The tool pages (`VideoCompressPage`, `VideoConvertPage`, `VideoTrimPage`, `VideoToGifPage`) pass their existing `buildInputs()` params through unchanged; the shell maps them to `{ tool, assetIds:[assetId], params }` for the server lane. The file the page already reads stays the client-lane input; for the server lane the shell needs the raw `File` (not just the data URL) — pages will surface the `File` to the shell via a new optional `file` prop alongside the existing data-URL input.

### Data flow (server lane)

```
portal: pick File
  → chooseLane(size, plan) === 'server'
  → uploadAsset(File)                → { assetId }         (processor uploads → R2)
  → createMediaJob({tool, assetIds, params, idempotencyKey})
        → POST /jobs  (gate + meter + quota + concurrency)  → { jobId }
  → pollMediaJob(jobId, onProgress)                          (GET /jobs/:id + /events)
        DB-poll worker → native ffmpeg → schema.jobs status=succeeded + result asset
  → downloadUrl (presignDownload)   → user downloads
```

## Billing / gating

No new surface. `createJob` already: rejects non-`videoEnabled` plans (403 → upgrade CTA), meters actual output video-minutes, overflows to credits at 10 cr/min, enforces quota + concurrency. The portal passes a stable `idempotencyKey` per submit so a retried POST never double-charges.

## Error handling & edge cases

- **Not-Pro + oversize (>250 MB):** blocked pre-upload with upgrade CTA (no wasted upload).
- **Upload failure / network drop:** typed error, retry affordance; `AbortController` cancels an in-flight upload if the user navigates away.
- **Job `failed`:** surface the processor's error message via the existing error Alert.
- **Long/stuck job:** Cancel button → `POST /jobs/:id/cancel`.
- **Double submit:** idempotency key → same job, single charge.
- **`VITE_MEDIA_API_URL` unset (e.g. local without processor):** server lane disabled → everything falls back to client with a one-line "server processing unavailable here" note (never a hard crash).

## Testing

- `media-routing.ts` — unit tests for the full size×plan matrix.
- `media-jobs.ts` — unit tests with mocked `fetch`: happy path (upload→create→poll→succeed), failure/cancel, 403/402 mapping, idempotency key presence, poll backoff.
- Tool pages — extend existing smoke tests to assert the server-lane controls/props wire up; keep the existing client-lane tests green.
- Backend/processor already covered by their own suites — untouched.

## Deploy (requires explicit go-ahead — outward-facing)

1. Set `VITE_MEDIA_API_URL` to the production processor Fastify URL in the portal build env.
2. Confirm the processor Fastify CORS allowlist includes the portal origin (add if missing — the only possible non-portal change).
3. Verify `apps/processor` is running and consuming the DB-poll lane.
4. Deploy portal (Cloudflare Pages, `--branch main`).
5. Smoke: a > 50 MB clip as a Pro user → server job → download; a small clip → client path unchanged.

## Non-goals (YAGNI)

- No new queue technology (DB-poll lane already exists; QStash stays for `video_detect` only).
- No Worker proxy — portal talks to the Node API directly per `VITE_MEDIA_API_URL`.
- Audio and image tools stay client-side (already fast enough).
- No `LISTEN/NOTIFY` latency optimization in this pass (poll interval is fine; can follow later).
