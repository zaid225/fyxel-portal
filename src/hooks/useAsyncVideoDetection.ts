// useAsyncVideoDetection — drives the dual-mode async AI Video Detector against
// the fyxel-backend `/api/detect/*` pipeline (see lib/videoDetectApi.ts).
//
// Two entry points feed one state machine + one poll loop:
//   • runYoutube(url)  — MODE A: POST /api/detect/youtube → poll
//   • runUpload(file)  — MODE B: upload-url → PUT bytes to R2 (with progress) →
//                        upload-complete → poll
//
// Terminal poll states: `done` (→ 'done' with result) and `error` (→ 'error'
// carrying data.error_code, which the page special-cases for the
// YT_DOWNLOAD_FAILED_UPLOAD_INSTEAD fallback). A per-run AbortController lets
// `reset()` cancel an in-flight upload/poll cleanly.

import { useCallback, useEffect, useRef, useState } from 'react';

import {
  completeUpload,
  getVideoJob,
  putToR2WithProgress,
  requestUploadUrl,
  submitYoutube,
  VideoDetectError,
  type VideoAnomaly,
  type VideoDetectDetail,
  type VideoJobSource,
} from '@/lib/videoDetectApi';

export type DetectPhase =
  | 'idle'
  | 'submitting' // requesting a job / upload URL (no bytes moving yet)
  | 'uploading' // MODE B: bytes → R2, `uploadProgress` is live
  | 'queued'
  | 'processing'
  | 'done'
  | 'error';

export interface DetectResult {
  aiProbability?: number;
  anomalies: VideoAnomaly[];
  /** Frames the ONNX model actually scored. 0 ⇒ model-less run → the page
   *  renders the tier story. undefined ⇒ older backend (unknown). */
  onnxScored?: number;
  /** Total frames aggregated into the verdict. */
  framesAnalyzed?: number;
  /** Rich diagnostics (frame series, segments, tiers, evidence) — pipeline v2+. */
  detail?: VideoDetectDetail;
}

export interface DetectState {
  phase: DetectPhase;
  source?: VideoJobSource;
  jobId?: string;
  /** 0..100 — MODE B upload progress only. */
  uploadProgress: number;
  result?: DetectResult;
  /** Canonical backend error code (e.g. INVALID_YOUTUBE_URL) for t('errors.<CODE>'). */
  errorCode?: string;
  /** Job-level error code from a terminal `error` poll (e.g. the YT fallback). */
  jobErrorCode?: string;
  errorMessage?: string;
}

const INITIAL: DetectState = { phase: 'idle', uploadProgress: 0 };

// Poll cadence: start ~2s, back off toward ~4s so long jobs don't hammer the API.
const POLL_MIN_MS = 2000;
const POLL_MAX_MS = 4000;
const POLL_STEP_MS = 400;

export function useAsyncVideoDetection() {
  const [state, setState] = useState<DetectState>(INITIAL);
  const abortRef = useRef<AbortController | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      abortRef.current?.abort();
    };
  }, []);

  const safeSet = useCallback((next: DetectState | ((s: DetectState) => DetectState)) => {
    if (mounted.current) setState(next);
  }, []);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    safeSet(INITIAL);
  }, [safeSet]);

  /** Poll GET /api/detect/video/:jobId until a terminal status. */
  const poll = useCallback(
    async (jobId: string, source: VideoJobSource, signal: AbortSignal): Promise<void> => {
      let delay = POLL_MIN_MS;
      for (;;) {
        if (signal.aborted) return;
        await sleep(delay, signal);
        if (signal.aborted) return;

        const job = await getVideoJob(jobId, signal);
        if (signal.aborted) return;

        if (job.status === 'done') {
          safeSet({
            phase: 'done',
            source,
            jobId,
            uploadProgress: 100,
            result: {
              aiProbability: job.ai_probability,
              anomalies: job.anomalies ?? [],
              onnxScored: job.onnx_scored,
              framesAnalyzed: job.frames_analyzed,
              detail: job.detail,
            },
          });
          return;
        }
        if (job.status === 'error') {
          safeSet({
            phase: 'error',
            source,
            jobId,
            uploadProgress: 100,
            jobErrorCode: job.error_code,
            errorCode: job.error_code,
            errorMessage: job.error,
          });
          return;
        }

        // In-flight: awaiting_upload | queued | processing.
        safeSet((s) => ({
          ...s,
          phase: job.status === 'processing' ? 'processing' : 'queued',
          source,
          jobId,
        }));
        delay = Math.min(POLL_MAX_MS, delay + POLL_STEP_MS);
      }
    },
    [safeSet],
  );

  /** Shared failure funnel — maps a thrown error to the `error` phase. */
  const fail = useCallback(
    (e: unknown, source?: VideoJobSource) => {
      if (e instanceof VideoDetectError && e.code === 'ABORTED') return; // user reset
      const code = e instanceof VideoDetectError ? e.code : 'UNKNOWN';
      const message = e instanceof Error ? e.message : 'Detection failed';
      safeSet({ phase: 'error', source, uploadProgress: 0, errorCode: code, errorMessage: message });
    },
    [safeSet],
  );

  // ── MODE A ─────────────────────────────────────────────────────────────────
  const runYoutube = useCallback(
    async (url: string): Promise<void> => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      safeSet({ phase: 'submitting', source: 'youtube', uploadProgress: 0 });
      try {
        const { job_id } = await submitYoutube(url, ctrl.signal);
        if (ctrl.signal.aborted) return;
        safeSet({ phase: 'queued', source: 'youtube', jobId: job_id, uploadProgress: 0 });
        await poll(job_id, 'youtube', ctrl.signal);
      } catch (e) {
        fail(e, 'youtube');
      }
    },
    [safeSet, poll, fail],
  );

  // ── MODE B ─────────────────────────────────────────────────────────────────
  const runUpload = useCallback(
    async (file: File, opts?: { analyzeAudio?: boolean }): Promise<void> => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      safeSet({ phase: 'submitting', source: 'upload', uploadProgress: 0 });
      try {
        const contentType = file.type || 'application/octet-stream';
        // 1. presigned URL
        const { job_id, upload } = await requestUploadUrl(
          { filename: file.name, content_type: contentType, size: file.size },
          ctrl.signal,
        );
        if (ctrl.signal.aborted) return;

        // Client-side maxSize guard (mirrors the server cap) — fail fast before
        // wasting an upload round-trip.
        if (typeof upload.maxSize === 'number' && file.size > upload.maxSize) {
          throw new VideoDetectError('PAYLOAD_TOO_LARGE', 413, 'File exceeds the upload limit');
        }

        // 2. PUT bytes → R2 with progress.
        safeSet({ phase: 'uploading', source: 'upload', jobId: job_id, uploadProgress: 0 });
        await putToR2WithProgress(
          file,
          upload,
          (f) => safeSet((s) => ({ ...s, uploadProgress: Math.round(f * 100) })),
          ctrl.signal,
        );
        if (ctrl.signal.aborted) return;

        // 3. confirm → queued.
        safeSet({ phase: 'submitting', source: 'upload', jobId: job_id, uploadProgress: 100 });
        await completeUpload(
          {
            job_id,
            r2_key: upload.key,
            content_type: contentType,
            size: file.size,
            ...(opts?.analyzeAudio !== undefined ? { analyze_audio: opts.analyzeAudio } : {}),
          },
          ctrl.signal,
        );
        if (ctrl.signal.aborted) return;
        safeSet({ phase: 'queued', source: 'upload', jobId: job_id, uploadProgress: 100 });

        // 4. poll.
        await poll(job_id, 'upload', ctrl.signal);
      } catch (e) {
        fail(e, 'upload');
      }
    },
    [safeSet, poll, fail],
  );

  return { state, runYoutube, runUpload, reset };
}

/** Abortable sleep — resolves early (and silently) when the signal aborts. */
function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const id = setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(id);
        resolve();
      },
      { once: true },
    );
  });
}
