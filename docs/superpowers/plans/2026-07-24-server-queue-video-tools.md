# Server-Queue Routing for Heavy Video Tools — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Route large video jobs (compress/convert/trim/to-gif) from the slow single-threaded in-browser ffmpeg.wasm to the existing native-ffmpeg server queue, while keeping small files client-side.

**Architecture:** Portal-only build. The processor's Fastify API already exposes the full pipeline (`/uploads/*`, `POST /jobs`, `GET /jobs/:id`, `/cancel`) with the video gate + minutes metering + quota. We add three portal units — a size×plan routing function, a job-lifecycle client, and a `FfmpegToolShell` extension — then wire the four video pages and set one env var. Nothing in `fyxel-backend` or `fyxel-processor` changes.

**Tech Stack:** React 19, Vite 7, TypeScript, TanStack Query, Clerk (`useAuth().getToken`), Vitest, react-i18next (ICU single-brace).

## Global Constraints

- Package manager: **pnpm**. Typecheck with `npx tsc -b --noEmit --force`; tests with `npx vitest run <path>`.
- i18n: every user-visible string uses `t('namespace.key', { defaultValue: '…' })`; new keys mirrored to all 3 locales (`en-US`, `es-ES`, `hi-IN`) — verbatim English placeholder is acceptable. ICU uses single-brace `{x}`. Regen types with `node scripts/gen-i18n-types.mjs`.
- Media API base comes from `import.meta.env.VITE_MEDIA_API_URL` (already reserved in `.env.example`). When unset, the server lane is disabled and everything falls back to client.
- Server tool param schemas are **`.strict()`** — send only the exact fields listed per tool; any extra key is rejected. Server tool names are un-prefixed (`video_compress`, not `media.video_compress`).
- Routing thresholds: client-only ≤ **50 MB**; client hard cap **250 MB** (matches `MAX_FFMPEG_BYTES` in `media-client-runner.ts`).
- Server processing is a **Pro/Team perk**; free users stay client-side.
- Do not add a dependency on the `@converted/shared` package — mirror the small types locally in the portal.

---

### Task 1: Size×plan routing decision

**Files:**
- Create: `src/lib/media-routing.ts`
- Test: `src/lib/__tests__/media-routing.test.ts`

**Interfaces:**
- Produces: `chooseLane({ sizeBytes: number; isPro: boolean; serverAvailable: boolean }): { lane: 'client' | 'server' | 'blocked'; hint?: 'slow_client' | 'needs_pro' }`; constants `CLIENT_ONLY_MAX_BYTES`, `CLIENT_HARD_CAP_BYTES`.

- [ ] **Step 1: Write the failing test**

```ts
// src/lib/__tests__/media-routing.test.ts
import { describe, expect, it } from 'vitest';
import { chooseLane, CLIENT_ONLY_MAX_BYTES, CLIENT_HARD_CAP_BYTES } from '@/lib/media-routing';

const MB = 1024 * 1024;

describe('chooseLane', () => {
  it('small files always go client, regardless of plan', () => {
    expect(chooseLane({ sizeBytes: 10 * MB, isPro: false, serverAvailable: true }).lane).toBe('client');
    expect(chooseLane({ sizeBytes: 10 * MB, isPro: true, serverAvailable: true }).lane).toBe('client');
  });
  it('large file + Pro + server available → server', () => {
    expect(chooseLane({ sizeBytes: 100 * MB, isPro: true, serverAvailable: true }).lane).toBe('server');
  });
  it('large file (<=cap) + non-Pro → client with slow hint', () => {
    const d = chooseLane({ sizeBytes: 100 * MB, isPro: false, serverAvailable: true });
    expect(d.lane).toBe('client');
    expect(d.hint).toBe('slow_client');
  });
  it('over hard cap + non-Pro → blocked with needs_pro hint', () => {
    const d = chooseLane({ sizeBytes: 300 * MB, isPro: false, serverAvailable: true });
    expect(d.lane).toBe('blocked');
    expect(d.hint).toBe('needs_pro');
  });
  it('Pro but server unavailable → falls back to client (<=cap) / blocked (>cap)', () => {
    expect(chooseLane({ sizeBytes: 100 * MB, isPro: true, serverAvailable: false }).lane).toBe('client');
    expect(chooseLane({ sizeBytes: 300 * MB, isPro: true, serverAvailable: false }).lane).toBe('blocked');
  });
  it('exposes the threshold constants', () => {
    expect(CLIENT_ONLY_MAX_BYTES).toBe(50 * MB);
    expect(CLIENT_HARD_CAP_BYTES).toBe(250 * MB);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/__tests__/media-routing.test.ts`
Expected: FAIL — cannot find module `@/lib/media-routing`.

- [ ] **Step 3: Write minimal implementation**

```ts
// src/lib/media-routing.ts
// Decides whether a media job runs in-browser (ffmpeg.wasm) or on the server
// queue, from file size and plan. Small files stay client-side (instant, free,
// no sign-in); large files go server-side for native speed but that is a Pro
// perk. Pure + dependency-free so it unit-tests in isolation.

export const CLIENT_ONLY_MAX_BYTES = 50 * 1024 * 1024;
export const CLIENT_HARD_CAP_BYTES = 250 * 1024 * 1024; // ffmpeg.wasm ceiling

export type Lane = 'client' | 'server' | 'blocked';
export interface LaneDecision {
  lane: Lane;
  hint?: 'slow_client' | 'needs_pro';
}

export function chooseLane(opts: {
  sizeBytes: number;
  isPro: boolean;
  serverAvailable: boolean;
}): LaneDecision {
  const { sizeBytes, isPro, serverAvailable } = opts;
  if (sizeBytes <= CLIENT_ONLY_MAX_BYTES) return { lane: 'client' };
  if (isPro && serverAvailable) return { lane: 'server' };
  // Large file, but the server lane isn't available to this caller.
  if (sizeBytes > CLIENT_HARD_CAP_BYTES) return { lane: 'blocked', hint: 'needs_pro' };
  return { lane: 'client', hint: 'slow_client' };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/lib/__tests__/media-routing.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add src/lib/media-routing.ts src/lib/__tests__/media-routing.test.ts
git commit -m "feat(media): size×plan routing decision for client-vs-server lane"
```

---

### Task 2: Media-jobs client — types, config, fetch helper, upload

**Files:**
- Create: `src/lib/media-jobs.ts`
- Test: `src/lib/__tests__/media-jobs.test.ts`

**Interfaces:**
- Consumes: `import.meta.env.VITE_MEDIA_API_URL`.
- Produces: `isServerMediaAvailable(): boolean`; `class MediaJobError extends Error { code: string }`; `uploadAsset(file: File, token: string, opts?: { signal?: AbortSignal }): Promise<string>` (returns assetId). Internal `mediaFetch` helper (not exported).

- [ ] **Step 1: Write the failing test**

```ts
// src/lib/__tests__/media-jobs.test.ts
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { uploadAsset, MediaJobError } from '@/lib/media-jobs';

// VITE_MEDIA_API_URL must be set for the module's base to be non-empty.
vi.stubEnv('VITE_MEDIA_API_URL', 'https://media.test');

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

describe('uploadAsset', () => {
  beforeEach(() => { vi.restoreAllMocks(); });
  afterEach(() => { vi.restoreAllMocks(); });

  it('inits, PUTs the bytes, completes, and returns the assetId', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    fetchMock
      .mockResolvedValueOnce(jsonResponse({
        assetId: '11111111-1111-1111-1111-111111111111', key: 'k',
        upload: { kind: 'single', url: 'https://r2.test/put', method: 'PUT', headers: { 'x-h': '1' }, expiresAt: '2030-01-01T00:00:00Z' },
      }))
      .mockResolvedValueOnce(new Response(null, { status: 200 })) // the PUT
      .mockResolvedValueOnce(jsonResponse({ ok: true }));         // complete

    const file = new File([new Uint8Array(1234)], 'clip.mp4', { type: 'video/mp4' });
    const id = await uploadAsset(file, 'tok');
    expect(id).toBe('11111111-1111-1111-1111-111111111111');
    // init call carried the auth header + size
    const initInit = fetchMock.mock.calls[0]![1] as RequestInit;
    expect((initInit.headers as Record<string, string>).authorization).toBe('Bearer tok');
    expect(JSON.parse(initInit.body as string)).toMatchObject({ filename: 'clip.mp4', contentType: 'video/mp4', sizeBytes: 1234 });
    // the PUT went to the presigned url
    expect(fetchMock.mock.calls[1]![0]).toBe('https://r2.test/put');
  });

  it('throws MediaJobError with UPLOAD_FAILED when the PUT fails', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    fetchMock
      .mockResolvedValueOnce(jsonResponse({
        assetId: 'a', key: 'k',
        upload: { kind: 'single', url: 'https://r2.test/put', method: 'PUT', headers: {}, expiresAt: '2030-01-01T00:00:00Z' },
      }))
      .mockResolvedValueOnce(new Response(null, { status: 500 }));
    const file = new File([new Uint8Array(4)], 'c.mp4', { type: 'video/mp4' });
    await expect(uploadAsset(file, 'tok')).rejects.toBeInstanceOf(MediaJobError);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/__tests__/media-jobs.test.ts`
Expected: FAIL — cannot find module `@/lib/media-jobs`.

- [ ] **Step 3: Write minimal implementation**

```ts
// src/lib/media-jobs.ts
// Client for the processor's Fastify media-job API (uploads + jobs). Drives a
// single job through upload → create → poll → download. Talks to
// VITE_MEDIA_API_URL with the Clerk bearer token. Types mirror
// @converted/shared's contracts locally (the portal doesn't depend on that pkg).

const MEDIA_API_BASE = (import.meta.env.VITE_MEDIA_API_URL ?? '').replace(/\/$/, '');

export function isServerMediaAvailable(): boolean {
  return MEDIA_API_BASE.length > 0;
}

export class MediaJobError extends Error {
  readonly code: string;
  constructor(message: string, code: string) {
    super(message);
    this.name = 'MediaJobError';
    this.code = code;
  }
}

interface UploadInitResponse {
  assetId: string;
  key: string;
  upload:
    | { kind: 'single'; url: string; method: 'PUT'; headers: Record<string, string>; expiresAt: string }
    | { kind: 'multipart'; uploadId: string; partSizeBytes: number; parts: { partNumber: number; url: string }[]; expiresAt: string };
}

async function mediaFetch<T>(
  method: string,
  path: string,
  body: unknown,
  token: string,
  signal?: AbortSignal,
): Promise<T> {
  const res = await fetch(`${MEDIA_API_BASE}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });
  if (!res.ok) {
    const code =
      res.status === 403 ? 'PLAN_GATE_REQUIRED'
      : res.status === 402 ? 'QUOTA_EXCEEDED'
      : res.status === 429 ? 'RATE_LIMIT_EXCEEDED'
      : 'MEDIA_JOB_FAILED';
    let msg = `Request failed (${res.status}).`;
    try {
      const j = (await res.json()) as { message?: string };
      if (j?.message) msg = j.message;
    } catch { /* non-JSON body */ }
    throw new MediaJobError(msg, code);
  }
  return (await res.json()) as T;
}

export async function uploadAsset(
  file: File,
  token: string,
  opts: { signal?: AbortSignal } = {},
): Promise<string> {
  const init = await mediaFetch<UploadInitResponse>(
    'POST',
    '/uploads/init',
    { filename: file.name, contentType: file.type || 'application/octet-stream', sizeBytes: file.size },
    token,
    opts.signal,
  );
  if (init.upload.kind !== 'single') {
    throw new MediaJobError('This file is too large for the current uploader.', 'UPLOAD_FAILED');
  }
  const put = await fetch(init.upload.url, {
    method: 'PUT',
    headers: init.upload.headers,
    body: file,
    signal: opts.signal,
  });
  if (!put.ok) {
    throw new MediaJobError(`Upload failed (${put.status}).`, 'UPLOAD_FAILED');
  }
  await mediaFetch('POST', '/uploads/complete', { assetId: init.assetId }, token, opts.signal);
  return init.assetId;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/lib/__tests__/media-jobs.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add src/lib/media-jobs.ts src/lib/__tests__/media-jobs.test.ts
git commit -m "feat(media): media-jobs client — config, fetch helper, uploadAsset"
```

---

### Task 3: Media-jobs client — create, poll, cancel

**Files:**
- Modify: `src/lib/media-jobs.ts`
- Modify: `src/lib/__tests__/media-jobs.test.ts`

**Interfaces:**
- Produces: `createMediaJob(req, token, signal?): Promise<string>` where `req = { tool: string; assetIds: string[]; params: Record<string, unknown>; idempotencyKey: string }`; `pollMediaJob(jobId, token, onProgress, opts?): Promise<PollResult>` where `PollResult = { status: 'completed'; downloadUrl?: string } | { status: 'failed'; error: string } | { status: 'cancelled' }`; `cancelMediaJob(jobId, token): Promise<void>`.

- [ ] **Step 1: Write the failing test (append to existing file)**

```ts
// append to src/lib/__tests__/media-jobs.test.ts
import { createMediaJob, pollMediaJob, cancelMediaJob } from '@/lib/media-jobs';

describe('createMediaJob', () => {
  it('POSTs /jobs with the request body and returns the job id', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse({ id: 'job-1', status: 'queued', progress: 0, outputs: [] }, 201),
    );
    const id = await createMediaJob(
      { tool: 'video_compress', assetIds: ['a'], params: { quality: 'balanced' }, idempotencyKey: 'k'.repeat(8) },
      'tok',
    );
    expect(id).toBe('job-1');
    const body = JSON.parse((fetchMock.mock.calls[0]![1] as RequestInit).body as string);
    expect(body).toMatchObject({ tool: 'video_compress', assetIds: ['a'], idempotencyKey: 'kkkkkkkk' });
  });
  it('maps a 403 to a PLAN_GATE_REQUIRED MediaJobError', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(jsonResponse({ message: 'Video requires Pro' }, 403));
    await expect(
      createMediaJob({ tool: 'video_compress', assetIds: ['a'], params: {}, idempotencyKey: 'k'.repeat(8) }, 'tok'),
    ).rejects.toMatchObject({ code: 'PLAN_GATE_REQUIRED' });
  });
});

describe('pollMediaJob', () => {
  it('reports progress and resolves with the download url on completion', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ id: 'j', status: 'running', progress: 40, outputs: [] }))
      .mockResolvedValueOnce(jsonResponse({ id: 'j', status: 'completed', progress: 100, outputs: [{ assetId: 'o', downloadUrl: 'https://r2.test/out.mp4' }] }));
    const seen: number[] = [];
    const res = await pollMediaJob('j', 'tok', (r) => seen.push(r), { intervalMs: 1 });
    expect(res).toEqual({ status: 'completed', downloadUrl: 'https://r2.test/out.mp4' });
    expect(seen).toContain(0.4);
  });
  it('resolves failed with the failure reason', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse({ id: 'j', status: 'failed', progress: 0, outputs: [], failureReason: 'bad codec' }),
    );
    const res = await pollMediaJob('j', 'tok', () => {}, { intervalMs: 1 });
    expect(res).toEqual({ status: 'failed', error: 'bad codec' });
  });
});

describe('cancelMediaJob', () => {
  it('POSTs the cancel route', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(jsonResponse({ id: 'j', status: 'cancelled', progress: 0, outputs: [] }));
    await cancelMediaJob('j', 'tok');
    expect(fetchMock.mock.calls[0]![0]).toBe('https://media.test/jobs/j/cancel');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/__tests__/media-jobs.test.ts`
Expected: FAIL — `createMediaJob` / `pollMediaJob` / `cancelMediaJob` not exported.

- [ ] **Step 3: Write minimal implementation (append to `src/lib/media-jobs.ts`)**

```ts
// append to src/lib/media-jobs.ts

interface JobOutputView { assetId: string; downloadUrl?: string }
interface JobView {
  id: string;
  status: string; // queued | running | completed | failed | cancelled
  progress: number; // 0..100
  outputs: JobOutputView[];
  failureReason?: string;
}

export interface CreateMediaJobRequest {
  tool: string;
  assetIds: string[];
  params: Record<string, unknown>;
  idempotencyKey: string;
}

export async function createMediaJob(
  req: CreateMediaJobRequest,
  token: string,
  signal?: AbortSignal,
): Promise<string> {
  const job = await mediaFetch<JobView>('POST', '/jobs', req, token, signal);
  return job.id;
}

export type PollResult =
  | { status: 'completed'; downloadUrl?: string }
  | { status: 'failed'; error: string }
  | { status: 'cancelled' };

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => { clearTimeout(t); reject(new MediaJobError('cancelled', 'CANCELLED')); }, { once: true });
  });
}

export async function pollMediaJob(
  jobId: string,
  token: string,
  onProgress: (ratio: number) => void,
  opts: { signal?: AbortSignal; intervalMs?: number } = {},
): Promise<PollResult> {
  const interval = opts.intervalMs ?? 1500;
  for (;;) {
    const job = await mediaFetch<JobView>('GET', `/jobs/${jobId}`, undefined, token, opts.signal);
    onProgress(Math.max(0, Math.min(1, (job.progress ?? 0) / 100)));
    if (job.status === 'completed') {
      return { status: 'completed', downloadUrl: job.outputs.find((o) => o.downloadUrl)?.downloadUrl };
    }
    if (job.status === 'failed') return { status: 'failed', error: job.failureReason ?? 'Processing failed.' };
    if (job.status === 'cancelled') return { status: 'cancelled' };
    await sleep(interval, opts.signal);
  }
}

export async function cancelMediaJob(jobId: string, token: string): Promise<void> {
  await mediaFetch('POST', `/jobs/${jobId}/cancel`, {}, token);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/lib/__tests__/media-jobs.test.ts`
Expected: PASS (all tests in the file).

- [ ] **Step 5: Commit**

```bash
git add src/lib/media-jobs.ts src/lib/__tests__/media-jobs.test.ts
git commit -m "feat(media): create/poll/cancel media jobs with progress + typed errors"
```

---

### Task 4: FfmpegToolShell — server-lane integration + cancel

**Files:**
- Modify: `src/components/tools/FfmpegToolShell.tsx`
- Add i18n keys: `public/locales/{en-US,es-ES,hi-IN}/tools.json` (under `shell`)

**Interfaces:**
- Consumes: `chooseLane` (Task 1); `isServerMediaAvailable`, `uploadAsset`, `createMediaJob`, `pollMediaJob`, `cancelMediaJob`, `MediaJobError` (Tasks 2–3); `usePlan()` → `{ name }`; `useAuth()` from `@clerk/clerk-react` → `getToken`.
- Produces: two new optional props on `FfmpegToolShellProps` — `file?: File | null` and `serverJob?: () => { tool: string; params: Record<string, unknown> }`. When both are provided and `VITE_MEDIA_API_URL` is set, large files route server-side; otherwise behavior is unchanged.

- [ ] **Step 1: Add the i18n keys (en-US), then mirror to es/hi**

In `public/locales/en-US/tools.json`, inside the `"shell"` object (next to `ffmpeg_encoding_pct`), add:

```json
    "server_uploading": "Uploading to server…",
    "server_processing": "Processing on server… {pct}%",
    "server_cancel_cta": "Cancel",
    "server_needs_pro": "This video is too large for in-browser processing. Upgrade to Pro to process large videos on our servers.",
    "server_slow_hint": "Large file — in-browser encoding may be slow. Pro plans process large videos on our servers (faster).",
    "server_signin_required": "Sign in to process large videos on the server.",
```

Add the same six keys verbatim to `public/locales/es-ES/tools.json` and `public/locales/hi-IN/tools.json` inside their `"shell"` objects. Then run:

```bash
node scripts/gen-i18n-types.mjs
```

- [ ] **Step 2: Write the failing test**

```ts
// src/components/tools/__tests__/FfmpegToolShell.server.test.tsx
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { FfmpegToolShell } from '@/components/tools/FfmpegToolShell';

vi.mock('@/hooks/usePlan', () => ({ usePlan: () => ({ name: 'Free', isLoaded: true }) }));
vi.mock('@clerk/clerk-react', () => ({ useAuth: () => ({ getToken: async () => 'tok' }) }));
vi.mock('@/lib/media-jobs', () => ({ isServerMediaAvailable: () => true, uploadAsset: vi.fn(), createMediaJob: vi.fn(), pollMediaJob: vi.fn(), cancelMediaJob: vi.fn(), MediaJobError: class extends Error {} }));

// Minimal i18n + query providers reused from existing shell tests.
import { TestProviders } from '@/test/TestProviders';

describe('FfmpegToolShell server lane — blocked state', () => {
  it('shows the upgrade CTA when a >250MB file is picked by a non-Pro user', async () => {
    const bigFile = new File([new Uint8Array(1)], 'big.mp4', { type: 'video/mp4' });
    Object.defineProperty(bigFile, 'size', { value: 300 * 1024 * 1024 });
    render(
      <TestProviders>
        <FfmpegToolShell
          toolId="media.video_compress" toolFullSlug="/tools/media/video-compress" testidPrefix="vc"
          canRun inputs={<div />} buildInputs={() => ({ video: 'data:,' })}
          file={bigFile} serverJob={() => ({ tool: 'video_compress', params: {} })}
        />,
      </TestProviders>,
    );
    // Clicking run with a blocked file surfaces the needs-pro message.
    screen.getByTestId('vc-run').click();
    expect(await screen.findByText(/Upgrade to Pro to process large videos/i)).toBeInTheDocument();
  });
});
```

> Note: if `@/test/TestProviders` does not exist, create a tiny wrapper mirroring the provider setup already used in `src/components/tools/__tests__/AiPromptShell.validation.test.tsx` (i18n + `QueryClientProvider` + `MemoryRouter`). Reuse that file's imports verbatim.

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run src/components/tools/__tests__/FfmpegToolShell.server.test.tsx`
Expected: FAIL — props `file`/`serverJob` not accepted / no blocked UI.

- [ ] **Step 4: Implement the server lane in `FfmpegToolShell.tsx`**

Add imports at the top:

```tsx
import { useAuth } from '@clerk/clerk-react';
import { usePlan } from '@/hooks/usePlan';
import { chooseLane } from '@/lib/media-routing';
import { isServerMediaAvailable, uploadAsset, createMediaJob, pollMediaJob, cancelMediaJob, MediaJobError } from '@/lib/media-jobs';
```

Extend the props interface:

```tsx
  /** Raw File for the server lane (large-file offload). Omit → always client. */
  file?: File | null;
  /** Server job descriptor for the large-file lane. Omit → always client. */
  serverJob?: () => { tool: string; params: Record<string, unknown> };
```

Add the params to the component signature and set up plan/auth/cancel state:

```tsx
export function FfmpegToolShell({ toolId, toolFullSlug, testidPrefix, inputs, buildInputs, canRun, downloadName, onRestore, file, serverJob }: FfmpegToolShellProps) {
  const { t } = useTranslation('tools');
  const [state, setState] = useState<S>(INITIAL);
  const [progress, setProgress] = useState<number | null>(null);
  const { name: planName } = usePlan();
  const isPro = planName === 'Pro' || planName === 'Team';
  const { getToken } = useAuth();
  const abortRef = useRef<AbortController | null>(null);
```

Replace the body of `run()` so it decides the lane first. The server branch uploads → creates → polls → shows the download; the client branch is the existing code (unchanged):

```tsx
  async function run() {
    setState({ ...INITIAL, status: 'running' });
    setProgress(null);
    const builtInputs = buildInputs();

    // Server lane — only when a page opts in (file + serverJob) and it's configured.
    if (file && serverJob && isServerMediaAvailable()) {
      const decision = chooseLane({ sizeBytes: file.size, isPro, serverAvailable: true });
      if (decision.lane === 'blocked') {
        setState({ ...INITIAL, status: 'error', errorCode: 'PLAN_GATE_REQUIRED', errorMessage: t('shell.server_needs_pro', { defaultValue: 'This video is too large for in-browser processing. Upgrade to Pro to process large videos on our servers.' }) });
        return;
      }
      if (decision.lane === 'server') {
        const controller = new AbortController();
        abortRef.current = controller;
        try {
          const token = await getToken();
          if (!token) {
            setState({ ...INITIAL, status: 'error', errorCode: 'PLAN_GATE_REQUIRED', errorMessage: t('shell.server_signin_required', { defaultValue: 'Sign in to process large videos on the server.' }) });
            return;
          }
          setProgress(0);
          const assetId = await uploadAsset(file, token, { signal: controller.signal });
          const { tool, params } = serverJob();
          const jobId = await createMediaJob({ tool, assetIds: [assetId], params, idempotencyKey: crypto.randomUUID() }, token, controller.signal);
          const result = await pollMediaJob(jobId, token, setProgress, { signal: controller.signal });
          if (result.status === 'completed' && result.downloadUrl) {
            setState({ status: 'success', dataUrl: result.downloadUrl, byteSize: null, originalSize: file.size, outputExt: (downloadName?.split('.').pop() ?? ''), errorCode: null, errorMessage: null });
            recordToolRun(toolFullSlug, { inputSnapshot: builtInputs, outputSnapshot: { note: 'Server-processed media — open the tool to reproduce.' } });
          } else if (result.status === 'cancelled') {
            setState(INITIAL);
          } else {
            setState({ ...INITIAL, status: 'error', errorCode: 'MEDIA_JOB_FAILED', errorMessage: result.status === 'failed' ? result.error : 'Processing failed.' });
          }
        } catch (err) {
          if (err instanceof MediaJobError && err.code === 'CANCELLED') { setState(INITIAL); }
          else {
            const code = err instanceof MediaJobError ? err.code : 'MEDIA_JOB_FAILED';
            setState({ ...INITIAL, status: 'error', errorCode: code, errorMessage: err instanceof Error ? err.message : 'Server processing failed.' });
          }
        } finally {
          abortRef.current = null;
        }
        return;
      }
      // decision.lane === 'client' → fall through to the client path below.
    }

    // Client lane (existing behavior).
    setFfmpegProgressListener((ratio) => setProgress(ratio));
    let r;
    try {
      r = await mediaClientRunner.run({ toolId, toolSlug: toolFullSlug, inputs: builtInputs });
    } finally {
      setFfmpegProgressListener(null);
    }
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      const byteSize = typeof o.byte_size === 'number' ? o.byte_size : null;
      const originalSize = typeof o.original_size === 'number' ? o.original_size : null;
      const outputExt = String(o.output_ext ?? '');
      setState({ status: 'success', dataUrl: String(o.data_url ?? ''), byteSize, originalSize, outputExt, errorCode: null, errorMessage: null });
      recordToolRun(toolFullSlug, { inputSnapshot: builtInputs, outputSnapshot: { output_ext: outputExt, byte_size: byteSize, original_size: originalSize, note: 'Media output not embedded — open the tool to reproduce.' } });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: r.errorCode, errorMessage: r.errorMessage });
    }
  }

  function cancelServerJob() {
    abortRef.current?.abort();
  }
```

Update the running-state block to show the server progress label + a Cancel button when a server job is in flight (abortRef set). Replace the existing `state.status === 'running'` progress block with:

```tsx
          {state.status === 'running' ? (
            <div className="space-y-1.5" data-testid={`${testidPrefix}-progress`}>
              {progress !== null ? (
                <>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary transition-[width] duration-200" style={{ width: `${Math.round(progress * 100)}%` }} />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs text-muted-foreground">
                      {abortRef.current
                        ? t('shell.server_processing', { defaultValue: 'Processing on server… {pct}%', pct: Math.round(progress * 100) })
                        : t('shell.ffmpeg_encoding_pct', { defaultValue: 'Encoding… {pct}%', pct: Math.round(progress * 100) })}
                    </p>
                    {abortRef.current ? (
                      <Button variant="ghost" size="sm" onClick={cancelServerJob} data-testid={`${testidPrefix}-cancel`}>
                        {t('shell.server_cancel_cta', { defaultValue: 'Cancel' })}
                      </Button>
                    ) : null}
                  </div>
                </>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {t('shell.ffmpeg_progress_hint', { defaultValue: 'First run downloads the ffmpeg.wasm core (~30 MB). Subsequent runs are instant.' })}
                </p>
              )}
            </div>
          ) : null}
```

The existing error Alert already renders `QuotaUpsellActions errorCode={state.errorCode}`, which shows an "Upgrade plan" button for `PLAN_GATE_REQUIRED` — no change needed there.

- [ ] **Step 5: Run the test + typecheck**

Run: `npx vitest run src/components/tools/__tests__/FfmpegToolShell.server.test.tsx`
Expected: PASS.
Run: `npx tsc -b --noEmit --force`
Expected: no output.

- [ ] **Step 6: Commit**

```bash
git add src/components/tools/FfmpegToolShell.tsx src/components/tools/__tests__/FfmpegToolShell.server.test.tsx src/i18n/keys.gen.ts public/locales/en-US/tools.json public/locales/es-ES/tools.json public/locales/hi-IN/tools.json src/test/TestProviders.tsx
git commit -m "feat(media): FfmpegToolShell server-lane (upload→job→poll→download) + cancel"
```

---

### Task 5: Wire VideoCompressPage to the server lane

**Files:**
- Modify: `src/pages/tools/media/video-compress/VideoCompressPage.tsx`
- Modify: `src/pages/tools/media/video-compress/__tests__/VideoCompressPage.test.tsx`

**Interfaces:**
- Consumes: `FfmpegToolShell` `file` + `serverJob` props (Task 4).
- Produces: a `toServerParams` mapping from the page's client knobs (crf, preset, max_height) to `videoCompressParams` (`quality`, `speed`, `maxHeight`).

Server schema reminder (`.strict()` — send only these): `video_compress` → `{ quality: 'high'|'balanced'|'small'|'tiny'; speed: 'veryfast'|'faster'|'fast'|'medium'|'slow'; maxHeight?: 144–4320 }`.

- [ ] **Step 1: Write the failing test (mapping is a pure exported helper)**

```ts
// append to src/pages/tools/media/video-compress/__tests__/VideoCompressPage.test.tsx
import { toServerCompressParams } from '@/pages/tools/media/video-compress/VideoCompressPage';

describe('toServerCompressParams', () => {
  it('maps CRF to a quality bucket', () => {
    expect(toServerCompressParams({ crf: 19, preset: 'veryfast', maxHeight: 0 }).quality).toBe('high');
    expect(toServerCompressParams({ crf: 24, preset: 'veryfast', maxHeight: 0 }).quality).toBe('balanced');
    expect(toServerCompressParams({ crf: 30, preset: 'veryfast', maxHeight: 0 }).quality).toBe('small');
    expect(toServerCompressParams({ crf: 38, preset: 'veryfast', maxHeight: 0 }).quality).toBe('tiny');
  });
  it('maps client preset to the server speed enum', () => {
    expect(toServerCompressParams({ crf: 28, preset: 'ultrafast', maxHeight: 0 }).speed).toBe('veryfast');
    expect(toServerCompressParams({ crf: 28, preset: 'slower', maxHeight: 0 }).speed).toBe('slow');
    expect(toServerCompressParams({ crf: 28, preset: 'medium', maxHeight: 0 }).speed).toBe('medium');
  });
  it('omits maxHeight when 0 (keep original) and passes it through otherwise', () => {
    expect(toServerCompressParams({ crf: 28, preset: 'veryfast', maxHeight: 0 }).maxHeight).toBeUndefined();
    expect(toServerCompressParams({ crf: 28, preset: 'veryfast', maxHeight: 720 }).maxHeight).toBe(720);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/pages/tools/media/video-compress/__tests__/VideoCompressPage.test.tsx`
Expected: FAIL — `toServerCompressParams` not exported.

- [ ] **Step 3: Implement the mapper + wire the page**

Add the exported mapper near the top of `VideoCompressPage.tsx` (module scope):

```tsx
type ClientCompress = { crf: number; preset: string; maxHeight: number };
export function toServerCompressParams({ crf, preset, maxHeight }: ClientCompress): { quality: 'high' | 'balanced' | 'small' | 'tiny'; speed: 'veryfast' | 'faster' | 'fast' | 'medium' | 'slow'; maxHeight?: number } {
  const quality = crf <= 20 ? 'high' : crf <= 26 ? 'balanced' : crf <= 32 ? 'small' : 'tiny';
  const speed = preset === 'ultrafast' ? 'veryfast'
    : preset === 'slower' ? 'slow'
    : (['veryfast', 'faster', 'fast', 'medium', 'slow'] as const).includes(preset as never) ? (preset as 'veryfast' | 'faster' | 'fast' | 'medium' | 'slow')
    : 'medium';
  return { quality, speed, ...(maxHeight > 0 ? { maxHeight } : {}) };
}
```

In `Body`, keep the picked `File` in state and pass it plus `serverJob` to the shell:

```tsx
  const [file, setFile] = useState<File | null>(null);
  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; if (!f) return;
    setFile(f);
    setData(await readFile(f)); setFileName(f.name);
  }
  function clear() { setData(''); setFileName(''); setFile(null); if (fileRef.current) fileRef.current.value = ''; }
```

Add the two props to the `<FfmpegToolShell …>`:

```tsx
      file={file}
      serverJob={() => ({ tool: 'video_compress', params: toServerCompressParams({ crf: Number(crf), preset, maxHeight: Number(maxHeight) }) })}
```

- [ ] **Step 4: Run test + typecheck**

Run: `npx vitest run src/pages/tools/media/video-compress/__tests__/VideoCompressPage.test.tsx`
Expected: PASS.
Run: `npx tsc -b --noEmit --force`
Expected: no output.

- [ ] **Step 5: Commit**

```bash
git add src/pages/tools/media/video-compress/VideoCompressPage.tsx src/pages/tools/media/video-compress/__tests__/VideoCompressPage.test.tsx
git commit -m "feat(media): route large video_compress jobs to the server queue"
```

---

### Task 6: Wire VideoConvert, VideoTrim, VideoToGif to the server lane

**Files:**
- Modify: `src/pages/tools/media/video-convert/VideoConvertPage.tsx`
- Modify: `src/pages/tools/media/video-trim/VideoTrimPage.tsx`
- Modify: `src/pages/tools/media/video-to-gif/VideoToGifPage.tsx`
- Test: reuse/extend each page's existing `__tests__` file (or add a mapper test where a mapping exists).

**Interfaces:**
- Consumes: `FfmpegToolShell` `file` + `serverJob` props (Task 4).
- Server schemas (`.strict()`): `video_format_convert` → `{ target: <container>; mode: 'auto' | 'reencode' }`; `video_trim` → `{ start: number; end?: number; mode: 'fast' | 'precise' }`; `video_to_gif` → `{ trim?: { start; end? }; fps: 5–30; width: 64–1280; highQuality: boolean; loop: boolean }`.

For **each** of the three pages, apply the same three edits shown for VideoCompress: (a) add `const [file, setFile] = useState<File | null>(null);` and set it in `onFile`, clear it in `clear()`; (b) pass `file={file}`; (c) pass `serverJob`. The `serverJob` bodies:

- [ ] **Step 1: VideoConvertPage — add file state + serverJob**

```tsx
// in onFile: setFile(f); in clear(): setFile(null);
      file={file}
      serverJob={() => ({ tool: 'video_format_convert', params: { target: format, mode: 'auto' } })}
```

- [ ] **Step 2: VideoTrimPage — add file state + serverJob**

The trim page has `start`/`end` numeric state. Map:

```tsx
      file={file}
      serverJob={() => ({ tool: 'video_trim', params: { start: Number(start), ...(Number(end) > Number(start) ? { end: Number(end) } : {}), mode: 'precise' } })}
```

- [ ] **Step 3: VideoToGifPage — add file state + serverJob**

The gif page has `fps`/`width` (and possibly a trim). Map only the fields the page exposes; rely on server defaults for the rest:

```tsx
      file={file}
      serverJob={() => ({ tool: 'video_to_gif', params: { fps: Number(fps), width: Number(width), highQuality: true, loop: true } })}
```

> If a page's state variable names differ (e.g. the gif page uses `size` not `width`), read the page first and map the actual state variable; do not invent fields. Clamp to the server ranges only if the page's own input allows out-of-range values.

- [ ] **Step 4: Typecheck + run the media page tests**

Run: `npx tsc -b --noEmit --force`
Expected: no output.
Run: `npx vitest run src/pages/tools/media`
Expected: PASS (all existing media page tests stay green).

- [ ] **Step 5: Commit**

```bash
git add src/pages/tools/media/video-convert/VideoConvertPage.tsx src/pages/tools/media/video-trim/VideoTrimPage.tsx src/pages/tools/media/video-to-gif/VideoToGifPage.tsx
git commit -m "feat(media): route large convert/trim/to-gif jobs to the server queue"
```

---

### Task 7: Full-suite guard + docs

**Files:**
- Modify: `.env.example` (clarify `VITE_MEDIA_API_URL` is now consumed)
- Modify: `docs/superpowers/specs/2026-07-24-server-queue-video-tools-design.md` (mark implemented)

- [ ] **Step 1: Update `.env.example`**

Change the `VITE_MEDIA_API_URL` comment block to note it is now required for the large-file server lane (unset = client-only fallback):

```
# Media platform API base URL (fyxel-processor Fastify API). REQUIRED to enable
# the large-file server lane for video tools (compress/convert/trim/to-gif).
# When unset, those tools run everything in-browser (client-only fallback).
# VITE_MEDIA_API_URL=https://media.fyxel.example
```

- [ ] **Step 2: Run the entire runner + tools test suite**

Run: `npx vitest run src/lib src/components/tools src/pages/tools/media`
Expected: all PASS.

- [ ] **Step 3: Typecheck the whole project**

Run: `npx tsc -b --noEmit --force`
Expected: no output.

- [ ] **Step 4: Commit**

```bash
git add .env.example docs/superpowers/specs/2026-07-24-server-queue-video-tools-design.md
git commit -m "docs(media): document VITE_MEDIA_API_URL server-lane requirement"
```

---

### Task 8: Deploy (requires explicit user go-ahead — outward-facing)

**Do not run these steps until the user explicitly approves deployment.** Deployment is outward-facing.

- [ ] **Step 1: Confirm processor Fastify CORS allows the portal origin**

Check `fyxel-processor/apps/api` CORS config includes the production portal origin. If missing, add it (the only possible non-portal change) and redeploy the processor API. If already present, no change.

- [ ] **Step 2: Set the portal build env**

Set `VITE_MEDIA_API_URL` to the production processor Fastify URL in the Cloudflare Pages project env for the portal.

- [ ] **Step 3: Verify the processor is consuming jobs**

Confirm `fyxel-processor/apps/processor` is running and polling (`/processor/health` returns ok; a test job transitions queued→running→completed).

- [ ] **Step 4: Deploy the portal**

```bash
# from fyxel-portal, after `pnpm build`
wrangler pages deploy dist --project-name <portal-project> --branch main
```

- [ ] **Step 5: Live smoke**

- A >50 MB clip as a **Pro** user → shows "Uploading…" → "Processing on server… N%" → Cancel available → download works.
- A small clip (any plan) → client path unchanged (in-browser encode + progress bar).
- A >250 MB clip as a **Free** user → upgrade CTA, no upload attempted.

---

## Self-Review

- **Spec coverage:** routing matrix → Task 1; media-jobs client (upload/create/poll/cancel) → Tasks 2–3; hybrid routing + cancel + unified progress + blocked CTA in the shell → Task 4; the four tool pages → Tasks 5–6; billing/gating → reused server-side (verified, no portal code); `VITE_MEDIA_API_URL` config + deploy → Tasks 7–8. All spec sections covered.
- **Placeholder scan:** all code steps show complete code; the one conditional ("if page state names differ") instructs reading the actual file rather than inventing — acceptable because page state names vary and must be read live.
- **Type consistency:** `chooseLane` signature, `MediaJobError.code`, `PollResult` shape, `CreateMediaJobRequest`, and the `file`/`serverJob` prop names are used identically across tasks. Server param field names (`quality`/`speed`/`maxHeight`, `target`/`mode`, `start`/`end`/`mode`, `fps`/`width`/`highQuality`/`loop`) match the `.strict()` schemas.
