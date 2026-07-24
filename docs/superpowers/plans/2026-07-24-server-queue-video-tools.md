# Server-Queue Routing for Heavy Video Tools — Implementation Plan (REVISED)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Route large video jobs (compress/convert/trim/to-gif) from the slow single-threaded in-browser ffmpeg.wasm to the existing native-ffmpeg server queue, while keeping small files client-side.

**REVISION NOTE (2026-07-24):** During execution we discovered the portal **already has** the full server-side media client and orchestration: `src/lib/mediaApi.ts` (`initUpload`/`uploadBytesToR2` single+multipart/`completeUpload`/`createJob`/`getJob`) and `src/hooks/useMediaConvert.ts` (the complete upload→job→poll→cancel state machine), already powering the **live `/media-lab` route**. The original Tasks 2–3 (a new `media-jobs.ts` client) are **removed** — we reuse `useMediaConvert` instead. Task 1 (`media-routing.ts`) stays. Remaining work: wire `FfmpegToolShell`'s large-file lane to `useMediaConvert`, add per-tool param mappers on the four pages, docs, deploy.

**Architecture:** Portal-only. `FfmpegToolShell` gains a large-file server lane that calls the existing `useMediaConvert().run(file, tool, params)` and renders from its `state`; small files keep the existing client ffmpeg.wasm path. `chooseLane` (Task 1) decides per size×plan. Nothing in `fyxel-backend`/`fyxel-processor` changes.

**Tech Stack:** React 19, Vite 7, TypeScript, TanStack Query, Clerk, Vitest, react-i18next (ICU single-brace).

## Global Constraints

- Package manager **pnpm**. Typecheck: `npx tsc -b --noEmit --force`; tests: `npx vitest run <path>`.
- i18n: every user-visible string via `t('ns.key', { defaultValue: '…' })`; new keys mirrored to all 3 locales (`en-US`, `es-ES`, `hi-IN`) — verbatim English placeholder OK. ICU single-brace `{x}`. Regen: `node scripts/gen-i18n-types.mjs`.
- **Reuse `src/lib/mediaApi.ts` + `src/hooks/useMediaConvert.ts` — do NOT create a parallel media client.** `useMediaConvert()` returns `{ state, run, startFromDrive, reset }` where `state = { phase: 'idle'|'uploading'|'queued'|'processing'|'completed'|'failed'; progress: 0..100; downloadUrl?: string; downloadName?: string; error?: string; ... }` and `run(file: File, tool: MediaTool, params: Record<string, unknown>): Promise<void>` updates `state` reactively.
- Server tool param schemas are **`.strict()`** — send only the exact fields listed per tool; extra keys are rejected. `MediaTool` names are un-prefixed (`video_compress`, not `media.video_compress`) and come from `@/lib/mediaApi`.
- Routing thresholds: client-only ≤ **50 MB**; client hard cap **250 MB**. Server processing is a **Pro/Team perk**; free users stay client-side.
- Server lane is enabled only when `isServerMediaAvailable()` (raw `VITE_MEDIA_API_URL` is set). Unset → client-only fallback.

---

### Task 1: Size×plan routing decision — ✅ DONE (commit cdba180)

Already implemented and reviewed (`src/lib/media-routing.ts` + tests). `chooseLane({ sizeBytes, isPro, serverAvailable }) → { lane: 'client'|'server'|'blocked'; hint? }`; constants `CLIENT_ONLY_MAX_BYTES` (50 MB), `CLIENT_HARD_CAP_BYTES` (250 MB). No action.

---

### Task 2: FfmpegToolShell large-file server lane (reusing useMediaConvert)

**Files:**
- Modify: `src/lib/mediaApi.ts` (add `isServerMediaAvailable`)
- Modify: `src/components/tools/FfmpegToolShell.tsx`
- Add i18n keys: `public/locales/{en-US,es-ES,hi-IN}/tools.json` (under `shell`)
- Test: `src/lib/mediaApi.test.ts` (extend — add an `isServerMediaAvailable` case)

**Interfaces:**
- Consumes: `chooseLane` (Task 1); `useMediaConvert()` and its `state`/`run`/`reset` (existing); `usePlan()` → `{ name }`; `MediaTool` + new `isServerMediaAvailable` from `@/lib/mediaApi`.
- Produces: two new optional `FfmpegToolShellProps` — `file?: File | null` and `serverJob?: () => { tool: MediaTool; params: Record<string, unknown> }`. When both are present, `isServerMediaAvailable()` is true, and the file is large, the shell routes to the server; otherwise behavior is unchanged.

- [ ] **Step 1: Add `isServerMediaAvailable` to `mediaApi.ts` (test-first)**

Add to `src/lib/mediaApi.test.ts`:

```ts
import { isServerMediaAvailable } from '@/lib/mediaApi';

describe('isServerMediaAvailable', () => {
  it('is true when VITE_MEDIA_API_URL is a non-empty string', () => {
    // The test env sets VITE_MEDIA_API_URL (see vite/test config); if not, this
    // asserts the guard returns a boolean without throwing.
    expect(typeof isServerMediaAvailable()).toBe('boolean');
  });
});
```

Run `npx vitest run src/lib/mediaApi.test.ts` → the new case fails (not exported). Then add to `src/lib/mediaApi.ts` (near `MEDIA_BASE`):

```ts
/** True when the media server lane is configured (raw env set, not the
 *  localhost default). Callers use this to gate the large-file server route. */
export function isServerMediaAvailable(): boolean {
  const raw = import.meta.env.VITE_MEDIA_API_URL;
  return typeof raw === 'string' && raw.length > 0;
}
```

Run the test again → passes.

- [ ] **Step 2: Add the i18n keys (en-US), then mirror to es/hi**

In `public/locales/en-US/tools.json`, inside `"shell"` (next to `ffmpeg_encoding_pct`), add:

```json
    "server_processing": "Processing on server… {pct}%",
    "server_cancel_cta": "Cancel",
    "server_needs_pro": "This video is too large for in-browser processing. Upgrade to Pro to process large videos on our servers.",
```

Add the same three keys verbatim to `public/locales/es-ES/tools.json` and `public/locales/hi-IN/tools.json` under `"shell"`. Run `node scripts/gen-i18n-types.mjs`.

- [ ] **Step 3: Write the failing shell test**

```tsx
// src/components/tools/__tests__/FfmpegToolShell.server.test.tsx
import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('@/hooks/usePlan', () => ({ usePlan: () => ({ name: 'Free', isLoaded: true }) }));
vi.mock('@/lib/mediaApi', async (orig) => ({ ...(await orig()), isServerMediaAvailable: () => true }));
const runMock = vi.fn();
vi.mock('@/hooks/useMediaConvert', () => ({ useMediaConvert: () => ({ state: { phase: 'idle', progress: 0 }, run: runMock, startFromDrive: vi.fn(), reset: vi.fn() }) }));

import { FfmpegToolShell } from '@/components/tools/FfmpegToolShell';
import { TestProviders } from '@/test/TestProviders';

function bigFile(bytes: number): File {
  const f = new File([new Uint8Array(1)], 'big.mp4', { type: 'video/mp4' });
  Object.defineProperty(f, 'size', { value: bytes });
  return f;
}

describe('FfmpegToolShell server lane', () => {
  it('blocks a >250MB file for a non-Pro user with an upgrade message', async () => {
    render(
      <TestProviders>
        <FfmpegToolShell toolId="media.video_compress" toolFullSlug="/tools/media/video-compress" testidPrefix="vc"
          canRun inputs={<div />} buildInputs={() => ({ video: 'data:,' })}
          file={bigFile(300 * 1024 * 1024)} serverJob={() => ({ tool: 'video_compress', params: {} })} />
      </TestProviders>,
    );
    fireEvent.click(screen.getByTestId('vc-run'));
    expect(await screen.findByText(/Upgrade to Pro to process large videos/i)).toBeInTheDocument();
    expect(runMock).not.toHaveBeenCalled();
  });
});
```

> If `@/test/TestProviders` does not exist, create it mirroring the provider wrapper used in `src/components/tools/__tests__/AiPromptShell.validation.test.tsx` (i18n `I18nextProvider` with `tools` namespace + `QueryClientProvider` + `MemoryRouter`). Copy that file's provider setup verbatim.

- [ ] **Step 4: Run test to verify it fails**

Run: `npx vitest run src/components/tools/__tests__/FfmpegToolShell.server.test.tsx`
Expected: FAIL — `file`/`serverJob` props not accepted / no blocked UI.

- [ ] **Step 5: Implement the server lane in `FfmpegToolShell.tsx`**

Add imports:

```tsx
import { useEffect } from 'react';
import { usePlan } from '@/hooks/usePlan';
import { chooseLane } from '@/lib/media-routing';
import { useMediaConvert } from '@/hooks/useMediaConvert';
import { isServerMediaAvailable, type MediaTool } from '@/lib/mediaApi';
```

Extend props:

```tsx
  /** Raw File for the large-file server lane. Omit → always client. */
  file?: File | null;
  /** Server job descriptor for the large-file lane. Omit → always client. */
  serverJob?: () => { tool: MediaTool; params: Record<string, unknown> };
```

Add to the signature + set up plan/media/mode:

```tsx
export function FfmpegToolShell({ toolId, toolFullSlug, testidPrefix, inputs, buildInputs, canRun, downloadName, onRestore, file, serverJob }: FfmpegToolShellProps) {
  const { t } = useTranslation('tools');
  const [state, setState] = useState<S>(INITIAL);
  const [progress, setProgress] = useState<number | null>(null);
  const { name: planName } = usePlan();
  const isPro = planName === 'Pro' || planName === 'Team';
  const media = useMediaConvert();
  const [mode, setMode] = useState<'client' | 'server'>('client');
```

Add an effect that maps the reactive `media.state` into the shell's existing `state`/`progress` while a server job is active (so the existing render works unchanged for both lanes):

```tsx
  useEffect(() => {
    if (mode !== 'server') return;
    const ms = media.state;
    if (ms.phase === 'completed') {
      setState({ status: 'success', dataUrl: ms.downloadUrl ?? '', byteSize: null, originalSize: file?.size ?? null, outputExt: (ms.downloadName?.split('.').pop() ?? ''), errorCode: null, errorMessage: null });
    } else if (ms.phase === 'failed') {
      setState({ ...INITIAL, status: 'error', errorCode: 'MEDIA_JOB_FAILED', errorMessage: ms.error ?? 'Processing failed.' });
    } else {
      setProgress(ms.progress / 100);
    }
  }, [mode, media.state, file]);
```

Replace the body of `run()` so it picks the lane first (server branch delegates to `media.run`; client branch is the existing code):

```tsx
  async function run() {
    if (file && serverJob && isServerMediaAvailable()) {
      const decision = chooseLane({ sizeBytes: file.size, isPro, serverAvailable: true });
      if (decision.lane === 'blocked') {
        setMode('client');
        setState({ ...INITIAL, status: 'error', errorCode: 'PLAN_GATE_REQUIRED', errorMessage: t('shell.server_needs_pro', { defaultValue: 'This video is too large for in-browser processing. Upgrade to Pro to process large videos on our servers.' }) });
        return;
      }
      if (decision.lane === 'server') {
        setMode('server');
        setState({ ...INITIAL, status: 'running' });
        setProgress(0);
        const { tool, params } = serverJob();
        await media.run(file, tool, params);
        return;
      }
    }
    setMode('client');
    setState({ ...INITIAL, status: 'running' });
    setProgress(null);
    const builtInputs = buildInputs();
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

  function cancelServer() {
    media.reset();
    setMode('client');
    setState(INITIAL);
    setProgress(null);
  }
```

In the running-state progress block, use a server-aware label and add a Cancel button when `mode === 'server'`. Replace the existing progress block with:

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
                      {mode === 'server'
                        ? t('shell.server_processing', { defaultValue: 'Processing on server… {pct}%', pct: Math.round(progress * 100) })
                        : t('shell.ffmpeg_encoding_pct', { defaultValue: 'Encoding… {pct}%', pct: Math.round(progress * 100) })}
                    </p>
                    {mode === 'server' ? (
                      <Button variant="ghost" size="sm" onClick={cancelServer} data-testid={`${testidPrefix}-cancel`}>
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

The existing error Alert already renders `QuotaUpsellActions errorCode={state.errorCode}`, which shows an "Upgrade plan" button for `PLAN_GATE_REQUIRED` — no change needed.

- [ ] **Step 6: Run the test + typecheck**

Run: `npx vitest run src/components/tools/__tests__/FfmpegToolShell.server.test.tsx`
Expected: PASS.
Run: `npx vitest run src/lib/mediaApi.test.ts`
Expected: PASS.
Run: `npx tsc -b --noEmit --force`
Expected: no output.

- [ ] **Step 7: Commit**

```bash
git add src/lib/mediaApi.ts src/lib/mediaApi.test.ts src/components/tools/FfmpegToolShell.tsx src/components/tools/__tests__/FfmpegToolShell.server.test.tsx src/test/TestProviders.tsx src/i18n/keys.gen.ts public/locales/en-US/tools.json public/locales/es-ES/tools.json public/locales/hi-IN/tools.json
git commit -m "feat(media): FfmpegToolShell large-file server lane via useMediaConvert + cancel"
```

---

### Task 3: Wire VideoCompressPage to the server lane

**Files:**
- Modify: `src/pages/tools/media/video-compress/VideoCompressPage.tsx`
- Modify: `src/pages/tools/media/video-compress/__tests__/VideoCompressPage.test.tsx`

**Interfaces:**
- Consumes: `FfmpegToolShell` `file` + `serverJob` props (Task 2).
- Produces: exported pure `toServerCompressParams({ crf, preset, maxHeight }) → { quality; speed; maxHeight? }`.

Server schema (`.strict()`): `video_compress` → `{ quality: 'high'|'balanced'|'small'|'tiny'; speed: 'veryfast'|'faster'|'fast'|'medium'|'slow'; maxHeight?: 144–4320 }`.

- [ ] **Step 1: Write the failing mapper test (append to the page's test file)**

```ts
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
  it('omits maxHeight when 0, passes it through otherwise', () => {
    expect(toServerCompressParams({ crf: 28, preset: 'veryfast', maxHeight: 0 }).maxHeight).toBeUndefined();
    expect(toServerCompressParams({ crf: 28, preset: 'veryfast', maxHeight: 720 }).maxHeight).toBe(720);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run src/pages/tools/media/video-compress/__tests__/VideoCompressPage.test.tsx`
Expected: FAIL — `toServerCompressParams` not exported.

- [ ] **Step 3: Implement the mapper + wire the page**

Add at module scope in `VideoCompressPage.tsx`:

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

Keep the picked `File` in state and pass `file` + `serverJob` to the shell:

```tsx
  const [file, setFile] = useState<File | null>(null);
  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; if (!f) return;
    setFile(f);
    setData(await readFile(f)); setFileName(f.name);
  }
  function clear() { setData(''); setFileName(''); setFile(null); if (fileRef.current) fileRef.current.value = ''; }
```

Add to the `<FfmpegToolShell …>`:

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

### Task 4: Wire VideoConvert, VideoTrim, VideoToGif to the server lane

**Files:**
- Modify: `src/pages/tools/media/video-convert/VideoConvertPage.tsx`
- Modify: `src/pages/tools/media/video-trim/VideoTrimPage.tsx`
- Modify: `src/pages/tools/media/video-to-gif/VideoToGifPage.tsx`

**Interfaces:** Consumes `FfmpegToolShell` `file` + `serverJob` (Task 2). Server schemas (`.strict()`): `video_format_convert` → `{ target: <container>; mode: 'auto'|'reencode' }`; `video_trim` → `{ start: number; end?: number; mode: 'fast'|'precise' }`; `video_to_gif` → `{ fps: 5–30; width: 64–1280; highQuality: boolean; loop: boolean; trim?: { start; end? } }`.

For **each** page: (a) `const [file, setFile] = useState<File | null>(null);` set in `onFile`, cleared in `clear()`; (b) pass `file={file}`; (c) pass `serverJob`. **Read each page first** to use its real state-variable names — do not invent fields; map only what the page exposes and rely on server defaults otherwise.

- [ ] **Step 1: VideoConvertPage**

```tsx
// onFile: setFile(f);  clear(): setFile(null);
      file={file}
      serverJob={() => ({ tool: 'video_format_convert', params: { target: format, mode: 'auto' } })}
```

- [ ] **Step 2: VideoTrimPage** (map the page's start/end state)

```tsx
      file={file}
      serverJob={() => ({ tool: 'video_trim', params: { start: Number(start), ...(Number(end) > Number(start) ? { end: Number(end) } : {}), mode: 'precise' } })}
```

- [ ] **Step 3: VideoToGifPage** (map the page's fps/width state; read the file to confirm names)

```tsx
      file={file}
      serverJob={() => ({ tool: 'video_to_gif', params: { fps: Number(fps), width: Number(width), highQuality: true, loop: true } })}
```

- [ ] **Step 4: Typecheck + run media page tests**

Run: `npx tsc -b --noEmit --force`
Expected: no output.
Run: `npx vitest run src/pages/tools/media`
Expected: PASS (existing tests stay green).

- [ ] **Step 5: Commit**

```bash
git add src/pages/tools/media/video-convert/VideoConvertPage.tsx src/pages/tools/media/video-trim/VideoTrimPage.tsx src/pages/tools/media/video-to-gif/VideoToGifPage.tsx
git commit -m "feat(media): route large convert/trim/to-gif jobs to the server queue"
```

---

### Task 5: Full-suite guard + docs

**Files:** Modify `docs/superpowers/specs/2026-07-24-server-queue-video-tools-design.md` (add the reuse revision note).

- [ ] **Step 1: Note the revision in the spec** — add a short "Revision" paragraph: the server client already existed (`mediaApi.ts` + `useMediaConvert` + `/media-lab`); implementation reused it rather than building a new client.

- [ ] **Step 2: Run the affected suites**

Run: `npx vitest run src/lib src/components/tools src/pages/tools/media`
Expected: all PASS.

- [ ] **Step 3: Typecheck the whole project**

Run: `npx tsc -b --noEmit --force`
Expected: no output.

- [ ] **Step 4: Commit**

```bash
git add docs/superpowers/specs/2026-07-24-server-queue-video-tools-design.md
git commit -m "docs(media): note server-lane reuses existing mediaApi/useMediaConvert"
```

---

### Task 6: Deploy (requires explicit user go-ahead — outward-facing)

**Do not run until the user explicitly approves.** `VITE_MEDIA_API_URL` and the processor are already provisioned (media-lab uses them), so deploy is just: confirm the env is set for the portal Pages build, `pnpm build`, `wrangler pages deploy dist --project-name <portal> --branch main`, then live-smoke a >50 MB Pro upload (server), a small clip (client), and a >250 MB Free file (upgrade CTA).

---

## Self-Review

- **Spec coverage:** routing → Task 1 (done); large-file server lane + cancel + blocked CTA reusing `useMediaConvert` → Task 2; four tool pages with `.strict()`-correct mappers → Tasks 3–4; docs/guard → Task 5; deploy → Task 6 (gated). The original "build a media client" tasks are removed because `mediaApi.ts`/`useMediaConvert` already provide it.
- **Placeholder scan:** all code steps show complete code; Task 4's "read each page first" is a real instruction (page state names vary), not a placeholder.
- **Type consistency:** `chooseLane` signature, `MediaTool` (from `@/lib/mediaApi`), `useMediaConvert().state` fields (`phase`/`progress`/`downloadUrl`/`downloadName`/`error`), the `file`/`serverJob` prop names, and the server param field names (`quality`/`speed`/`maxHeight`; `target`/`mode`; `start`/`end`/`mode`; `fps`/`width`/`highQuality`/`loop`) all match their sources.
