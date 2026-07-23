// Shared client-side file-read helpers for tool upload pages.
//
// Hand-rolled `new FileReader()` blocks in a few tool pages historically had
// two gaps the shared input components (PdfInput/ImageInput) already close:
//   1. no size cap — a multi-GB pick base64-encodes in-tab and OOMs/hangs the
//      browser *before* the runner ever sees it (the runner's cap is too late).
//   2. no `onerror` — a failed read leaves the UI silently stuck.
// This module centralizes both so stragglers can adopt them in one line.

export const DEFAULT_UPLOAD_MAX_BYTES = 100 * 1024 * 1024; // 100 MB

/** Distinguishable error for an over-cap file so callers can show a size message. */
export class FileTooLargeError extends Error {
  readonly maxBytes: number;
  readonly actualBytes: number;
  constructor(maxBytes: number, actualBytes: number) {
    super(`File is ${actualBytes} bytes, over the ${maxBytes}-byte limit.`);
    this.name = 'FileTooLargeError';
    this.maxBytes = maxBytes;
    this.actualBytes = actualBytes;
  }
}

/**
 * Read a File to a data-URL string. Rejects with FileTooLargeError when the
 * file exceeds `maxBytes`, and with a plain Error when the underlying read
 * fails — neither of which the old inline readers surfaced.
 */
export function readFileAsDataUrl(
  file: File,
  opts: { maxBytes?: number } = {},
): Promise<string> {
  const maxBytes = opts.maxBytes ?? DEFAULT_UPLOAD_MAX_BYTES;
  if (file.size > maxBytes) {
    return Promise.reject(new FileTooLargeError(maxBytes, file.size));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error(`Failed to read file "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

/** Human-friendly byte size, e.g. 100 MB, for error copy. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${v % 1 === 0 ? v : v.toFixed(1)} ${units[i]}`;
}
