// Tests for the Drive Picker hook (Google Drive Phase 2 — Import).
//
// Only the credential fetch is unit-tested — the Picker SDK calls
// (loadPickerApi / openDrivePicker) inject a third-party script and drive
// google.picker, which is mocked/guarded and exercised in manual smoke.

import { describe, it, expect, vi, beforeEach } from 'vitest';

const apiGet = vi.fn();

vi.mock('@/lib/api', () => ({
  api: {
    get: (...args: unknown[]) => apiGet(...args),
    post: (...args: unknown[]) => Promise.resolve(),
  },
  ApiError: class ApiError extends Error {
    status = 0;
    code = 'TEST';
  },
}));

vi.mock('@clerk/clerk-react', () => ({
  useAuth: () => ({ getToken: async () => 'tok' }),
}));

import { fetchPickerCredentials } from './useDrivePicker';

describe('fetchPickerCredentials', () => {
  beforeEach(() => {
    apiGet.mockReset();
  });

  it('unwraps the { success, data } envelope to picker credentials', async () => {
    apiGet.mockResolvedValue({
      success: true,
      data: { accessToken: 'ya29.AT', appId: '246724281745', apiKey: 'AIza-key' },
    });

    const creds = await fetchPickerCredentials('tok');

    expect(creds).toEqual({
      accessToken: 'ya29.AT',
      appId: '246724281745',
      apiKey: 'AIza-key',
    });
    expect(apiGet).toHaveBeenCalledWith(
      '/api/drive/picker-token',
      expect.objectContaining({ token: 'tok' }),
    );
  });

  it('passes no token when none is provided', async () => {
    apiGet.mockResolvedValue({
      success: true,
      data: { accessToken: 'AT', appId: '1', apiKey: 'k' },
    });

    await fetchPickerCredentials(null);

    expect(apiGet).toHaveBeenCalledWith(
      '/api/drive/picker-token',
      expect.objectContaining({ token: undefined }),
    );
  });

  it('propagates a typed ApiError when the backend rejects', async () => {
    const err = Object.assign(new Error('reconnect'), {
      status: 409,
      code: 'DRIVE_RECONNECT_REQUIRED',
    });
    apiGet.mockRejectedValue(err);

    await expect(fetchPickerCredentials('tok')).rejects.toThrow('reconnect');
  });
});
