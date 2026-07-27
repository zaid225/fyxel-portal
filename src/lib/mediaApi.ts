// Media API client (node-processor-app integration).
//
// Talks to the standalone Node media platform (Fastify API in
// ../node-processor-app), NOT the Hono backend. Reuses the shared `api`
// wrapper for JSON calls — it already maps the media API's
// `{ error: { code, message } }` envelope to `ApiError` and attaches the
// Clerk bearer token — and uses a plain fetch for the direct browser→R2
// byte upload (which must NOT carry our Authorization/credentials).
//
// Base URL: VITE_MEDIA_API_URL (e.g. http://localhost:8080). The node API
// verifies the SAME Clerk JWT the portal already issues, so no extra login.
import { api } from './api';

const MEDIA_BASE = (import.meta.env.VITE_MEDIA_API_URL ?? 'http://localhost:8080').replace(
  /\/$/,
  '',
);

/** True when the media server lane is configured — i.e. the raw
 *  `VITE_MEDIA_API_URL` env var is set to a non-empty string (this does NOT
 *  distinguish a real deployment from an explicit localhost URL; it's purely
 *  a presence check). Callers use this to gate the large-file server route. */
export function isServerMediaAvailable(): boolean {
  const raw = import.meta.env.VITE_MEDIA_API_URL;
  return typeof raw === 'string' && raw.length > 0;
}

export type MediaTool =
  | 'video_format_convert'
  | 'video_compress'
  | 'audio_convert'
  | 'video_to_gif'
  | 'gif_to_video'
  | 'extract_audio'
  | 'video_trim'
  | 'audio_cut_merge'
  | 'video_detect'
  // 4-tools program (Phase 0) — params-only jobs on the same lane. Mirrors
  // fyxel-processor/packages/shared/src/constants/index.ts TOOLS. Phase 1+
  // wires the UI; until then these ids exist so createJob() typechecks.
  | 'export_pptx'
  | 'export_pdf_print'
  | 'export_png_print'
  | 'template_thumbnail'
  | 'valuation_bulk'
  | 'portfolio_revalue'
  | 'report_pdf';

export type JobStatus =
  | 'queued'
  | 'probing'
  | 'processing'
  | 'uploading_output'
  | 'completed'
  | 'failed'
  | 'cancelled';

interface SingleUpload {
  kind: 'single';
  url: string;
  method: 'PUT';
  headers: Record<string, string>;
  expiresAt: string;
}
interface MultipartUpload {
  kind: 'multipart';
  uploadId: string;
  partSizeBytes: number;
  parts: Array<{ partNumber: number; url: string }>;
  expiresAt: string;
}
export interface UploadInitResponse {
  assetId: string;
  key: string;
  upload: SingleUpload | MultipartUpload;
}

export interface JobOutput {
  id: string;
  assetId: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  downloadUrl?: string;
}
export interface JobView {
  id: string;
  tool: MediaTool;
  status: JobStatus;
  progress: number;
  attempts: number;
  maxAttempts: number;
  failureClass: string | null;
  error: string | null;
  params: Record<string, unknown>;
  outputs: JobOutput[];
  /** Tool-specific analysis payload for non-file results (e.g. `video_detect`
   *  emits a VideoDetectorResult here instead of an output asset). Absent for
   *  the transcode tools. */
  result?: unknown;
  createdAt: string;
  updatedAt: string;
}

const opts = (token: string) => ({ token });

export function initUpload(
  token: string,
  body: { filename: string; contentType: string; sizeBytes: number },
): Promise<UploadInitResponse> {
  return api.post<UploadInitResponse>(`${MEDIA_BASE}/uploads/init`, body, opts(token));
}

export function completeUpload(
  token: string,
  body: { assetId: string; parts?: Array<{ partNumber: number; etag: string }> },
): Promise<{ id: string; status: string; sizeBytes: number }> {
  return api.post(`${MEDIA_BASE}/uploads/complete`, body, opts(token));
}

export interface ImportFromDriveResponse {
  assetId: string;
  status: string;
  sizeBytes: number;
}

/**
 * Server-side Drive ingest: hands node-processor-app a short-lived Drive
 * `drive.file` access token + the picked file id; node downloads the bytes
 * Drive→its R2 and creates a `source` asset, returning the new `assetId`.
 * This REPLACES the browser `initUpload`→`uploadBytesToR2`→`completeUpload`
 * dance for Drive-sourced inputs — the file never touches the browser.
 */
export function importFromDrive(
  token: string,
  body: {
    driveFileId: string;
    driveAccessToken: string;
    filename: string;
    contentType: string;
    sizeBytes?: number;
  },
): Promise<ImportFromDriveResponse> {
  return api.post<ImportFromDriveResponse>(`${MEDIA_BASE}/uploads/from-drive`, body, opts(token));
}

export interface ExportToDriveResponse {
  driveFileId: string;
  webViewLink: string | null;
}

/**
 * Server-side Drive export: hands node-processor-app a short-lived Drive
 * `drive.file` access token + a completed OUTPUT asset id; node downloads the
 * asset bytes from its R2 and uploads them to the user's Drive, returning the
 * new Drive file id + a `webViewLink` (null if Drive omits it). The bytes never
 * touch the browser. Mirror of `importFromDrive` for the export direction.
 */
export function exportToDrive(
  token: string,
  body: { assetId: string; driveAccessToken: string; filename?: string },
): Promise<ExportToDriveResponse> {
  const { assetId, driveAccessToken, filename } = body;
  return api.post<ExportToDriveResponse>(
    `${MEDIA_BASE}/assets/${assetId}/export-to-drive`,
    { driveAccessToken, ...(filename ? { filename } : {}) },
    opts(token),
  );
}

export function createJob(
  token: string,
  body: { tool: MediaTool; assetIds: string[]; params: Record<string, unknown> },
): Promise<JobView> {
  return api.post<JobView>(`${MEDIA_BASE}/jobs`, body, opts(token));
}

export function getJob(token: string, id: string): Promise<JobView> {
  return api.get<JobView>(`${MEDIA_BASE}/jobs/${id}`, opts(token));
}

export interface ExportDownload {
  url: string;
  expiresAt: string;
}

/**
 * GET /exports/:id/download — presigned download for a completed
 * `export_records` row (Phase 1A domain-valuation bulk CSV exports).
 * `id` is fyxel-backend's `export_records.id`, NOT a media-API asset id —
 * this collapses every failure mode (missing / someone else's / not done
 * yet / no r2_key) to a single 404 server-side (apps/api/src/routes/exports.ts),
 * so a caller should only invoke this once the backend's own
 * `GET /api/domains/bulk/:id` poll reports `status: 'done'`.
 */
export function getExportDownload(token: string, exportRecordId: string): Promise<ExportDownload> {
  return api.get<ExportDownload>(`${MEDIA_BASE}/exports/${exportRecordId}/download`, opts(token));
}

/**
 * Upload the file bytes straight to R2 using the presigned URL(s).
 * Returns the multipart part etags (empty for single-part) for `completeUpload`.
 */
export async function uploadBytesToR2(
  file: File,
  init: UploadInitResponse,
  onProgress?: (fraction: number) => void,
): Promise<Array<{ partNumber: number; etag: string }>> {
  if (init.upload.kind === 'single') {
    const res = await fetch(init.upload.url, {
      method: 'PUT',
      headers: init.upload.headers, // must echo the signed Content-Type
      body: file,
    });
    if (!res.ok) throw new Error(`upload failed (${res.status})`);
    onProgress?.(1);
    return [];
  }

  const { partSizeBytes, parts } = init.upload;
  const etags: Array<{ partNumber: number; etag: string }> = [];
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]!;
    const start = (part.partNumber - 1) * partSizeBytes;
    const chunk = file.slice(start, start + partSizeBytes);
    const res = await fetch(part.url, { method: 'PUT', body: chunk });
    if (!res.ok) throw new Error(`part ${part.partNumber} failed (${res.status})`);
    // R2 must expose the ETag header via bucket CORS (ExposeHeaders: ["ETag"]).
    const etag = res.headers.get('etag') ?? '';
    etags.push({ partNumber: part.partNumber, etag });
    onProgress?.((i + 1) / parts.length);
  }
  return etags;
}

export const TERMINAL_STATUSES: JobStatus[] = ['completed', 'failed', 'cancelled'];
