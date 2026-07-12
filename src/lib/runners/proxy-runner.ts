// proxy-runner — generic FE → backend proxy for tools that fundamentally
// can't run in the browser (cross-origin HTTP fetch, raw TCP sockets,
// headless rendering, server-side libraries).
//
// Same shape as ai-runner.ts: every tool POSTs to `/api/tools/{tool_id}/run`
// with a JSON body of `{ inputs }`, and the backend returns
//   { success: true,  outputs: {...} }
//   { success: false, error: '<CODE>', message?: string }
//
// When the backend isn't deployed yet (404 / non-JSON response / explicit
// NOT_IMPLEMENTED code), the runner throws NotImplementedError so the FE
// renders a clear "Backend service required" UI instead of a generic 5xx.
//
// 2026-07-11 (Task E): removed `networking.security_headers_analyzer` and
// `networking.http_request_inspector` — their pages call
// `/api/tools/url/*` directly (live), so these PROXY_TOOLS entries were
// dead code (never dispatched to by any page).

import { telemetry } from '@/lib/telemetry';
import { backendFetch } from './backend-fetch';
import type {
  RunFailure, RunOptions, RunResult, RunSuccess, RunnerModule, RunInputs, RunOutputs,
} from './types';

class ValidationError extends Error { constructor(m: string) { super(m); this.name = 'ValidationError'; } }
class NotImplementedError extends Error { constructor(m: string) { super(m); this.name = 'NotImplementedError'; } }
/**
 * Carries a real backend error code through to `run()`'s `errorCode` instead
 * of collapsing into `VALIDATION_FAILED`/`HANDLER_THREW`. Used for backend
 * codes the FE should be able to distinguish (e.g. `UPSTREAM_UNAVAILABLE`,
 * `TRANSCRIPT_UNAVAILABLE` — see `PRESERVED_BACKEND_CODES` below). The raw
 * `message` still flows through unchanged (renders as the shell's
 * AlertDescription).
 */
class BackendCodedError extends Error {
  readonly code: string;
  constructor(code: string, m: string) { super(m); this.name = 'BackendCodedError'; this.code = code; }
}
/** Backend `error` codes that should surface verbatim as `errorCode` rather
 *  than collapsing into `VALIDATION_FAILED`. Extend as new distinguishable
 *  backend codes ship (media-social finding, 2026-07-11). */
const PRESERVED_BACKEND_CODES = new Set(['UPSTREAM_UNAVAILABLE', 'TRANSCRIPT_UNAVAILABLE']);

// ──────────────────────────────────────────────────────────────────────
// Tool registry — every entry must have a matching backend route.
// ──────────────────────────────────────────────────────────────────────

export interface ProxyToolSpec {
  /** Inventory id, e.g. `seo.http_header_viewer`. */
  id: string;
  /**
   * Backend route fragment. Composes to `/api/tools/{path}/run`.
   * Defaults to the tool id with dots → slashes.
   */
  path?: string;
  /** Required input keys (validated client-side before round-trip). */
  requiredInputs: string[];
}

export const PROXY_TOOLS: ProxyToolSpec[] = [
  // SEO — URL-fetch (CORS-blocked for browsers)
  { id: 'seo.http_header_viewer', requiredInputs: ['url'] },
  { id: 'seo.page_size_checker', requiredInputs: ['url'] },
  { id: 'seo.redirect_checker', requiredInputs: ['url'] },
  { id: 'seo.backlink_checker', requiredInputs: ['url'] },
  { id: 'seo.keyword_research', requiredInputs: ['seed'] },
  { id: 'seo.lighthouse_lite', requiredInputs: ['url'] },
  { id: 'seo.serp_rank', requiredInputs: ['url', 'keyword'] },
  // seo.website_analyzer migrated to seo-runner (client-side, paste HTML)

  // Networking — real network probes (server-only)
  { id: 'networking.port_checker', requiredInputs: ['host', 'port'] },
  { id: 'networking.http2_checker', requiredInputs: ['url'] },
  { id: 'networking.traceroute_simulator', requiredInputs: ['host'] },

  // PDF heavy — qpdf / pandoc / headless Chrome
  { id: 'pdf.password_add', requiredInputs: ['pdf', 'password'] },
  { id: 'pdf.password_remove', requiredInputs: ['pdf', 'password'] },
  { id: 'pdf.to_docx', requiredInputs: ['pdf'] },
  { id: 'pdf.url_to_pdf', requiredInputs: ['url'] },

  // Media — Whisper transcription stays server-bound; ffmpeg ops moved to
  // media-client-runner (ffmpeg.wasm). video_subtitles + animated_convert
  // also stay server-bound (Whisper-driven subtitles, multi-step animation
  // pipeline).
  { id: 'media.transcribe', requiredInputs: ['audio'] },
  { id: 'media.podcast_transcribe', requiredInputs: ['audio'] },
  { id: 'media.youtube_transcript', requiredInputs: ['url'] },
  { id: 'media.video_subtitles', requiredInputs: ['video'] },
  { id: 'media.animated_convert', requiredInputs: ['file', 'format'] },

  // File conversion ebook / office — pandoc / Calibre / LibreOffice
  { id: 'file_conversion.azw3_to_pdf', requiredInputs: ['file'] },
  { id: 'file_conversion.epub_to_pdf', requiredInputs: ['file'] },
  { id: 'file_conversion.mobi_to_pdf', requiredInputs: ['file'] },
  { id: 'file_conversion.pptx_to_pdf', requiredInputs: ['file'] },
  { id: 'file_conversion.odt_to_docx', requiredInputs: ['file'] },
  { id: 'file_conversion.rtf_to_docx', requiredInputs: ['file'] },

  // Image ML — heavy server-side models
  { id: 'image.image_bg_remover', requiredInputs: ['image'] },
  { id: 'image.image_blur_faces', requiredInputs: ['image'] },
  { id: 'image.image_object_remover', requiredInputs: ['image', 'mask'] },
  { id: 'image.image_upscaler', requiredInputs: ['image'] },
  { id: 'image.image_watermark_remove', requiredInputs: ['image'] },
  { id: 'image.ai_screenshot_to_code', requiredInputs: ['image'] },

  // India / social — database / scrape
  { id: 'india.hsn_code_search', requiredInputs: ['query'] },
  { id: 'social_media.reddit_video_downloader', requiredInputs: ['url'] },
  { id: 'social_media.handle_availability_checker', requiredInputs: ['handle'] },
  { id: 'india.inr_currency_converter', requiredInputs: ['amount', 'from', 'to'] },
];

const PROXY_INDEX: Record<string, ProxyToolSpec> = Object.freeze(
  Object.fromEntries(PROXY_TOOLS.map((t) => [t.id, t])),
);

// ──────────────────────────────────────────────────────────────────────
// Backend proxy — POSTs to /api/tools/{toolId}/run.
// ──────────────────────────────────────────────────────────────────────

interface BackendSuccessBody { success: true; outputs: Record<string, unknown>; }
interface BackendFailureBody { success: false; error: string; message?: string; }

function buildPath(spec: ProxyToolSpec): string {
  const tail = spec.path ?? spec.id.replace(/\./g, '/');
  return `/api/tools/${tail}/run`;
}

async function callBackend(spec: ProxyToolSpec, inputs: RunInputs): Promise<RunOutputs> {
  // Client-side validation of required inputs — surfaces VALIDATION_FAILED
  // immediately without a round-trip when fields are empty.
  for (const key of spec.requiredInputs) {
    const v = inputs[key];
    if (v === null || v === undefined || (typeof v === 'string' && v.length === 0)) {
      throw new ValidationError(`Input '${key}' is required`);
    }
  }
  const path = buildPath(spec);
  let res: Response;
  try {
    res = await backendFetch(path, {
      method: 'POST',
      jsonBody: { inputs },
    });
  } catch (e) {
    throw new NotImplementedError(
      `Backend at ${path} is not reachable. fyxel-backend must expose this route for ${spec.id} to work. (${e instanceof Error ? e.message : String(e)})`,
    );
  }
  if (res.status === 404) {
    throw new NotImplementedError(
      `Backend endpoint ${path} is not deployed yet. The Fyxel backend team needs to add the route for ${spec.id}.`,
    );
  }
  const ct = res.headers.get('content-type') ?? '';
  if (!ct.includes('application/json')) {
    throw new NotImplementedError(
      `Backend returned non-JSON (${ct || 'no content-type'}) for ${path}. Backend likely not deployed. HTTP ${res.status}.`,
    );
  }
  let body: BackendSuccessBody | BackendFailureBody;
  try { body = (await res.json()) as BackendSuccessBody | BackendFailureBody; }
  catch { throw new ValidationError(`Backend returned malformed JSON (HTTP ${res.status})`); }
  if (!body.success) {
    const code = body.error ?? 'BACKEND_ERROR';
    if (code === 'NOT_IMPLEMENTED') {
      throw new NotImplementedError(body.message ?? `Backend does not yet implement ${spec.id}`);
    }
    if (code === 'VALIDATION_FAILED') {
      throw new ValidationError(body.message ?? `Validation failed`);
    }
    if (PRESERVED_BACKEND_CODES.has(code)) {
      throw new BackendCodedError(code, body.message ?? `Backend error: ${code}`);
    }
    throw new ValidationError(body.message ?? `Backend error: ${code}`);
  }
  return body.outputs;
}

// ──────────────────────────────────────────────────────────────────────
// Dispatch.
// ──────────────────────────────────────────────────────────────────────

export const PROXY_RUNNER_TOOL_IDS: readonly string[] = Object.freeze(Object.keys(PROXY_INDEX));

function utf8ByteLength(value: unknown): number {
  try { return new TextEncoder().encode(typeof value === 'string' ? value : JSON.stringify(value ?? null)).length; }
  catch { return 0; }
}

function makeRunId(): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  if (g.crypto?.randomUUID) return g.crypto.randomUUID();
  return `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

const RUNNER_KEY = 'proxy-runner';

export async function run(opts: RunOptions): Promise<RunResult> {
  const start = performance.now();
  const runId = opts.runId ?? makeRunId();
  const toolId = opts.toolId;
  const toolSlug = opts.toolSlug ?? '';
  const userId = opts.userId ?? null;
  const isAnonymous = opts.isAnonymous ?? userId === null;
  const inputByteSize = utf8ByteLength(opts.inputs);
  telemetry.toolRunStarted({ runId, toolId, toolSlug, userId, isAnonymous, inputByteSize, runnerKey: RUNNER_KEY });

  try {
    const spec = PROXY_INDEX[toolId];
    if (!spec) {
      const result: RunFailure = {
        ok: false, errorCode: 'UNKNOWN_TOOL',
        errorMessage: `proxy-runner does not handle tool '${toolId}'`,
        durationMs: performance.now() - start,
      };
      telemetry.toolRunFailed({ runId, toolId, toolSlug, userId, isAnonymous, durationMs: result.durationMs, errorCode: result.errorCode, errorMessage: result.errorMessage });
      return result;
    }
    const outputs = await callBackend(spec, opts.inputs);
    const durationMs = performance.now() - start;
    const outputByteSize = utf8ByteLength(outputs);
    const result: RunSuccess = { ok: true, outputs, durationMs, outputByteSize };
    telemetry.toolRunCompleted({ runId, toolId, toolSlug, userId, isAnonymous, durationMs, outputByteSize, outputStorageStrategy: 'inline' });
    return result;
  } catch (err) {
    const durationMs = performance.now() - start;
    const errorCode = err instanceof ValidationError ? 'VALIDATION_FAILED'
      : err instanceof NotImplementedError ? 'NOT_IMPLEMENTED'
        : err instanceof BackendCodedError ? err.code : 'HANDLER_THREW';
    // Our own typed errors (ValidationError / NotImplementedError /
    // BackendCodedError) already carry a clean, user-facing `message` — no
    // `err.name` prefix needed (and it used to leak `BackendCodedError:` /
    // `ValidationError:` straight into the shell's AlertDescription). Only a
    // truly unexpected thrown value keeps the `Name: message` shape, where
    // the name is genuinely useful debug context.
    const errorMessage =
      err instanceof ValidationError || err instanceof NotImplementedError || err instanceof BackendCodedError
        ? err.message
        : err instanceof Error ? `${err.name}: ${err.message}` : 'Unknown handler error';
    const result: RunFailure = { ok: false, errorCode, errorMessage, durationMs };
    telemetry.toolRunFailed({ runId, toolId, toolSlug, userId, isAnonymous, durationMs, errorCode, errorMessage });
    return result;
  }
}

export const proxyRunner: RunnerModule = {
  key: RUNNER_KEY,
  categories: Object.freeze(['seo', 'networking', 'social_media', 'india', 'media', 'pdf', 'file_conversion', 'image']),
  run,
};

export default proxyRunner;
