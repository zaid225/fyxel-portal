import { describe, expect, it } from 'vitest';

import {
  readFileAsDataUrl,
  FileTooLargeError,
  formatBytes,
  DEFAULT_UPLOAD_MAX_BYTES,
} from '@/lib/file-read';

function fileOfSize(bytes: number, name = 'x.bin'): File {
  return new File([new Uint8Array(bytes)], name, { type: 'application/octet-stream' });
}

describe('file-read — readFileAsDataUrl', () => {
  it('reads a small file to a data URL', async () => {
    const url = await readFileAsDataUrl(new File(['hi'], 'a.txt', { type: 'text/plain' }));
    expect(url.startsWith('data:')).toBe(true);
  });

  it('rejects with FileTooLargeError when over the cap', async () => {
    await expect(readFileAsDataUrl(fileOfSize(11), { maxBytes: 10 })).rejects.toBeInstanceOf(FileTooLargeError);
  });

  it('accepts a file exactly at the cap', async () => {
    await expect(readFileAsDataUrl(fileOfSize(10), { maxBytes: 10 })).resolves.toContain('data:');
  });

  it('FileTooLargeError carries the limits for messaging', async () => {
    try {
      await readFileAsDataUrl(fileOfSize(11), { maxBytes: 10 });
      throw new Error('should have thrown');
    } catch (e) {
      expect(e).toBeInstanceOf(FileTooLargeError);
      const err = e as FileTooLargeError;
      expect(err.maxBytes).toBe(10);
      expect(err.actualBytes).toBe(11);
    }
  });

  it('has a sane default cap', () => {
    expect(DEFAULT_UPLOAD_MAX_BYTES).toBe(100 * 1024 * 1024);
  });
});

describe('file-read — formatBytes', () => {
  it('formats across units', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1024)).toBe('1 KB');
    expect(formatBytes(100 * 1024 * 1024)).toBe('100 MB');
    expect(formatBytes(1536)).toBe('1.5 KB');
  });
});
