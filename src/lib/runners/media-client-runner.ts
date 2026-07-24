// Media client runner (RUNNER-media-client-runner — phase-5).
//
// Browser-only frame extraction from a <video> element + <canvas>. No
// library, no server, no upload. Input is a data URL for any video the
// browser can decode (MP4/WebM/Ogg/MOV…). Output is a PNG or JPEG data URL
// of a single decoded frame.
//
// Tools shipped:
//   1. media.video_screenshot  — capture the exact frame at a timestamp,
//                                 at full source resolution.
//   2. media.video_thumbnail   — capture a frame and downscale to a
//                                 thumbnail width (aspect-preserving).
//
// Heavy transcode tools (trim, convert, compress, GIF) stay server-bound —
// this runner only does single-frame extraction, which the browser does
// natively and cheaply.

import { telemetry } from '@/lib/telemetry';
import type {
  RunFailure, RunOptions, RunResult, RunSuccess, RunnerModule, RunInputs, RunOutputs,
} from './types';

class ValidationError extends Error { constructor(m: string) { super(m); this.name = 'ValidationError'; } }
class NotImplementedError extends Error { constructor(m: string) { super(m); this.name = 'NotImplementedError'; } }

function asString(v: unknown, dflt: string): string { return typeof v === 'string' ? v : dflt; }
function requireString(inputs: RunInputs, key: string): string {
  const v = inputs[key];
  if (typeof v !== 'string' || v.length === 0) throw new ValidationError(`Input '${key}' must be a non-empty string`);
  return v;
}
function asNumber(v: unknown, dflt: number): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return dflt;
}

function requireBrowser(): void {
  if (typeof document === 'undefined' || typeof HTMLCanvasElement === 'undefined') {
    throw new NotImplementedError('Video frame tools require a browser environment.');
  }
}

/** Load a video data URL far enough to seek + read frame data. */
async function loadVideo(src: string): Promise<HTMLVideoElement> {
  requireBrowser();
  return new Promise<HTMLVideoElement>((resolve, reject) => {
    const video = document.createElement('video');
    video.muted = true;
    video.crossOrigin = 'anonymous';
    video.preload = 'auto';
    // HAVE_CURRENT_DATA (2) — first frame is decodable.
    const onReady = () => {
      if (video.readyState >= 2) {
        cleanup();
        resolve(video);
      }
    };
    const onError = () => {
      cleanup();
      reject(new Error('Failed to load video — input may not be a valid data URL or a browser-supported codec'));
    };
    function cleanup() {
      video.removeEventListener('loadeddata', onReady);
      video.removeEventListener('canplay', onReady);
      video.removeEventListener('error', onError);
    }
    video.addEventListener('loadeddata', onReady);
    video.addEventListener('canplay', onReady);
    video.addEventListener('error', onError);
    video.src = src;
  });
}

/** Seek to `time` seconds (clamped) and resolve once the frame is painted. */
async function seekTo(video: HTMLVideoElement, time: number): Promise<void> {
  const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : time;
  const target = Math.max(0, Math.min(time, Math.max(0, duration - 0.001)));
  return new Promise<void>((resolve, reject) => {
    const onSeeked = () => { cleanup(); resolve(); };
    const onError = () => { cleanup(); reject(new Error('Failed to seek to the requested timestamp')); };
    function cleanup() {
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('error', onError);
    }
    video.addEventListener('seeked', onSeeked);
    video.addEventListener('error', onError);
    // A no-op seek (same currentTime) won't fire 'seeked'; nudge if needed.
    if (Math.abs(video.currentTime - target) < 1e-3) {
      cleanup();
      resolve();
      return;
    }
    video.currentTime = target;
  });
}

function makeCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  return { canvas, ctx };
}

function toDataUrl(canvas: HTMLCanvasElement, format: string, quality: number): string {
  const mime = format === 'jpeg' || format === 'jpg' ? 'image/jpeg' : format === 'webp' ? 'image/webp' : 'image/png';
  return canvas.toDataURL(mime, mime === 'image/png' ? undefined : quality);
}

// ──────────────────────────────────────────────────────────────────────
// 1. video_screenshot — frame at a timestamp, full source resolution.
// ──────────────────────────────────────────────────────────────────────
async function videoScreenshot(inputs: RunInputs): Promise<RunOutputs> {
  const src = requireString(inputs, 'video');
  const video = await loadVideo(src);
  const time = Math.max(0, asNumber(inputs.time, 0));
  const format = asString(inputs.format, 'png');
  const quality = Math.max(0.1, Math.min(1, asNumber(inputs.quality, 0.92)));

  await seekTo(video, time);
  const w = video.videoWidth;
  const h = video.videoHeight;
  if (!w || !h) throw new ValidationError('Video has no decodable dimensions');
  const { canvas, ctx } = makeCanvas(w, h);
  ctx.drawImage(video, 0, 0, w, h);
  return {
    data_url: toDataUrl(canvas, format, quality),
    width: w,
    height: h,
    time: video.currentTime,
    duration: Number.isFinite(video.duration) ? video.duration : null,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 2. video_thumbnail — frame downscaled to a thumbnail width.
// ──────────────────────────────────────────────────────────────────────
async function videoThumbnail(inputs: RunInputs): Promise<RunOutputs> {
  const src = requireString(inputs, 'video');
  const video = await loadVideo(src);
  const time = Math.max(0, asNumber(inputs.time, 1));
  const targetW = Math.max(16, Math.min(1920, Math.round(asNumber(inputs.width, 320))));
  // Thumbnails default to JPEG (smaller); honour an explicit override.
  const format = asString(inputs.format, 'jpeg');
  const quality = Math.max(0.1, Math.min(1, asNumber(inputs.quality, 0.8)));

  await seekTo(video, time);
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) throw new ValidationError('Video has no decodable dimensions');
  const w = targetW;
  const h = Math.max(1, Math.round(vh * (targetW / vw)));
  const { canvas, ctx } = makeCanvas(w, h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(video, 0, 0, w, h);
  return {
    data_url: toDataUrl(canvas, format, quality),
    width: w,
    height: h,
    source_width: vw,
    source_height: vh,
    time: video.currentTime,
    duration: Number.isFinite(video.duration) ? video.duration : null,
  };
}

// ──────────────────────────────────────────────────────────────────────
// ffmpeg.wasm helper — lazy-loads the SINGLE-threaded core WASM on first use
// and caches the FFmpeg instance for the session.
//
// We use the single-threaded core (`@ffmpeg/core`, NOT `@ffmpeg/core-mt`) on
// purpose: the multi-threaded core needs SharedArrayBuffer, which needs
// cross-origin isolation (COOP: same-origin + COEP), which breaks Razorpay's
// embedded checkout and Clerk's OAuth popups (see public/_headers). The
// single-threaded core needs no SAB and runs under any COOP/COEP, so payments
// + auth keep working. Trade-off: slower transcodes — acceptable because heavy
// transcode work is server-bound; this runner is a browser-side convenience.
// ──────────────────────────────────────────────────────────────────────

// Use a structural type since the @ffmpeg/ffmpeg type changes between versions.
interface FfmpegInstance {
  loaded: boolean;
  load(opts?: { coreURL?: string; wasmURL?: string; workerURL?: string }): Promise<boolean>;
  writeFile(name: string, data: Uint8Array): Promise<boolean>;
  readFile(name: string): Promise<Uint8Array | string>;
  exec(args: string[]): Promise<number>;
  deleteFile(name: string): Promise<boolean>;
  on(event: 'log' | 'progress', cb: (e: unknown) => void): void;
}

let ffmpegCache: FfmpegInstance | null = null;

// Encode-progress fan-out. ffmpeg.wasm emits a `progress` event (0..1) during
// exec; the shell subscribes so a long single-threaded transcode shows a live
// bar instead of looking frozen. Module-level (not threaded through RunOptions)
// so the RunResult contract stays unchanged.
type FfmpegProgressListener = (ratio: number) => void;
let progressListener: FfmpegProgressListener | null = null;
export function setFfmpegProgressListener(cb: FfmpegProgressListener | null): void {
  progressListener = cb;
}

async function getFfmpeg(): Promise<FfmpegInstance> {
  if (ffmpegCache && ffmpegCache.loaded) return ffmpegCache;
  if (typeof window === 'undefined') {
    throw new NotImplementedError('ffmpeg.wasm requires a browser environment.');
  }
  const mod = await import('@ffmpeg/ffmpeg');
  const utilMod = await import('@ffmpeg/util');
  const FFmpegCtor = (mod as unknown as { FFmpeg: new () => FfmpegInstance }).FFmpeg;
  const ff = new FFmpegCtor();
  // Load the SINGLE-threaded core from the CDN. The @ffmpeg/util `toBlobURL`
  // helper rewrites the cross-origin CDN URLs to same-origin blob: URLs. The
  // single-threaded core has NO worker file (that's multi-thread only), so we
  // omit `workerURL` and never touch SharedArrayBuffer.
  const baseURL = 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm';
  const toBlobURL = (utilMod as unknown as { toBlobURL: (url: string, mime: string) => Promise<string> }).toBlobURL;
  await ff.load({
    coreURL: await toBlobURL(`${baseURL}/ffmpeg-core.js`, 'text/javascript'),
    wasmURL: await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, 'application/wasm'),
  });
  // Registered once on the cached instance; forwards each progress tick to the
  // current subscriber (if any).
  ff.on('progress', (e: unknown) => {
    const ratio = (e as { progress?: number }).progress;
    if (typeof ratio === 'number' && Number.isFinite(ratio) && progressListener) {
      progressListener(Math.max(0, Math.min(1, ratio)));
    }
  });
  ffmpegCache = ff;
  return ff;
}

function dataUrlMimeAndBytes(dataUrl: string): { mime: string; bytes: Uint8Array } {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) throw new ValidationError('Invalid data URL.');
  const header = dataUrl.slice(0, commaIdx);
  const mime = header.match(/^data:([^;]+)/)?.[1] ?? 'application/octet-stream';
  const b64 = dataUrl.slice(commaIdx + 1);
  let bin: string;
  try {
    bin = atob(b64);
  } catch {
    throw new ValidationError('File is not valid base64 — the upload may be corrupt or truncated.');
  }
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { mime, bytes };
}

function bytesToDataUrl(bytes: Uint8Array, mime: string): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
  return `data:${mime};base64,${btoa(bin)}`;
}

function inferExtension(mime: string, fallback: string): string {
  const m: Record<string, string> = {
    'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov',
    'video/x-matroska': 'mkv', 'video/x-msvideo': 'avi',
    'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/ogg': 'ogg',
    'audio/flac': 'flac', 'audio/mp4': 'm4a', 'audio/aac': 'aac',
    'image/gif': 'gif',
  };
  return m[mime] ?? fallback;
}

const MIME_BY_EXT: Record<string, string> = {
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mkv: 'video/x-matroska', avi: 'video/x-msvideo',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', flac: 'audio/flac', m4a: 'audio/mp4', aac: 'audio/aac',
  gif: 'image/gif',
};

async function runFfmpeg(
  inputBytes: Uint8Array,
  inputExt: string,
  outputExt: string,
  args: (input: string, output: string) => string[],
): Promise<{ data_url: string; byte_size: number; original_size: number; output_ext: string }> {
  // Single-threaded ffmpeg.wasm runs entirely in main-thread WASM linear memory;
  // an unbounded upload OOM-crashes or freezes the tab. Reject oversize input
  // up-front with a clear message (covers every ffmpeg-backed media tool).
  const MAX_FFMPEG_BYTES = 250 * 1024 * 1024;
  if (inputBytes.length > MAX_FFMPEG_BYTES) {
    throw new ValidationError(
      `File is too large (${Math.round(inputBytes.length / (1024 * 1024))} MB). The in-browser converter supports files up to 250 MB.`,
    );
  }
  const ff = await getFfmpeg();
  const input = `in.${inputExt}`;
  const output = `out.${outputExt}`;
  await ff.writeFile(input, inputBytes);
  try {
    const code = await ff.exec(args(input, output));
    if (code !== 0) throw new ValidationError(`ffmpeg exited with code ${code}.`);
    const outData = await ff.readFile(output);
    const outBytes = outData instanceof Uint8Array ? outData : new TextEncoder().encode(String(outData));
    const mime = MIME_BY_EXT[outputExt] ?? 'application/octet-stream';
    return {
      data_url: bytesToDataUrl(outBytes, mime),
      byte_size: outBytes.length,
      original_size: inputBytes.length,
      output_ext: outputExt,
    };
  } finally {
    try { await ff.deleteFile(input); } catch { /* ignore */ }
    try { await ff.deleteFile(output); } catch { /* ignore */ }
  }
}

// ──────────────────────────────────────────────────────────────────────
// Client-side ffmpeg-backed handlers.
// ──────────────────────────────────────────────────────────────────────

async function videoMute(inputs: RunInputs): Promise<RunOutputs> {
  const video = requireString(inputs, 'video');
  const { mime, bytes } = dataUrlMimeAndBytes(video);
  const ext = inferExtension(mime, 'mp4');
  // -c:v copy keeps the video stream as-is; -an strips audio.
  return runFfmpeg(bytes, ext, ext, (i, o) => ['-i', i, '-c:v', 'copy', '-an', o]);
}

async function videoTrim(inputs: RunInputs): Promise<RunOutputs> {
  const video = requireString(inputs, 'video');
  const start = asNumber(inputs.start, 0);
  const end = asNumber(inputs.end, 10);
  if (end <= start) throw new ValidationError(`'end' must be greater than 'start'.`);
  const { mime, bytes } = dataUrlMimeAndBytes(video);
  const ext = inferExtension(mime, 'mp4');
  return runFfmpeg(bytes, ext, ext, (i, o) => ['-ss', String(start), '-to', String(end), '-i', i, '-c', 'copy', o]);
}

async function videoResize(inputs: RunInputs): Promise<RunOutputs> {
  const video = requireString(inputs, 'video');
  // Clamp to a sane 8K ceiling — an unbounded target (e.g. 20000×20000) is a
  // guaranteed ffmpeg.wasm out-of-memory crash of the tab.
  const width = Math.min(7680, Math.max(2, Math.round(asNumber(inputs.width, 1280))));
  const height = Math.min(7680, Math.max(2, Math.round(asNumber(inputs.height, 720))));
  // ffmpeg requires even dimensions for many codecs (yuv420p). Round to even.
  const w = width % 2 === 0 ? width : width + 1;
  const h = height % 2 === 0 ? height : height + 1;
  const { mime, bytes } = dataUrlMimeAndBytes(video);
  const ext = inferExtension(mime, 'mp4');
  return runFfmpeg(bytes, ext, ext, (i, o) => ['-i', i, '-vf', `scale=${w}:${h}`, '-c:a', 'copy', o]);
}

const X264_PRESETS = new Set([
  'ultrafast', 'superfast', 'veryfast', 'faster', 'fast', 'medium', 'slow', 'slower', 'veryslow',
]);

async function videoCompress(inputs: RunInputs): Promise<RunOutputs> {
  const video = requireString(inputs, 'video');
  const crf = Math.max(18, Math.min(40, Math.round(asNumber(inputs.crf, 28))));
  // Preset is the single biggest client-side speed lever. Default to `veryfast`
  // (was `fast`): on single-threaded wasm that's a meaningful speedup for a
  // small size increase at the same CRF. Let callers override toward
  // ultrafast (speed) or slower (smaller files).
  const presetRaw = asString(inputs.preset, 'veryfast').toLowerCase();
  const preset = X264_PRESETS.has(presetRaw) ? presetRaw : 'veryfast';
  // Optional downscale cap — huge win for 4K / phone footage. 0 = keep source.
  // scale=-2 keeps aspect + even width; min(ih,H) never upscales. The comma in
  // min() must be \,-escaped so ffmpeg's filtergraph parser doesn't read it as
  // a filter separator.
  const maxHeight = Math.max(0, Math.round(asNumber(inputs.max_height, 0)));
  const vf = maxHeight > 0 ? ['-vf', `scale=-2:min(ih\\,${maxHeight})`] : [];
  const { mime, bytes } = dataUrlMimeAndBytes(video);
  const ext = inferExtension(mime, 'mp4');
  // libx264 with CRF — higher CRF = smaller file, lower quality.
  return runFfmpeg(bytes, ext, 'mp4', (i, o) => ['-i', i, ...vf, '-c:v', 'libx264', '-crf', String(crf), '-preset', preset, '-c:a', 'aac', '-b:a', '128k', o]);
}

async function videoConvert(inputs: RunInputs): Promise<RunOutputs> {
  const video = requireString(inputs, 'video');
  const format = asString(inputs.format, 'mp4').toLowerCase();
  if (!['mp4', 'webm', 'mov', 'mkv', 'avi'].includes(format)) {
    throw new ValidationError(`Unsupported target format '${format}'.`);
  }
  const { mime, bytes } = dataUrlMimeAndBytes(video);
  const ext = inferExtension(mime, 'mp4');
  return runFfmpeg(bytes, ext, format, (i, o) => ['-i', i, o]);
}

async function videoExtractAudio(inputs: RunInputs): Promise<RunOutputs> {
  const video = requireString(inputs, 'video');
  const format = asString(inputs.format, 'mp3').toLowerCase();
  const { mime, bytes } = dataUrlMimeAndBytes(video);
  const ext = inferExtension(mime, 'mp4');
  // -vn strips video; encode audio to requested format.
  const codecArgs = format === 'mp3' ? ['-c:a', 'libmp3lame', '-b:a', '192k']
    : format === 'wav' ? ['-c:a', 'pcm_s16le']
    : format === 'ogg' ? ['-c:a', 'libvorbis']
    : format === 'flac' ? ['-c:a', 'flac']
    : ['-c:a', 'aac', '-b:a', '192k'];
  return runFfmpeg(bytes, ext, format, (i, o) => ['-i', i, '-vn', ...codecArgs, o]);
}

async function videoToGif(inputs: RunInputs): Promise<RunOutputs> {
  const video = requireString(inputs, 'video');
  const fps = Math.max(1, Math.min(30, Math.round(asNumber(inputs.fps, 10))));
  const width = Math.max(64, Math.min(1024, Math.round(asNumber(inputs.width, 480))));
  const { mime, bytes } = dataUrlMimeAndBytes(video);
  const ext = inferExtension(mime, 'mp4');
  // Two-pass palette → GIF would yield smaller files; we do a single-pass
  // for simpler code. Quality is still decent.
  return runFfmpeg(bytes, ext, 'gif', (i, o) => ['-i', i, '-vf', `fps=${fps},scale=${width}:-1:flags=lanczos`, o]);
}

async function audioTrim(inputs: RunInputs): Promise<RunOutputs> {
  const audio = requireString(inputs, 'audio');
  const start = asNumber(inputs.start, 0);
  const end = asNumber(inputs.end, 10);
  if (end <= start) throw new ValidationError(`'end' must be greater than 'start'.`);
  const { mime, bytes } = dataUrlMimeAndBytes(audio);
  const ext = inferExtension(mime, 'mp3');
  return runFfmpeg(bytes, ext, ext, (i, o) => ['-ss', String(start), '-to', String(end), '-i', i, '-c', 'copy', o]);
}

async function audioConvert(inputs: RunInputs): Promise<RunOutputs> {
  const audio = requireString(inputs, 'audio');
  const format = asString(inputs.format, 'mp3').toLowerCase();
  if (!['mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac'].includes(format)) {
    throw new ValidationError(`Unsupported audio format '${format}'.`);
  }
  const { mime, bytes } = dataUrlMimeAndBytes(audio);
  const ext = inferExtension(mime, 'mp3');
  const codecArgs = format === 'mp3' ? ['-c:a', 'libmp3lame', '-b:a', '192k']
    : format === 'wav' ? ['-c:a', 'pcm_s16le']
    : format === 'ogg' ? ['-c:a', 'libvorbis']
    : format === 'flac' ? ['-c:a', 'flac']
    : ['-c:a', 'aac', '-b:a', '192k'];
  return runFfmpeg(bytes, ext, format === 'aac' ? 'm4a' : format, (i, o) => ['-i', i, ...codecArgs, o]);
}

async function gifToVideo(inputs: RunInputs): Promise<RunOutputs> {
  const gif = requireString(inputs, 'gif');
  const format = asString(inputs.format, 'mp4').toLowerCase();
  if (!['mp4', 'webm'].includes(format)) {
    throw new ValidationError(`'format' must be 'mp4' or 'webm'.`);
  }
  const { bytes } = dataUrlMimeAndBytes(gif);
  return runFfmpeg(bytes, 'gif', format, (i, o) =>
    format === 'mp4'
      ? ['-i', i, '-movflags', 'faststart', '-pix_fmt', 'yuv420p', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', o]
      : ['-i', i, '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', o]
  );
}

// ──────────────────────────────────────────────────────────────────────
// Dispatch.
// ──────────────────────────────────────────────────────────────────────

type ToolHandler = (inputs: RunInputs) => Promise<RunOutputs>;

const HANDLERS: Record<string, ToolHandler> = {
  'media.video_screenshot': videoScreenshot,
  'media.video_thumbnail': videoThumbnail,
  'media.video_mute': videoMute,
  'media.video_trim': videoTrim,
  'media.video_resize': videoResize,
  'media.video_compress': videoCompress,
  'media.video_convert': videoConvert,
  'media.video_extract_audio': videoExtractAudio,
  'media.video_to_gif': videoToGif,
  'media.audio_trim': audioTrim,
  'media.audio_convert': audioConvert,
  'media.gif_to_video': gifToVideo,
};

export const MEDIA_CLIENT_RUNNER_TOOL_IDS: readonly string[] = Object.freeze(Object.keys(HANDLERS));

function utf8ByteLength(value: unknown): number {
  try { return new TextEncoder().encode(typeof value === 'string' ? value : JSON.stringify(value ?? null)).length; }
  catch { return 0; }
}
function makeRunId(): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  if (g.crypto?.randomUUID) return g.crypto.randomUUID();
  return `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

const RUNNER_KEY = 'media-client-runner';

export async function run(opts: RunOptions): Promise<RunResult> {
  const start = performance.now();
  const runId = opts.runId ?? makeRunId();
  const toolId = opts.toolId;
  const toolSlug = opts.toolSlug ?? '';
  const userId = opts.userId ?? null;
  const isAnonymous = opts.isAnonymous ?? userId === null;
  const inputByteSize = utf8ByteLength(opts.inputs);

  telemetry.toolRunStarted({ runId, toolId, toolSlug, userId, isAnonymous, inputByteSize, runnerKey: RUNNER_KEY });

  const handler = HANDLERS[toolId];
  if (!handler) {
    const result: RunFailure = {
      ok: false, errorCode: 'UNKNOWN_TOOL',
      errorMessage: `media-client-runner does not handle tool '${toolId}'`,
      durationMs: performance.now() - start,
    };
    telemetry.toolRunFailed({ runId, toolId, toolSlug, userId, isAnonymous, durationMs: result.durationMs, errorCode: result.errorCode, errorMessage: result.errorMessage });
    return result;
  }
  try {
    const outputs = await handler(opts.inputs);
    const durationMs = performance.now() - start;
    const outputByteSize = utf8ByteLength(outputs);
    const result: RunSuccess = { ok: true, outputs, durationMs, outputByteSize };
    telemetry.toolRunCompleted({ runId, toolId, toolSlug, userId, isAnonymous, durationMs, outputByteSize, outputStorageStrategy: 'inline' });
    return result;
  } catch (err) {
    const durationMs = performance.now() - start;
    const errorCode = err instanceof ValidationError ? 'VALIDATION_FAILED'
      : err instanceof NotImplementedError ? 'NOT_IMPLEMENTED' : 'HANDLER_THREW';
    const errorMessage = err instanceof Error ? `${err.name}: ${err.message}` : 'Unknown handler error';
    const result: RunFailure = { ok: false, errorCode, errorMessage, durationMs };
    telemetry.toolRunFailed({ runId, toolId, toolSlug, userId, isAnonymous, durationMs, errorCode, errorMessage });
    return result;
  }
}

export const mediaClientRunner: RunnerModule = {
  key: RUNNER_KEY,
  categories: Object.freeze(['media']),
  run,
};

export default mediaClientRunner;
