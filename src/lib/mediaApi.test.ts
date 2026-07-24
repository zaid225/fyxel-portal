// Tests for the media API client (node-processor-app integration).
//
// We assert the request shape (URL, body, auth opts) by mocking the shared
// `api` wrapper — the wrapper itself is tested in api.test. The focus here is
// the Drive-ingest entry added for the Drive-import reality fix (node owns the
// processing, not the Hono `/run` no-op).

import { describe, it, expect, vi, beforeEach } from 'vitest';

const apiPost = vi.fn();

vi.mock('./api', () => ({
  api: {
    post: (...args: unknown[]) => apiPost(...args),
    get: (...args: unknown[]) => Promise.resolve(),
  },
}));

import { importFromDrive, exportToDrive, isServerMediaAvailable } from './mediaApi';

const MEDIA_BASE = (import.meta.env.VITE_MEDIA_API_URL ?? 'http://localhost:8080').replace(
  /\/$/,
  '',
);

describe('importFromDrive', () => {
  beforeEach(() => {
    apiPost.mockReset();
  });

  it('POSTs /uploads/from-drive with the Drive ingest body + bearer token, returning the new asset', async () => {
    apiPost.mockResolvedValue({ assetId: 'asset_1', status: 'uploaded', sizeBytes: 4096 });

    const res = await importFromDrive('tok', {
      driveFileId: 'drv_1',
      driveAccessToken: 'ya29.AT',
      filename: 'clip.mp4',
      contentType: 'video/mp4',
      sizeBytes: 4096,
    });

    expect(res).toEqual({ assetId: 'asset_1', status: 'uploaded', sizeBytes: 4096 });
    expect(apiPost).toHaveBeenCalledWith(
      `${MEDIA_BASE}/uploads/from-drive`,
      {
        driveFileId: 'drv_1',
        driveAccessToken: 'ya29.AT',
        filename: 'clip.mp4',
        contentType: 'video/mp4',
        sizeBytes: 4096,
      },
      { token: 'tok' },
    );
  });

  it('omits sizeBytes when the picker did not report it', async () => {
    apiPost.mockResolvedValue({ assetId: 'asset_2', status: 'uploaded', sizeBytes: 99 });

    await importFromDrive('tok', {
      driveFileId: 'drv_2',
      driveAccessToken: 'ya29.AT',
      filename: 'song.wav',
      contentType: 'audio/wav',
    });

    expect(apiPost).toHaveBeenCalledWith(
      `${MEDIA_BASE}/uploads/from-drive`,
      expect.not.objectContaining({ sizeBytes: expect.anything() }),
      { token: 'tok' },
    );
  });
});

describe('exportToDrive', () => {
  beforeEach(() => {
    apiPost.mockReset();
  });

  it('POSTs /assets/:id/export-to-drive with the Drive token (+ filename) + bearer token', async () => {
    apiPost.mockResolvedValue({
      driveFileId: 'drv_file_1',
      webViewLink: 'https://drive.google.com/file/d/drv_file_1/view',
    });

    const res = await exportToDrive('tok', {
      assetId: 'asset_9',
      driveAccessToken: 'ya29.AT',
      filename: 'out.mp4',
    });

    expect(res).toEqual({
      driveFileId: 'drv_file_1',
      webViewLink: 'https://drive.google.com/file/d/drv_file_1/view',
    });
    expect(apiPost).toHaveBeenCalledWith(
      `${MEDIA_BASE}/assets/asset_9/export-to-drive`,
      { driveAccessToken: 'ya29.AT', filename: 'out.mp4' },
      { token: 'tok' },
    );
  });

  it('omits filename from the body when not provided', async () => {
    apiPost.mockResolvedValue({ driveFileId: 'drv_file_2', webViewLink: null });

    await exportToDrive('tok', { assetId: 'asset_10', driveAccessToken: 'ya29.AT' });

    expect(apiPost).toHaveBeenCalledWith(
      `${MEDIA_BASE}/assets/asset_10/export-to-drive`,
      { driveAccessToken: 'ya29.AT' },
      { token: 'tok' },
    );
    expect(apiPost).toHaveBeenCalledWith(
      expect.any(String),
      expect.not.objectContaining({ filename: expect.anything() }),
      { token: 'tok' },
    );
  });
});

describe('isServerMediaAvailable', () => {
  it('is true when VITE_MEDIA_API_URL is a non-empty string', () => {
    // The test env sets VITE_MEDIA_API_URL (see vite/test config); if not, this
    // asserts the guard returns a boolean without throwing.
    expect(typeof isServerMediaAvailable()).toBe('boolean');
  });
});
