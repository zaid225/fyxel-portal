// useMediaConvert — drives the full media-conversion flow against the node
// media API: init upload → PUT bytes to R2 → confirm → create job → poll until
// terminal. Exposes a single reactive `state` for the page to render.
//
// Auth: every node-API call carries a fresh Clerk token (getAuthToken), which
// the node API verifies with the SAME Clerk secret nexvert-backend uses.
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
  type MediaTool,
} from '@/lib/mediaApi';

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
  error?: string;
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

  const run = useCallback(
    async (
      file: File,
      tool: MediaTool,
      params: Record<string, unknown>,
    ): Promise<void> => {
      cancelled.current = false;
      setState({ phase: 'uploading', progress: 0 });

      const requireToken = async (): Promise<string> => {
        const t = await getAuthToken();
        if (!t) throw new Error('Not signed in');
        return t;
      };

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

        // 4. create job.
        const created = await createJob(await requireToken(), {
          tool,
          assetIds: [init.assetId],
          params,
        });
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
          error: err instanceof Error ? err.message : 'Conversion failed',
        });
      }
    },
    [getAuthToken],
  );

  return { state, run, reset };
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
