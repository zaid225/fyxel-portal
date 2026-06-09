// Tests for useMediaConvert — focus on the Drive-sourced entry (`startFromDrive`)
// added for the Drive-import reality fix. The key contract: it ingests Drive→node
// (skipping the browser upload) and then reuses the SAME create-job + poll tail as
// the device-upload flow, driving the SAME reactive `state` (queued → processing →
// completed with a download url).

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

const importFromDrive = vi.fn();
const createJob = vi.fn();
const getJob = vi.fn();
const initUpload = vi.fn();
const uploadBytesToR2 = vi.fn();
const completeUpload = vi.fn();

vi.mock('@/lib/mediaApi', () => ({
  importFromDrive: (...a: unknown[]) => importFromDrive(...a),
  createJob: (...a: unknown[]) => createJob(...a),
  getJob: (...a: unknown[]) => getJob(...a),
  initUpload: (...a: unknown[]) => initUpload(...a),
  uploadBytesToR2: (...a: unknown[]) => uploadBytesToR2(...a),
  completeUpload: (...a: unknown[]) => completeUpload(...a),
  TERMINAL_STATUSES: ['completed', 'failed', 'cancelled'],
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ getAuthToken: async () => 'tok' }),
}));

import { useMediaConvert } from './useMediaConvert';

const DRIVE = {
  fileId: 'drv_1',
  accessToken: 'ya29.AT',
  filename: 'clip.mp4',
  contentType: 'video/mp4',
  sizeBytes: 2048,
};

describe('useMediaConvert.startFromDrive', () => {
  beforeEach(() => {
    importFromDrive.mockReset();
    createJob.mockReset();
    getJob.mockReset();
    initUpload.mockReset();
    uploadBytesToR2.mockReset();
    completeUpload.mockReset();
  });

  it('ingests Drive→node, skips the browser upload, then creates a job for the returned asset', async () => {
    importFromDrive.mockResolvedValue({ assetId: 'asset_1', status: 'uploaded', sizeBytes: 2048 });
    createJob.mockResolvedValue({ id: 'job_1', status: 'queued', progress: 0, outputs: [] });
    getJob.mockResolvedValue({
      id: 'job_1',
      status: 'completed',
      progress: 100,
      outputs: [{ id: 'o', assetId: 'a', filename: 'clip.mp3', contentType: 'audio/mpeg', sizeBytes: 10, downloadUrl: 'https://r2/clip.mp3' }],
    });

    const { result } = renderHook(() => useMediaConvert());

    await act(async () => {
      await result.current.startFromDrive({ tool: 'extract_audio', params: { target: 'mp3' }, drive: DRIVE });
    });

    // Drive ingest carried the bearer token + Drive body; no browser upload path touched.
    expect(importFromDrive).toHaveBeenCalledWith('tok', {
      driveFileId: 'drv_1',
      driveAccessToken: 'ya29.AT',
      filename: 'clip.mp4',
      contentType: 'video/mp4',
      sizeBytes: 2048,
    });
    expect(initUpload).not.toHaveBeenCalled();
    expect(uploadBytesToR2).not.toHaveBeenCalled();
    expect(completeUpload).not.toHaveBeenCalled();

    // Reused the shared create-job tail with the ingested asset id.
    expect(createJob).toHaveBeenCalledWith('tok', {
      tool: 'extract_audio',
      assetIds: ['asset_1'],
      params: { target: 'mp3' },
    });

    // The SAME state machine landed on completed with a download url.
    await waitFor(() => {
      expect(result.current.state.phase).toBe('completed');
    });
    expect(result.current.state.progress).toBe(100);
    expect(result.current.state.downloadUrl).toBe('https://r2/clip.mp3');
    expect(result.current.state.downloadName).toBe('clip.mp3');
  });

  it('surfaces an ingest failure through the shared failed state', async () => {
    importFromDrive.mockRejectedValue(new Error('DRIVE_RECONNECT_REQUIRED'));

    const { result } = renderHook(() => useMediaConvert());

    await act(async () => {
      await result.current.startFromDrive({ tool: 'extract_audio', params: {}, drive: DRIVE });
    });

    expect(createJob).not.toHaveBeenCalled();
    expect(result.current.state.phase).toBe('failed');
    expect(result.current.state.error).toBe('DRIVE_RECONNECT_REQUIRED');
  });
});
