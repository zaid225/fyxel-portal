// useMediaConvert — drives the full media-conversion flow against the node
// media API: init upload → PUT bytes to R2 → confirm → create job → poll until
// terminal. Exposes a single reactive `state` for the page to render.
//
// Auth: every node-API call carries a fresh Clerk token (getAuthToken), which
// the node API verifies with the SAME Clerk secret fyxel-backend uses.
import { useCallback, useRef, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { ApiError } from '@/lib/api';
import {
  completeUpload,
  createJob,
  getJob,
  importFromDrive,
  initUpload,
  uploadBytesToR2,
  TERMINAL_STATUSES,
  type JobView,
  type MediaTool,
} from '@/lib/mediaApi';

/** A Drive-picked file + the short-lived `drive.file` token (from Hono picker-token). */
export interface DriveSource {
  fileId: string;
  accessToken: string;
  filename: string;
  contentType: string;
  /** Advisory only — node re-fetches authoritative Drive metadata. */
  sizeBytes?: number;
}

export type Phase =
  | 'idle'
  | 'uploading'
  | 'queued'
  | 'processing'
  | 'completed'
  | 'failed';

export interface MediaConvertState {
  phase: Phase;
  /** 0..100 overall (upload counts for the first 10%, processing the rest). */
  progress: number;
  jobId?: string;
  job?: JobView;
  downloadUrl?: string;
  downloadName?: string;
  /** The completed job's primary output asset id — surfaced for Drive export
   *  (`SaveToDriveButton`). Mirrors how `downloadUrl`/`downloadName` are read
   *  from `outputs[0]`; only set when a job reaches `completed`. */
  outputAssetId?: string;
  error?: string;
  /** The media API's error code ('payment_required' | 'forbidden' |
   *  'too_many_requests' | …) when `phase === 'failed'` from a thrown
   *  `ApiError` — undefined for a job that failed server-side (no HTTP
   *  error) or any other failure shape. Consumers (FfmpegToolShell) map this
   *  to the shell's upsell error codes. */
  errorCode?: string;
}

const POLL_MS = 1200;
const initial: MediaConvertState = { phase: 'idle', progress: 0 };

export function useMediaConvert() {
  const { getAuthToken } = useAuth();
  const [state, setState] = useState<MediaConvertState>(initial);
  const cancelled = useRef(false);

  const reset = useCallback(() => {
    cancelled.current = true;
    setState(initial);
  }, []);

  const requireToken = useCallback(async (): Promise<string> => {
    const t = await getAuthToken();
    if (!t) throw new Error('Not signed in');
    return t;
  }, [getAuthToken]);

  // Shared tail of every flow: create the job for an already-landed source
  // asset, then poll to a terminal status. Both the device-upload `run` and
  // the Drive-sourced `startFromDrive` funnel through here, so progress (the
  // 10..100% band), completion/download, and failure all behave identically —
  // there is exactly ONE poller and ONE state machine.
  const createAndPoll = useCallback(
    async (assetId: string, tool: MediaTool, params: Record<string, unknown>): Promise<void> => {
      // create job.
      const created = await createJob(await requireToken(), {
        tool,
        assetIds: [assetId],
        params,
      });
      setState({ phase: 'queued', progress: 10, jobId: created.id, job: created });

      // poll until terminal.
      for (;;) {
        if (cancelled.current) return;
        await sleep(POLL_MS);
        if (cancelled.current) return;
        const job = await getJob(await requireToken(), created.id);
        const overall = 10 + Math.round((job.progress / 100) * 90);

        if (job.status === 'completed') {
          const out = job.outputs[0];
          setState({
            phase: 'completed',
            progress: 100,
            jobId: job.id,
            job,
            downloadUrl: out?.downloadUrl,
            downloadName: out?.filename,
            outputAssetId: out?.assetId,
          });
          return;
        }
        if (job.status === 'failed' || job.status === 'cancelled') {
          setState({
            phase: 'failed',
            progress: overall,
            jobId: job.id,
            job,
            error: job.error ?? `Job ${job.status}`,
          });
          return;
        }
        setState({
          phase: job.status === 'queued' ? 'queued' : 'processing',
          progress: overall,
          jobId: job.id,
          job,
        });
        if (TERMINAL_STATUSES.includes(job.status)) return;
      }
    },
    [requireToken],
  );

  const run = useCallback(
    async (
      file: File,
      tool: MediaTool,
      params: Record<string, unknown>,
    ): Promise<void> => {
      cancelled.current = false;
      setState({ phase: 'uploading', progress: 0 });

      try {
        // 1-2. init + upload bytes to R2 (upload spans 0..10%).
        const token = await requireToken();
        const init = await initUpload(token, {
          filename: file.name,
          contentType: file.type || 'application/octet-stream',
          sizeBytes: file.size,
        });
        const parts = await uploadBytesToR2(file, init, (f) =>
          setState((s) => ({ ...s, progress: Math.round(f * 10) })),
        );

        // 3. confirm upload.
        await completeUpload(await requireToken(), {
          assetId: init.assetId,
          parts: parts.length ? parts : undefined,
        });

        // 4-5. create job + poll (shared with the Drive flow).
        await createAndPoll(init.assetId, tool, params);
      } catch (err) {
        if (cancelled.current) return;
        setState({
          phase: 'failed',
          progress: 0,
          error: err instanceof Error ? err.message : 'Conversion failed',
          errorCode: err instanceof ApiError ? err.code : undefined,
        });
      }
    },
    [requireToken, createAndPoll],
  );

  // Drive-sourced flow: node ingests the file Drive→R2 server-side (no browser
  // upload), then we reuse the SAME create-job + poll tail as `run`. The page
  // sees the identical `state` machine light up — just without the 0..10%
  // upload band (the ingest is one server round-trip that lands at 10%).
  const startFromDrive = useCallback(
    async (input: {
      tool: MediaTool;
      params: Record<string, unknown>;
      drive: DriveSource;
    }): Promise<void> => {
      cancelled.current = false;
      // The Drive ingest is a single server round-trip; show the upload phase
      // (with the same band the device flow uses) until the asset lands at 10%.
      setState({ phase: 'uploading', progress: 0 });

      try {
        const ingest = await importFromDrive(await requireToken(), {
          driveFileId: input.drive.fileId,
          driveAccessToken: input.drive.accessToken,
          filename: input.drive.filename,
          contentType: input.drive.contentType || 'application/octet-stream',
          ...(input.drive.sizeBytes ? { sizeBytes: input.drive.sizeBytes } : {}),
        });
        if (cancelled.current) return;
        await createAndPoll(ingest.assetId, input.tool, input.params);
      } catch (err) {
        if (cancelled.current) return;
        setState({
          phase: 'failed',
          progress: 0,
          error: err instanceof Error ? err.message : 'Conversion failed',
          errorCode: err instanceof ApiError ? err.code : undefined,
        });
      }
    },
    [requireToken, createAndPoll],
  );

  return { state, run, startFromDrive, reset };
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
