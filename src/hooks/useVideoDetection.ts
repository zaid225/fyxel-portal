// useVideoDetection — drives the AI Video Detector flow against the node media
// API, modeled closely on useMediaConvert: init upload → PUT bytes to R2 →
// confirm → create a 'video_detect' job → poll until terminal. Exposes a single
// reactive `state` for the page to render.
//
// Differences from useMediaConvert (deliberate, tool-specific):
//   - The job's product is the structured `JobView.result` payload
//     (VideoDetectorResult), not a converted file — the completed state parses
//     and types it via the local video-types contract.
//   - The report JSON output asset is still surfaced (`downloadUrl`) so the
//     user can export the raw analysis.
//
// Auth: every node-API call carries a fresh Clerk token (getAuthToken), which
// the node API verifies with the SAME Clerk secret fyxel-backend uses.
import { useCallback, useRef, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import {
  completeUpload,
  createJob,
  getJob,
  initUpload,
  uploadBytesToR2,
  TERMINAL_STATUSES,
  type JobView,
} from '@/lib/mediaApi';
import {
  isVideoDetectorResult,
  type VideoDetectorResult,
} from '@/components/tools/detection/video-types';

export type VideoDetectionPhase =
  | 'idle'
  | 'uploading'
  | 'queued'
  | 'processing'
  | 'completed'
  | 'failed';

/** Tool params sent to createJob — schema-validated server-side
 *  (packages/shared videoDetectParams: maxFrames 8..120, llmFrames 0..10,
 *  sceneKeyframes). Defaults mirror the server schema's defaults. */
export interface VideoDetectParams {
  maxFrames: number;
  llmFrames: number;
  sceneKeyframes: boolean;
}

export const DEFAULT_VIDEO_DETECT_PARAMS: VideoDetectParams = {
  maxFrames: 60,
  llmFrames: 10,
  sceneKeyframes: true,
};

export interface VideoDetectionState {
  phase: VideoDetectionPhase;
  /** 0..100 overall (upload spans the first 10%, processing the rest). */
  progress: number;
  jobId?: string;
  job?: JobView;
  /** Typed detection payload — set only when the job completed AND the result
   *  passed the shape guard. */
  result?: VideoDetectorResult;
  /** Signed URL of the analysis-report JSON output (when exposed on JobView). */
  downloadUrl?: string;
  downloadName?: string;
  error?: string;
}

const POLL_MS = 1200;
const initial: VideoDetectionState = { phase: 'idle', progress: 0 };

export function useVideoDetection() {
  const { getAuthToken } = useAuth();
  const [state, setState] = useState<VideoDetectionState>(initial);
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

  const run = useCallback(
    async (
      file: File,
      params: VideoDetectParams = DEFAULT_VIDEO_DETECT_PARAMS,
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

        // 4. create the detection job.
        const created = await createJob(await requireToken(), {
          tool: 'video_detect',
          assetIds: [init.assetId],
          params: { ...params },
        });
        if (cancelled.current) return;
        setState({ phase: 'queued', progress: 10, jobId: created.id, job: created });

        // 5. poll until terminal.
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
              result: isVideoDetectorResult(job.result) ? job.result : undefined,
              downloadUrl: out?.downloadUrl,
              downloadName: out?.filename,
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
      } catch (err) {
        if (cancelled.current) return;
        setState({
          phase: 'failed',
          progress: 0,
          error: err instanceof Error ? err.message : 'Detection failed',
        });
      }
    },
    [requireToken],
  );

  return { state, run, reset };
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
