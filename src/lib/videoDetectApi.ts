// Async AI Video Detection API client (fyxel-backend `/api/detect/*`).
//
// Talks to the Hono Worker over VITE_API_BASE_URL (NOT the node media platform
// in mediaApi.ts — that's the legacy `video_detect` job path). Two ingest modes
// feed one async job pipeline:
//
//   MODE A — YouTube URL:
//     POST /api/detect/youtube { url }
//       → 202 { success, job_id, status:'queued' }
//
//   MODE B — direct upload (presigned, browser→R2, never through the Worker):
//     1. POST /api/detect/video/upload-url { filename, content_type, size }
//          → 200 { success, job_id, upload:{ method,url,key,headers,maxSize,expiresAt } }
//     2. PUT the raw File to upload.url with Content-Type = content_type
//          (XHR so we can surface upload progress; NO Authorization to R2)
//     3. POST /api/detect/video/upload-complete { job_id, r2_key, content_type, size }
//          → 202 { success, job_id, status:'queued' }
//
//   SHARED — poll:
//     GET /api/detect/video/:jobId
//       → { success, data:{ job_id, source, status, ai_probability?, anomalies?, error?, error_code? } }
//
// Auth + base URL are inherited from `backendFetch` (attaches the Clerk bearer
// when signed in, prepends VITE_API_BASE_URL). Error codes are extracted
// defensively from BOTH backend envelope shapes documented in CLAUDE.md
// (`error: '<CODE>'` string OR `error: { code, message }` object) so the UI can
// branch on the canonical code and render `t('errors.<CODE>')`.

import { backendFetch } from '@/lib/runners/backend-fetch';

// ── Public types ─────────────────────────────────────────────────────────────

export type VideoJobSource = 'youtube' | 'upload';

/** Terminal + in-flight statuses the poll endpoint can report. */
export type VideoJobStatus =
  | 'awaiting_upload'
  /** A pasted URL waiting for the residential home-worker to download it. */
  | 'awaiting_download'
  | 'queued'
  | 'processing'
  | 'done'
  | 'error';

/** One flagged moment on the clip timeline. `t` is seconds; `score` is the
 *  AI-likelihood for that moment (defensively normalized to [0,1] by the UI). */
export interface VideoAnomaly {
  t: number;
  score: number;
}

/** One analysis tier's contribution (provenance / onnx_clip / vision_llm). */
export interface VideoDetectTier {
  engine: string;
  status: 'ran' | 'skipped' | 'unavailable';
  p_ai: number | null;
  note: string;
}

/** Rich diagnostics block from the processor (pipeline v2+). All fields are
 *  read defensively — older jobs simply have no `detail`. */
export interface VideoDetectDetail {
  verdict?: 'likely-ai' | 'uncertain' | 'likely-real';
  frames: { t: number; score: number; llm: boolean }[];
  segments: { start_s: number; end_s: number; mean_score: number; frame_count: number }[];
  trimmed_mean?: number;
  p80?: number;
  tiers: VideoDetectTier[];
  llm: {
    frames_used: number;
    mean: number | null;
    evidence: string[];
    cost_usd?: number;
    budget_stopped?: boolean;
  };
  provenance: { c2pa_manifest: boolean; generator: string | null };
}

/** Shape of `data` on the poll response. */
export interface VideoJobView {
  job_id: string;
  source: VideoJobSource;
  status: VideoJobStatus;
  ai_probability?: number;
  anomalies?: VideoAnomaly[];
  /**
   * Frames the processor's ONNX model ACTUALLY scored. 0 ⇒ the calibrated
   * model artifact was absent — ai_probability is a weak provenance-only
   * signal and the UI renders a reduced-confidence state. Absent on jobs from
   * older backend deploys (unknown → no claim either way).
   */
  onnx_scored?: number;
  /** Total frames aggregated into ai_probability. */
  frames_analyzed?: number;
  /** Rich diagnostics (frame series, segments, tiers, evidence) — pipeline v2+. */
  detail?: VideoDetectDetail;
  error?: string;
  error_code?: string;
}

/** Presigned single-PUT descriptor returned by upload-url. */
export interface VideoUploadDescriptor {
  method: 'PUT';
  url: string;
  key: string;
  headers: Record<string, string>;
  maxSize: number;
  expiresAt: string;
}

export interface UploadUrlResponse {
  job_id: string;
  upload: VideoUploadDescriptor;
}

export interface QueuedResponse {
  job_id: string;
  status: 'queued';
}

/** Error carrying the canonical backend code + HTTP status so the UI can map to
 *  `t('errors.<CODE>')` and special-case the YouTube→upload fallback. */
export class VideoDetectError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, status: number, message?: string) {
    super(message ?? code);
    this.name = 'VideoDetectError';
    this.code = code;
    this.status = status;
  }
}

// ── Envelope parsing ─────────────────────────────────────────────────────────

interface Envelope {
  success?: boolean;
  data?: unknown;
  error?: unknown;
  message?: string;
}

/** Pull the canonical error code out of either envelope shape, falling back to
 *  a status-derived code so an untranslated failure still names *what* broke. */
function extractError(status: number, body: Envelope | undefined): VideoDetectError {
  const raw: unknown = body?.error;
  let code: string | undefined;
  let message: string | undefined = typeof body?.message === 'string' ? body.message : undefined;

  if (typeof raw === 'string') {
    code = raw;
  } else if (raw && typeof raw === 'object') {
    const e = raw as { code?: unknown; message?: unknown };
    if (typeof e.code === 'string') code = e.code;
    if (typeof e.message === 'string') message = e.message;
  }

  if (!code) {
    // Last-resort mapping from HTTP status → canonical code.
    code =
      status === 401
        ? 'UNAUTHORIZED'
        : status === 403
          ? 'FORBIDDEN'
          : status === 404
            ? 'NOT_FOUND'
            : status === 413
              ? 'PAYLOAD_TOO_LARGE'
              : status === 429
                ? 'RATE_LIMIT_EXCEEDED'
                : status >= 500
                  ? 'INTERNAL_ERROR'
                  : 'UNKNOWN';
  }
  return new VideoDetectError(code, status, message);
}

/** Fetch a backend `/api/...` route, parse the `{ success, data|... }` envelope,
 *  and either return the parsed body or throw a typed VideoDetectError. */
async function requestJson(
  path: string,
  init: { method: string; jsonBody?: unknown; signal?: AbortSignal },
): Promise<Envelope> {
  let res: Response;
  try {
    res = await backendFetch(path, init);
  } catch (e) {
    // Network / abort — backendFetch throws the raw fetch error.
    if (e instanceof DOMException && e.name === 'AbortError') {
      throw new VideoDetectError('ABORTED', 0, 'Request aborted');
    }
    throw new VideoDetectError('NETWORK_ERROR', 0, e instanceof Error ? e.message : 'Network error');
  }

  let body: Envelope | undefined;
  const ct = res.headers.get('content-type') ?? '';
  if (ct.includes('application/json')) {
    try {
      body = (await res.json()) as Envelope;
    } catch {
      body = undefined;
    }
  }

  if (!res.ok || body?.success === false) {
    throw extractError(res.status, body);
  }
  return body ?? {};
}

// ── MODE A — YouTube ─────────────────────────────────────────────────────────

export async function submitYoutube(url: string, signal?: AbortSignal): Promise<QueuedResponse> {
  const body = await requestJson('/api/detect/youtube', {
    method: 'POST',
    jsonBody: { url },
    signal,
  });
  const jobId = getField(body, 'job_id');
  if (!jobId) throw new VideoDetectError('INVALID_RESPONSE', 202, 'Missing job_id in response');
  return { job_id: String(jobId), status: 'queued' };
}

// ── MODE B — presigned upload ────────────────────────────────────────────────

export async function requestUploadUrl(
  input: { filename: string; content_type: string; size: number },
  signal?: AbortSignal,
): Promise<UploadUrlResponse> {
  const body = await requestJson('/api/detect/video/upload-url', {
    method: 'POST',
    jsonBody: input,
    signal,
  });
  const jobId = getField(body, 'job_id');
  const upload = getField(body, 'upload') as VideoUploadDescriptor | undefined;
  if (!jobId || !upload || typeof upload.url !== 'string' || typeof upload.key !== 'string') {
    throw new VideoDetectError('INVALID_RESPONSE', 200, 'Malformed upload-url response');
  }
  return { job_id: String(jobId), upload };
}

/**
 * PUT the raw bytes straight to R2 using the presigned URL, surfacing upload
 * progress via XHR. Echoes the signed Content-Type header exactly (R2 signs it)
 * and sends NO Authorization/credentials — the URL itself is the credential.
 */
export function putToR2WithProgress(
  file: File,
  upload: VideoUploadDescriptor,
  onProgress?: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(upload.method, upload.url, true);

    // Echo the signed Content-Type (falls back to the descriptor's content type).
    const headers = upload.headers ?? {};
    for (const [k, v] of Object.entries(headers)) {
      try {
        xhr.setRequestHeader(k, v);
      } catch {
        // Some headers (e.g. forbidden ones) can't be set from JS — ignore; the
        // signed URL only needs Content-Type, which is allowed.
      }
    }

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && onProgress) onProgress(ev.loaded / ev.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(1);
        resolve();
      } else {
        reject(new VideoDetectError('UPLOAD_FAILED', xhr.status, `R2 PUT failed (${xhr.status})`));
      }
    };
    xhr.onerror = () => reject(new VideoDetectError('UPLOAD_FAILED', 0, 'Network error during upload'));
    xhr.onabort = () => reject(new VideoDetectError('ABORTED', 0, 'Upload aborted'));

    if (signal) {
      if (signal.aborted) {
        xhr.abort();
        return;
      }
      signal.addEventListener('abort', () => xhr.abort(), { once: true });
    }

    xhr.send(file);
  });
}

export async function completeUpload(
  input: {
    job_id: string;
    r2_key: string;
    content_type: string;
    size: number;
    /** false ⇒ processor skips the audio-track tier (visual-only analysis). */
    analyze_audio?: boolean;
  },
  signal?: AbortSignal,
): Promise<QueuedResponse> {
  const body = await requestJson('/api/detect/video/upload-complete', {
    method: 'POST',
    jsonBody: input,
    signal,
  });
  return { job_id: String(getField(body, 'job_id') ?? input.job_id), status: 'queued' };
}

// ── SHARED — poll ─────────────────────────────────────────────────────────────

// ── YouTube thumbnail quick-check ─────────────────────────────────────────────

/** Result of the proxy-free thumbnail check: an ImageDetectorResult-shaped
 *  payload plus the CDN thumbnail URL. Fields are read defensively by the UI. */
export interface ThumbnailCheckResult {
  verdict: 'likely-ai' | 'uncertain' | 'likely-real';
  pAi: number;
  confidence?: number;
  caveat?: string;
  tierBreakdown?: { engine: string; status: string; pAi: number | null; notes?: string[] }[];
  thumbnailUrl: string;
}

/**
 * Run the instant, no-download thumbnail check for a YouTube URL. The backend
 * fetches the thumbnail from the public CDN server-side and scores it with the
 * image detector. Throws a typed VideoDetectError on failure.
 */
export async function checkYoutubeThumbnail(url: string, signal?: AbortSignal): Promise<ThumbnailCheckResult> {
  const body = await requestJson('/api/detect/youtube/thumbnail', { method: 'POST', jsonBody: { url }, signal });
  const data = (body.data ?? body) as Record<string, unknown>;
  const verdict =
    data.verdict === 'likely-ai' || data.verdict === 'likely-real' ? data.verdict : 'uncertain';
  if (typeof data.pAi !== 'number' || typeof data.thumbnailUrl !== 'string') {
    throw new VideoDetectError('INVALID_RESPONSE', 200, 'Malformed thumbnail-check response');
  }
  return {
    verdict,
    pAi: data.pAi,
    confidence: typeof data.confidence === 'number' ? data.confidence : undefined,
    caveat: typeof data.caveat === 'string' ? data.caveat : undefined,
    tierBreakdown: Array.isArray(data.tierBreakdown)
      ? (data.tierBreakdown as ThumbnailCheckResult['tierBreakdown'])
      : undefined,
    thumbnailUrl: data.thumbnailUrl,
  };
}

export async function getVideoJob(jobId: string, signal?: AbortSignal): Promise<VideoJobView> {
  const body = await requestJson(`/api/detect/video/${encodeURIComponent(jobId)}`, {
    method: 'GET',
    signal,
  });
  const data = (body.data ?? body) as Record<string, unknown>;
  return {
    job_id: String(data.job_id ?? jobId),
    source: (data.source === 'youtube' ? 'youtube' : 'upload') as VideoJobSource,
    status: coerceStatus(data.status),
    ai_probability: typeof data.ai_probability === 'number' ? data.ai_probability : undefined,
    anomalies: Array.isArray(data.anomalies) ? coerceAnomalies(data.anomalies) : undefined,
    onnx_scored: typeof data.onnx_scored === 'number' ? data.onnx_scored : undefined,
    frames_analyzed: typeof data.frames_analyzed === 'number' ? data.frames_analyzed : undefined,
    detail: coerceDetail(data.detail),
    error: typeof data.error === 'string' ? data.error : undefined,
    error_code: typeof data.error_code === 'string' ? data.error_code : undefined,
  };
}

// ── helpers ──────────────────────────────────────────────────────────────────

function getField(body: Envelope, key: string): unknown {
  const flat = body as Record<string, unknown>;
  if (flat[key] !== undefined) return flat[key];
  const data = body.data as Record<string, unknown> | undefined;
  return data?.[key];
}

const KNOWN_STATUSES: VideoJobStatus[] = [
  'awaiting_upload',
  'awaiting_download',
  'queued',
  'processing',
  'done',
  'error',
];

function coerceStatus(v: unknown): VideoJobStatus {
  return typeof v === 'string' && (KNOWN_STATUSES as string[]).includes(v)
    ? (v as VideoJobStatus)
    : 'processing';
}

function coerceAnomalies(arr: unknown[]): VideoAnomaly[] {
  const out: VideoAnomaly[] = [];
  for (const a of arr) {
    if (a && typeof a === 'object') {
      const o = a as { t?: unknown; score?: unknown };
      if (typeof o.t === 'number' && typeof o.score === 'number') {
        out.push({ t: o.t, score: o.score });
      }
    }
  }
  return out;
}

const DETAIL_VERDICTS = ['likely-ai', 'uncertain', 'likely-real'] as const;
const TIER_STATUSES = ['ran', 'skipped', 'unavailable'] as const;

/** Defensive parse of the processor's `detail` block — malformed → undefined. */
function coerceDetail(v: unknown): VideoDetectDetail | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const d = v as Record<string, unknown>;

  const frames = Array.isArray(d.frames)
    ? d.frames.flatMap((f) => {
        const o = f as { t?: unknown; score?: unknown; llm?: unknown };
        return typeof o?.t === 'number' && typeof o?.score === 'number'
          ? [{ t: o.t, score: o.score, llm: o.llm === true }]
          : [];
      })
    : [];

  const segments = Array.isArray(d.segments)
    ? d.segments.flatMap((s) => {
        const o = s as { start_s?: unknown; end_s?: unknown; mean_score?: unknown; frame_count?: unknown };
        return typeof o?.start_s === 'number' && typeof o?.end_s === 'number' && typeof o?.mean_score === 'number'
          ? [{
              start_s: o.start_s,
              end_s: o.end_s,
              mean_score: o.mean_score,
              frame_count: typeof o.frame_count === 'number' ? o.frame_count : 0,
            }]
          : [];
      })
    : [];

  const tiers = Array.isArray(d.tiers)
    ? d.tiers.flatMap((t) => {
        const o = t as { engine?: unknown; status?: unknown; p_ai?: unknown; note?: unknown };
        return typeof o?.engine === 'string' && (TIER_STATUSES as readonly string[]).includes(String(o?.status))
          ? [{
              engine: o.engine,
              status: o.status as VideoDetectTier['status'],
              p_ai: typeof o.p_ai === 'number' ? o.p_ai : null,
              note: typeof o.note === 'string' ? o.note : '',
            }]
          : [];
      })
    : [];

  const llmRaw = (d.llm ?? {}) as Record<string, unknown>;
  const provRaw = (d.provenance ?? {}) as Record<string, unknown>;

  return {
    verdict: (DETAIL_VERDICTS as readonly string[]).includes(String(d.verdict))
      ? (d.verdict as VideoDetectDetail['verdict'])
      : undefined,
    frames,
    segments,
    trimmed_mean: typeof d.trimmed_mean === 'number' ? d.trimmed_mean : undefined,
    p80: typeof d.p80 === 'number' ? d.p80 : undefined,
    tiers,
    llm: {
      frames_used: typeof llmRaw.frames_used === 'number' ? llmRaw.frames_used : 0,
      mean: typeof llmRaw.mean === 'number' ? llmRaw.mean : null,
      evidence: Array.isArray(llmRaw.evidence)
        ? llmRaw.evidence.filter((e): e is string => typeof e === 'string').slice(0, 16)
        : [],
      cost_usd: typeof llmRaw.cost_usd === 'number' ? llmRaw.cost_usd : undefined,
      budget_stopped: llmRaw.budget_stopped === true,
    },
    provenance: {
      c2pa_manifest: provRaw.c2pa_manifest === true,
      generator: typeof provRaw.generator === 'string' ? provRaw.generator : null,
    },
  };
}
