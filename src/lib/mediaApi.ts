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

export type MediaTool =
  | 'video_format_convert'
  | 'video_compress'
  | 'audio_convert'
  | 'video_to_gif'
  | 'gif_to_video'
  | 'extract_audio'
  | 'video_trim'
  | 'audio_cut_merge';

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

export function createJob(
  token: string,
  body: { tool: MediaTool; assetIds: string[]; params: Record<string, unknown> },
): Promise<JobView> {
  return api.post<JobView>(`${MEDIA_BASE}/jobs`, body, opts(token));
}

export function getJob(token: string, id: string): Promise<JobView> {
  return api.get<JobView>(`${MEDIA_BASE}/jobs/${id}`, opts(token));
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
